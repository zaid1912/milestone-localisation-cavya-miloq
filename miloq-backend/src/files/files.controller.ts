import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  Body,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
  BadRequestException,
  Sse,
  MessageEvent,
  UnauthorizedException,
  Request,
} from '@nestjs/common';
import { Observable, interval, map, takeWhile, switchMap } from 'rxjs';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiConsumes,
  ApiBody,
  ApiParam,
  ApiQuery,
  ApiBearerAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { FilesService } from './files.service';
import { UploadFileDto, XLIFFUploadResponseDto } from './dto/upload-file.dto';
import { FileType } from '@prisma/client';
import { GetUser } from '../auth/decorators/get-user.decorator';

function fixFilenameEncoding(file: Express.Multer.File | undefined): void {
  if (file?.originalname) {
    file.originalname = Buffer.from(file.originalname, 'latin1').toString(
      'utf8',
    );
  }
}

@ApiTags('Files')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Post('upload-only')
  @ApiOperation({
    summary: 'Upload files without starting QA analysis',
    description:
      'Uploads XLIFF and/or term list files to the project without triggering QA analysis. For manual QA triggering later. XLIFF file is only required for the first upload to a project.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['projectId'],
      properties: {
        xliffFile: {
          type: 'string',
          format: 'binary',
          description:
            'Source file for QA analysis. Either an XLIFF-family file ' +
            '(.xliff, .xlf, .sdlxliff, .mqxliff, .mxliff, .xml) OR a bilingual ' +
            '.csv file. When uploading CSV, set fileFormat=csv and provide ' +
            'csvSourceLanguage and csvTargetLanguage. Required only if the ' +
            'project has no source files yet.',
        },
        termListFile: {
          type: 'string',
          format: 'binary',
          description:
            'CSV, XLSX, or XLS file containing bilingual term pairs (optional)',
        },
        projectId: {
          type: 'string',
          format: 'uuid',
          description: 'Project ID to associate the files with',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Files uploaded successfully',
    schema: {
      example: {
        success: true,
        files: [
          {
            id: 'file-id-1',
            fileName: 'example.xliff',
            type: 'xliff',
            fileUrl: 'https://...',
          },
        ],
      },
    },
  })
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'xliffFile', maxCount: 10 }, // Allow up to 10 XLIFF files
      { name: 'termListFile', maxCount: 1 },
    ]),
  )
  async uploadFilesOnly(
    @UploadedFiles()
    files: {
      xliffFile?: Express.Multer.File[];
      termListFile?: Express.Multer.File[];
    },
    @Body() uploadDto: any,
    @GetUser('id') userId: string,
  ) {
    try {
      files.xliffFile?.forEach(fixFilenameEncoding);
      files.termListFile?.forEach(fixFilenameEncoding);

      // Validate that at least one file is provided
      const hasXliffFile = files.xliffFile && files.xliffFile.length > 0;
      const hasTermListFile =
        files.termListFile && files.termListFile.length > 0;

      if (!hasXliffFile && !hasTermListFile) {
        throw new BadRequestException(
          'At least one file (XLIFF or Term List) is required',
        );
      }

      // Term list can now be uploaded independently without XLIFF file

      const xliffFiles = files.xliffFile || [];
      const termListFile = files.termListFile?.[0] || null;

      // Upload all files at once
      const allUploadedFiles: Array<{
        id: string;
        fileName: string;
        type: string;
        fileUrl: string;
      }> = [];

      // Upload term list file first (only once)
      if (termListFile) {
        const termListResult = await this.filesService.uploadFilesOnly(
          null, // No XLIFF file, just term list
          termListFile,
          uploadDto,
          userId,
          async (progress: number) => {
            console.log(
              `Upload progress for ${termListFile.originalname}: ${progress}%`,
            );
          },
        );
        allUploadedFiles.push(...termListResult.files);
      }

      // Upload all XLIFF files (without term list to avoid duplication)
      for (const xliffFile of xliffFiles) {
        const result = await this.filesService.uploadFilesOnly(
          xliffFile,
          null, // Don't upload term list again
          uploadDto,
          userId,
          async (progress: number) => {
            console.log(
              `Upload progress for ${xliffFile.originalname}: ${progress}%`,
            );
          },
        );
        allUploadedFiles.push(...result.files);
      }

      const xliffCount = xliffFiles.length;
      const termListCount = termListFile ? 1 : 0;
      const totalCount = xliffCount + termListCount;

      let message = `Successfully uploaded ${totalCount} file(s)`;
      if (xliffCount > 0 && termListCount > 0) {
        message = `Successfully uploaded ${xliffCount} XLIFF file(s) and 1 term list file`;
      } else if (xliffCount > 0) {
        message = `Successfully uploaded ${xliffCount} XLIFF file(s)`;
      } else if (termListCount > 0) {
        message = `Successfully uploaded 1 term list file`;
      }

      return {
        success: true,
        message,
        files: allUploadedFiles,
      };
    } catch (error) {
      console.error('Upload error:', error);
      throw error;
    }
  }

  @Post('upload')
  @ApiOperation({
    summary: 'Upload files and start QA analysis job',
    description:
      'Uploads XLIFF and term list files, then starts background QA processing. Returns jobId immediately.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['xliffFile', 'projectId'],
      properties: {
        xliffFile: {
          type: 'string',
          format: 'binary',
          description:
            'Source file for QA analysis. Either an XLIFF-family file ' +
            '(.xliff, .xlf, .sdlxliff, .mqxliff, .mxliff, .xml) OR a bilingual ' +
            '.csv file. When uploading CSV, set fileFormat=csv and provide ' +
            'csvSourceLanguage and csvTargetLanguage.',
        },
        termListFile: {
          type: 'string',
          format: 'binary',
          description:
            'CSV, XLSX, or XLS file containing bilingual term pairs (optional)',
        },
        projectId: {
          type: 'string',
          format: 'uuid',
          description: 'Project ID to associate the files with',
        },
        projectInstructions: {
          type: 'string',
          description: 'JSON string containing project instructions (optional)',
        },
        audience: {
          type: 'string',
          description: 'Target audience for the translations (optional)',
        },
        fileFormat: {
          type: 'string',
          enum: ['xliff', 'csv'],
          description:
            'Source file format. Defaults to xliff. Set to "csv" when uploading a bilingual CSV.',
        },
        csvSourceLanguage: {
          type: 'string',
          description:
            'Source language for CSV uploads (e.g. "English"). Required when fileFormat=csv.',
        },
        csvTargetLanguage: {
          type: 'string',
          description:
            'Target language for CSV uploads (e.g. "Spanish"). Required when fileFormat=csv.',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Job created successfully',
    schema: {
      example: {
        jobId: 'clxyz123456789',
      },
    },
  })
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'xliffFile', maxCount: 1 },
      { name: 'termListFile', maxCount: 1 },
    ]),
  )
  async uploadFilesAndStartJob(
    @UploadedFiles()
    files: {
      xliffFile?: Express.Multer.File[];
      termListFile?: Express.Multer.File[];
    },
    @Body() uploadDto: any,
    @GetUser('id') userId: string,
  ): Promise<{ jobId: string }> {
    try {
      files.xliffFile?.forEach(fixFilenameEncoding);
      files.termListFile?.forEach(fixFilenameEncoding);

      // Validate that XLIFF file is provided (Term List is now optional)
      if (!files.xliffFile) {
        throw new BadRequestException('XLIFF file is required');
      }

      const xliffFile = files.xliffFile[0];
      const termListFile = files.termListFile?.[0] || null;

      return await this.filesService.createJobForProject(
        uploadDto.projectId,
        userId,
        xliffFile,
        termListFile,
        uploadDto,
      );
    } catch (error) {
      console.error('Upload job creation error:', error);
      throw error;
    }
  }

  @Get('jobs/:jobId')
  @ApiOperation({
    summary: 'Get job status',
    description: 'Get the current status and progress of a job',
  })
  @ApiParam({
    name: 'jobId',
    description: 'Job ID to get status for',
    example: 'clxyz123456789',
  })
  async getJobStatus(@Param('jobId') jobId: string) {
    return this.filesService.getJobStatus(jobId);
  }

  @Get('stream/:jobId')
  @ApiOperation({
    summary: 'Stream job progress updates',
    description:
      'Server-sent events endpoint that streams job progress updates until completion',
  })
  @ApiParam({
    name: 'jobId',
    description: 'Job ID to stream updates for',
    example: 'clxyz123456789',
  })
  @ApiQuery({
    name: 'token',
    description: 'JWT token for authentication',
    required: true,
  })
  @Sse('stream/:jobId')
  streamJobProgress(
    @Param('jobId') jobId: string,
    @GetUser('id') userId: string,
  ): Observable<MessageEvent> {
    console.log(`SSE request for job ${jobId} by user ${userId}`);

    return interval(1000).pipe(
      switchMap(() => this.filesService.getJobStatus(jobId)),
      map((job) => {
        console.log(
          `Job ${jobId} status: ${job.status}, job.userId: ${job.userId}, authenticated userId: ${userId}`,
        );

        // Verify the job belongs to the authenticated user
        if (job.userId !== userId) {
          console.error(
            `Access denied: job.userId (${job.userId}) !== authenticated userId (${userId})`,
          );
          throw new UnauthorizedException('Access denied to this job');
        }

        return {
          data: JSON.stringify({
            status: job.status,
            progress: job.progress,
            completedAt: job.completedAt,
          }),
        };
      }),
      takeWhile((response: any) => {
        const data = JSON.parse(response.data);
        return data.status !== 'completed' && data.status !== 'failed';
      }, true),
    );
  }

  @Post('upload-files')
  @ApiOperation({
    summary: 'Upload XLIFF file with Term List for AI processing',
    description: `Upload an XLIFF file and Term List (CSV) together with style guide for AI-powered translation quality assurance. 
    
**What This Endpoint Does:**
- Accepts XLIFF file (.xliff or .xml) and Term List file (.csv) in a single request
- Validates both file contents for proper format and structure
- Processes the files with AI using the provided style guide
- Stores all files (XLIFF, Term List, and AI result) in the database
- Returns AI analysis results in markdown format

**File Requirements:**
- **XLIFF File**: Must be valid XML with XLIFF structure, source/target elements, and language attributes. Supports .xliff, .xlf, .sdlxliff (SDL Trados), .mxliff formats
- **Term List**: Must be CSV with bilingual columns (e.g., "source,target" or "original,translation")
- **Style Guide**: Optional text instructions that get appended to the AI prompt

**Prerequisites:**
- Project must exist and belong to authenticated user
- Valid JWT token required

**Response:**
- Success: AI analysis result + file metadata for all uploaded files
- Failure: Error message + metadata for successfully uploaded files`,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['xliffFile', 'projectId'],
      properties: {
        xliffFile: {
          type: 'string',
          format: 'binary',
          description:
            'XLIFF file (.xliff or .xml) for translation quality assurance',
          example: 'document.xliff',
        },
        termListFile: {
          type: 'string',
          format: 'binary',
          description:
            'CSV, XLSX, or XLS file containing bilingual term pairs for terminology consistency (optional)',
          example: 'glossary.csv',
        },
        projectId: {
          type: 'string',
          format: 'uuid',
          description: 'Project ID to associate the files with',
          example: '123e4567-e89b-12d3-a456-426614174000',
        },
        projectInstructions: {
          type: 'string',
          description:
            'JSON string containing structured project instructions for AI analysis (optional)',
          example: JSON.stringify({
            projectContext:
              'Medical device user manual translation for FDA submission',
            tone: 'formal, technical',
            genderHandling: 'Use gender-neutral language where possible',
            styleGuideHighlights:
              'Follow FDA terminology standards, maintain brand consistency',
          }),
        },
        audience: {
          type: 'string',
          description: 'Target audience for the translations (optional)',
          example: 'Healthcare professionals',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Files uploaded and AI processing completed successfully',
    type: XLIFFUploadResponseDto,
    schema: {
      example: {
        success: true,
        aiResult:
          '# Translation Quality Analysis\n\n## Issues Found\n\n1. **Segment 1**: Grammar issue...',
        files: [
          {
            id: 'file-id-1',
            fileName: 'document.xliff',
            type: 'xliff',
            fileUrl: 'https://storage.url/xliff-file',
          },
          {
            id: 'file-id-2',
            fileName: 'glossary.csv',
            type: 'termList',
            fileUrl: 'https://storage.url/csv-file',
          },
          {
            id: 'file-id-3',
            fileName: 'qa-result-1234567890.md',
            type: 'result',
            fileUrl: 'https://storage.url/result-file',
          },
        ],
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      'Validation error - File content invalid, missing files, or format issues',
    schema: {
      example: {
        statusCode: 400,
        message:
          'XLIFF file validation failed: File does not contain XLIFF structure (missing <xliff> tags)',
        error: 'Bad Request',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found or access denied',
    schema: {
      example: {
        statusCode: 404,
        message: 'Project not found or access denied',
        error: 'Not Found',
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - JWT token required',
    schema: {
      example: {
        statusCode: 401,
        message: 'Unauthorized',
        error: 'Unauthorized',
      },
    },
  })
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'xliffFile', maxCount: 1 },
      { name: 'termListFile', maxCount: 1 },
    ]),
  )
  async uploadFiles(
    @UploadedFiles()
    files: {
      xliffFile?: Express.Multer.File[];
      termListFile?: Express.Multer.File[];
    },
    @Body() uploadDto: UploadFileDto,
    @GetUser('id') userId: string,
  ): Promise<XLIFFUploadResponseDto> {
    try {
      files.xliffFile?.forEach(fixFilenameEncoding);
      files.termListFile?.forEach(fixFilenameEncoding);

      // Validate that at least one file is provided
      if (!files.xliffFile && !files.termListFile) {
        throw new BadRequestException(
          'At least one file (XLIFF or Term List) is required',
        );
      }

      const xliffFile = files.xliffFile?.[0] || null;
      const termListFile = files.termListFile?.[0] || null;

      // Validate XLIFF file (only if provided)
      if (xliffFile) {
        const isValidXliffFile =
          xliffFile.mimetype.includes('xml') ||
          xliffFile.originalname.endsWith('.xliff') ||
          xliffFile.originalname.endsWith('.xlf') ||
          xliffFile.originalname.endsWith('.sdlxliff') ||
          xliffFile.originalname.endsWith('.mqxliff') ||
          xliffFile.originalname.endsWith('.mxliff');

        if (!isValidXliffFile) {
          throw new BadRequestException(
            'XLIFF file must be an XML, .xliff, .xlf, .sdlxliff, .mqxliff, or .mxliff file',
            // 'XLIFF file must be an XML, .xliff, .xlf, .sdlxliff file',
          );
        }
      }

      // Validate Term List file (only if provided)
      if (termListFile) {
        const isValidTermListFile =
          termListFile.mimetype.includes('csv') ||
          termListFile.originalname.match(/\.(csv|xlsx|xls)$/i) ||
          termListFile.mimetype.includes('spreadsheet') ||
          termListFile.mimetype.includes('excel');

        if (!isValidTermListFile) {
          throw new BadRequestException(
            'Term List file must be a CSV, XLSX, or XLS file',
          );
        }
      }

      // If only term list is provided, use the term list only upload method
      if (!xliffFile && termListFile) {
        return this.filesService.uploadTermListOnly(
          termListFile,
          uploadDto,
          userId,
        );
      }

      // At this point, xliffFile must exist (term-list-only case handled above)
      return this.filesService.uploadXLIFFWithTermList(
        xliffFile!,
        termListFile,
        uploadDto,
        userId,
      );
    } catch (error) {
      console.error('File upload error:', error);
      throw error;
    }
  }

  @Get('project/:projectId')
  @ApiOperation({
    summary: 'Get files by project',
    description:
      'Retrieve all files associated with a specific project including XLIFF, Term List, and AI result files',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Files retrieved successfully',
    schema: {
      example: [
        {
          id: 'file-id-1',
          fileName: 'document.xliff',
          type: 'xliff',
          fileUrl: 'https://storage.url/xliff-file',
          fileSize: 1024,
          mimeType: 'application/xml',
          createdAt: '2024-01-01T00:00:00.000Z',
        },
        {
          id: 'file-id-2',
          fileName: 'glossary.csv',
          type: 'termList',
          fileUrl: 'https://storage.url/csv-file',
          fileSize: 512,
          mimeType: 'text/csv',
          createdAt: '2024-01-01T00:00:00.000Z',
        },
      ],
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found or access denied',
  })
  async getFilesByProject(
    @Param('projectId') projectId: string,
    @Request() req,
  ) {
    return this.filesService.getFilesByProject(
      projectId,
      req.user.id,
      req.user.role,
    );
  }

  @Get('type/:type')
  @ApiOperation({
    summary: 'Get files by type',
    description:
      'Retrieve all files of a specific type for the authenticated user across all projects',
  })
  @ApiParam({
    name: 'type',
    description: 'File type to filter by',
    enum: ['xliff', 'termList', 'styleGuide', 'result'],
    example: 'xliff',
  })
  @ApiResponse({
    status: 200,
    description: 'Files retrieved successfully',
    schema: {
      example: [
        {
          id: 'file-id-1',
          fileName: 'document.xliff',
          type: 'xliff',
          fileUrl: 'https://storage.url/xliff-file',
          projectId: 'project-id-1',
          createdAt: '2024-01-01T00:00:00.000Z',
        },
      ],
    },
  })
  async getFilesByType(
    @Param('type') type: FileType,
    @GetUser('id') userId: string,
  ) {
    return this.filesService.getFilesByType(type, userId);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get file by ID',
    description: 'Retrieve a specific file by its ID with full metadata',
  })
  @ApiParam({
    name: 'id',
    description: 'File ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'File retrieved successfully',
    schema: {
      example: {
        id: 'file-id-1',
        fileName: 'document.xliff',
        type: 'xliff',
        fileUrl: 'https://storage.url/xliff-file',
        fileSize: 1024,
        mimeType: 'application/xml',
        projectId: 'project-id-1',
        userId: 'user-id-1',
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'File not found or access denied',
  })
  async getFileById(@Param('id') id: string, @GetUser('id') userId: string) {
    return this.filesService.getFileById(id, userId);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete file',
    description:
      'Delete a file and remove it from both Supabase storage and database',
  })
  @ApiParam({
    name: 'id',
    description: 'File ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'File deleted successfully',
    schema: {
      example: {
        message: 'File deleted successfully',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'File not found or access denied',
  })
  async deleteFile(@Param('id') id: string, @GetUser('id') userId: string) {
    return this.filesService.deleteFile(id, userId);
  }

  @Delete('project/:projectId/all')
  @ApiOperation({
    summary: 'Delete all project files',
    description:
      'Delete all files associated with a project (XLIFF, Term List, and Result files) to allow new uploads',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'All project files deleted successfully',
    schema: {
      example: {
        message: 'Successfully deleted 3 files from project',
        deletedFiles: [
          {
            id: 'file-id-1',
            fileName: 'document.xliff',
            type: 'xliff',
          },
          {
            id: 'file-id-2',
            fileName: 'glossary.csv',
            type: 'termList',
          },
          {
            id: 'file-id-3',
            fileName: 'qa-result.md',
            type: 'result',
          },
        ],
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found or access denied',
  })
  async deleteAllProjectFiles(
    @Param('projectId') projectId: string,
    @GetUser('id') userId: string,
  ) {
    return this.filesService.deleteAllProjectFiles(projectId, userId);
  }

  @Get('project/:projectId/status')
  @ApiOperation({
    summary: 'Check project upload status',
    description:
      'Check if a project can accept new file uploads and see what files are already uploaded',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Project upload status retrieved successfully',
    schema: {
      example: {
        projectId: '123e4567-e89b-12d3-a456-426614174000',
        canUpload: false,
        hasFiles: true,
        files: {
          xliff: true,
          termList: true,
          result: true,
        },
        fileList: [
          {
            id: 'file-id-1',
            fileName: 'document.xliff',
            type: 'xliff',
            createdAt: '2024-01-01T00:00:00.000Z',
          },
          {
            id: 'file-id-2',
            fileName: 'glossary.csv',
            type: 'termList',
            createdAt: '2024-01-01T00:00:00.000Z',
          },
        ],
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found or access denied',
  })
  async checkProjectUploadStatus(
    @Param('projectId') projectId: string,
    @Request() req,
  ) {
    return this.filesService.checkProjectUploadStatus(
      projectId,
      req.user.id,
      req.user.role,
    );
  }
}
