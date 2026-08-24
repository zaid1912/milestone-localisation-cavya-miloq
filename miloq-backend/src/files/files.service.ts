/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { SupabaseService } from '../supabase/supabase.service';
import { AIService } from '../ai-processing/ai.service';
import { FileValidationService } from './file-validation.service';
import { UploadFileDto, XLIFFUploadResponseDto } from './dto/upload-file.dto';
import { prefilterAndDedupeSegments } from '../ai-processing/segment-prefilter';
import { FileType } from '@prisma/client';
import { AIProvidersService } from '../ai-providers/ai-providers.service';
import { AuthService } from '../auth/auth.service';
import { toLanguageCode } from './language-codes';
import { assertProjectOwnership } from '../common/access/project-access.util';
import { decryptProject } from '../common/crypto/crypto-records';

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supabaseService: SupabaseService,
    private readonly aiService: AIService,
    private readonly fileValidationService: FileValidationService,
    private readonly aiProvidersService: AIProvidersService,
    private readonly authService: AuthService,
  ) {}

  // New method: Upload files only without triggering QA analysis
  /**
   * Segment statistics for pre-flight cost estimation, computed from the
   * buffer that validation has already parsed. Stored on the File row so the
   * estimate never has to re-download a large file from storage.
   *
   * aiSegmentCount runs the real prefilter, so duplicate-heavy files are
   * estimated on the segments that actually reach the model.
   */
  private computeSegmentStats(
    content: string,
    isCsv: boolean,
    sourceLanguage?: string,
    targetLanguage?: string,
  ): { segmentCount: number; aiSegmentCount: number; segmentChars: number } | null {
    try {
      const parsed = isCsv
        ? this.fileValidationService.parseCSVForBilingual(
            content,
            sourceLanguage || '',
            targetLanguage || '',
          )
        : this.fileValidationService.parseXLIFFContent(content);

      const { uniqueForAI } = prefilterAndDedupeSegments(parsed.segments);
      const segmentChars = uniqueForAI.reduce(
        (sum, seg) =>
          sum + (seg.sourceText?.length || 0) + (seg.targetText?.length || 0),
        0,
      );
      return {
        segmentCount: parsed.segments.length,
        aiSegmentCount: uniqueForAI.length,
        segmentChars,
      };
    } catch {
      // Never fail an upload because the estimate could not be precomputed;
      // the estimate endpoint falls back to parsing on demand.
      return null;
    }
  }

  async uploadFilesOnly(
    xliffFile: Express.Multer.File | null,
    termListFile: Express.Multer.File | null,
    uploadDto: UploadFileDto,
    userId: string,
    progressCallback: (progress: number) => Promise<void>,
  ): Promise<{
    success: boolean;
    files: Array<{
      id: string;
      fileName: string;
      type: string;
      fileUrl: string;
    }>;
  }> {
    // Phase 1: File validation and upload (0-100%)
    await progressCallback(5);

    await assertProjectOwnership(this.prisma, uploadDto.projectId, userId);

    const projectRowUfo = await this.prisma.project.findFirstOrThrow({
      where: { id: uploadDto.projectId },
    });
    const project = decryptProject(
      projectRowUfo,
      projectRowUfo.userId,
    ) as typeof projectRowUfo;

    await progressCallback(20);

    // Validate source file content (XLIFF or CSV)
    let sourceLanguage: string | undefined;
    let targetLanguage: string | undefined;
    let segmentStats: {
      segmentCount: number;
      aiSegmentCount: number;
      segmentChars: number;
    } | null = null;
    const isCsvUpload = uploadDto.fileFormat === 'csv';

    if (xliffFile) {
      if (isCsvUpload) {
        // Bilingual CSV upload — languages come from the DTO (dropdowns)
        if (!uploadDto.csvSourceLanguage || !uploadDto.csvTargetLanguage) {
          throw new BadRequestException(
            'csvSourceLanguage and csvTargetLanguage are required when fileFormat is "csv"',
          );
        }

        const csvContent = xliffFile.buffer.toString('utf-8');
        const csvValidation =
          this.fileValidationService.validateBilingualCSVContent(csvContent);

        if (!csvValidation.isValid) {
          throw new BadRequestException(
            `CSV file validation failed: ${csvValidation.errors.join(', ')}`,
          );
        }

        sourceLanguage = uploadDto.csvSourceLanguage;
        targetLanguage = uploadDto.csvTargetLanguage;
        segmentStats = this.computeSegmentStats(
          csvContent,
          true,
          sourceLanguage,
          targetLanguage,
        );
      } else {
        // XLIFF upload — language parsed from file (existing behavior)
        const xliffContent = xliffFile.buffer.toString('utf-8');
        const xliffValidation =
          this.fileValidationService.validateXLIFFContent(xliffContent);

        if (!xliffValidation.isValid) {
          throw new BadRequestException(
            `XLIFF file validation failed: ${xliffValidation.errors.join(', ')}`,
          );
        }

        sourceLanguage = xliffValidation.sourceLanguage;
        targetLanguage = xliffValidation.targetLanguage;
        segmentStats = this.computeSegmentStats(xliffContent, false);
      }
    }

    // Update project metadata with language pair when known.

    if (
      sourceLanguage &&
      targetLanguage &&
      sourceLanguage !== 'auto-detected' &&
      targetLanguage !== 'auto-detected'
    ) {
      const currentProjectName = project.title;

      const languagePattern = /_[\w ()-]+_to_[\w ()-]+$/i;
      const baseProjectName = currentProjectName.replace(languagePattern, '');
      const sourceSuffix = isCsvUpload
        ? toLanguageCode(sourceLanguage)
        : sourceLanguage;
      const targetSuffix = isCsvUpload
        ? toLanguageCode(targetLanguage)
        : targetLanguage;
      const newProjectName = `${baseProjectName}_${sourceSuffix}_to_${targetSuffix}`;

      await this.prisma.project.update({
        where: { id: uploadDto.projectId },
        data: isCsvUpload
          ? { title: newProjectName, sourceLanguage, targetLanguage }
          : { title: newProjectName },
      });
    }

    // Validate Term List file content (only if provided)
    let termListContent: string | null = null;
    let termListValidation: { isValid: boolean; errors: string[] } | null =
      null;

    if (termListFile) {
      // Check if the term list file is XLSX/XLS or CSV
      const isXlsxFile = termListFile.originalname.match(/\.(xlsx|xls)$/i);

      if (isXlsxFile) {
        // Handle XLSX/XLS files
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        const xlsxValidation = this.fileValidationService.validateXLSXContent(
          termListFile.buffer,
        );

        if (!xlsxValidation.isValid) {
          throw new BadRequestException(
            `Term list validation failed: ${xlsxValidation.errors.join(', ')}`,
          );
        }

        termListContent = xlsxValidation.csvContent!;
        termListValidation = { isValid: true, errors: [] };
      } else {
        // Handle CSV files
        termListContent = termListFile.buffer.toString('utf-8');
        termListValidation =
          this.fileValidationService.validateCSVContent(termListContent);

        if (!termListValidation.isValid) {
          throw new BadRequestException(
            `Term list validation failed: ${termListValidation.errors.join(', ')}`,
          );
        }
      }
    }

    await progressCallback(40);

    // Upload files to Supabase
    const uploadedFiles: any[] = [];

    // Upload XLIFF file if provided
    if (xliffFile) {
      const xliffFileUrl = await this.supabaseService.uploadFile(
        xliffFile.buffer,
        xliffFile.originalname,
        uploadDto.projectId,
        userId,
      );

      const savedXliffFile = await this.prisma.file.create({
        data: {
          projectId: uploadDto.projectId,
          userId,
          type: isCsvUpload ? FileType.csv : FileType.xliff,
          fileName: xliffFile.originalname,
          fileUrl: xliffFileUrl,
          fileSize: xliffFile.size,
          mimeType: xliffFile.mimetype,
          segmentCount: segmentStats?.segmentCount ?? null,
          aiSegmentCount: segmentStats?.aiSegmentCount ?? null,
          segmentChars: segmentStats?.segmentChars ?? null,
        },
      });

      uploadedFiles.push(savedXliffFile);
    }

    // Upload term list file if provided
    if (termListFile) {
      const termListFileUrl = await this.supabaseService.uploadFile(
        termListFile.buffer,
        termListFile.originalname,
        uploadDto.projectId,
        userId,
      );

      const savedTermListFile = await this.prisma.file.create({
        data: {
          projectId: uploadDto.projectId,
          userId,
          type: FileType.termList,
          fileName: termListFile.originalname,
          fileUrl: termListFileUrl,
          fileSize: termListFile.size,
          mimeType: termListFile.mimetype,
        },
      });

      uploadedFiles.push(savedTermListFile);
    }

    await progressCallback(100);

    return {
      success: true,
      files: uploadedFiles.map((file) => ({
        id: file.id,
        fileName: file.fileName,
        type: file.type,
        fileUrl: file.fileUrl,
      })),
    };
  }

  // Existing method: Upload files and trigger QA analysis (for backward compatibility)
  async uploadXLIFFWithTermListWithProgress(
    xliffFile: Express.Multer.File,
    termListFile: Express.Multer.File | null,
    uploadDto: UploadFileDto,
    userId: string,
    progressCallback: (progress: number) => Promise<void>,
  ): Promise<XLIFFUploadResponseDto> {
    // Phase 1: File validation and upload (0-20%)
    await progressCallback(5);

    await assertProjectOwnership(this.prisma, uploadDto.projectId, userId);

    const projectRowProg = await this.prisma.project.findFirstOrThrow({
      where: { id: uploadDto.projectId },
    });
    const project = decryptProject(
      projectRowProg,
      projectRowProg.userId,
    ) as typeof projectRowProg;

    await progressCallback(10);

    // Allow multiple file uploads - users can now upload multiple XLIFF and term list files
    // for running different QA analyses within the same project

    await progressCallback(15);

    // Validate XLIFF file content
    const xliffContent = xliffFile.buffer.toString('utf-8');
    const xliffValidation =
      this.fileValidationService.validateXLIFFContent(xliffContent);

    if (!xliffValidation.isValid) {
      throw new BadRequestException(
        `XLIFF file validation failed: ${xliffValidation.errors.join(', ')}`,
      );
    }

    // Extract language codes from XLIFF and update project name
    const sourceLanguageFromXliff = xliffValidation.sourceLanguage;
    const targetLanguageFromXliff = xliffValidation.targetLanguage;

    // Update project name to include language codes if both are available
    if (
      sourceLanguageFromXliff &&
      targetLanguageFromXliff &&
      sourceLanguageFromXliff !== 'auto-detected' &&
      targetLanguageFromXliff !== 'auto-detected'
    ) {
      const currentProjectName = project.title;

      const languagePattern = /_[\w ()-]+_to_[\w ()-]+$/i;
      const baseProjectName = currentProjectName.replace(languagePattern, '');
      const newProjectName = `${baseProjectName}_${sourceLanguageFromXliff}_to_${targetLanguageFromXliff}`;

      // Update the project name in the database
      await this.prisma.project.update({
        where: { id: uploadDto.projectId },
        data: { title: newProjectName },
      });
    }

    // Validate Term List file content (only if provided)
    let termListContent: string | null = null;
    let termListValidation: { isValid: boolean; errors: string[] } | null =
      null;

    if (termListFile) {
      // Check if the term list file is XLSX/XLS or CSV
      const isXlsxFile = termListFile.originalname.match(/\.(xlsx|xls)$/i);

      if (isXlsxFile) {
        // Handle XLSX/XLS files
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        const xlsxValidation = this.fileValidationService.validateXLSXContent(
          termListFile.buffer,
        );

        if (!xlsxValidation.isValid) {
          throw new BadRequestException(
            `Term list validation failed: ${xlsxValidation.errors.join(', ')}`,
          );
        }

        termListContent = xlsxValidation.csvContent!;
        termListValidation = { isValid: true, errors: [] };
      } else {
        // Handle CSV files
        termListContent = termListFile.buffer.toString('utf-8');
        termListValidation =
          this.fileValidationService.validateCSVContent(termListContent);

        if (!termListValidation.isValid) {
          throw new BadRequestException(
            `Term list validation failed: ${termListValidation.errors.join(', ')}`,
          );
        }
      }
    }

    await progressCallback(20);

    // Upload files to Supabase
    const xliffFileUrl = await this.supabaseService.uploadFile(
      xliffFile.buffer,
      xliffFile.originalname,
      uploadDto.projectId,
      userId,
    );

    let termListFileUrl: string | null = null;
    if (termListFile) {
      termListFileUrl = await this.supabaseService.uploadFile(
        termListFile.buffer,
        termListFile.originalname,
        uploadDto.projectId,
        userId,
      );
    }

    await progressCallback(25);

    // Save file metadata to database
    const savedXliffFile = await this.prisma.file.create({
      data: {
        projectId: uploadDto.projectId,
        userId,
        type: FileType.xliff,
        fileName: xliffFile.originalname,
        fileUrl: xliffFileUrl,
        fileSize: xliffFile.size,
        mimeType: xliffFile.mimetype,
      },
    });

    let savedTermListFile: any = null;
    if (termListFile && termListFileUrl) {
      savedTermListFile = await this.prisma.file.create({
        data: {
          projectId: uploadDto.projectId,
          userId,
          type: FileType.termList,
          fileName: termListFile.originalname,
          fileUrl: termListFileUrl,
          fileSize: termListFile.size,
          mimeType: termListFile.mimetype,
        },
      });
    }

    await progressCallback(30);

    try {
      // Parse XLIFF content to extract segments
      const xliffData =
        this.fileValidationService.parseXLIFFContent(xliffContent);

      // Validate file size and segment count to prevent expensive processing
      const fileSizeMB = xliffFile.size / (1024 * 1024);
      const segmentCount = xliffData.segments.length;

      // Warning for large files with few segments (potential parsing issue)
      if (fileSizeMB > 2 && segmentCount < 10) {
        console.warn(
          `SUSPICIOUS FILE: ${xliffFile.originalname} is ${fileSizeMB.toFixed(2)}MB but only has ${segmentCount} segments. Possible malformed XLIFF.`,
        );
      }

      // Check for oversized individual segments
      const maxSegmentSize = 100000; // ~25K tokens
      for (const segment of xliffData.segments) {
        const segmentSize =
          segment.sourceText.length + segment.targetText.length;
        if (segmentSize > maxSegmentSize) {
          throw new BadRequestException(
            `Segment ${segment.segmentId} is too large (${segmentSize} characters). ` +
              `Maximum allowed is ${maxSegmentSize} characters. ` +
              `Please split this into smaller segments or use a properly segmented XLIFF file.`,
          );
        }
      }

      console.log(
        `File validated: ${xliffFile.originalname} - ${fileSizeMB.toFixed(2)}MB, ${segmentCount} segments`,
      );

      // Parse term list to JSON format (empty array if no term list provided)
      const glossaryPairs = termListContent
        ? this.fileValidationService.parseTermListToJSON(termListContent)
        : [];

      // Process projectInstructions if sent as string (from form data)
      let parsedProjectInstructions:
        | {
            projectContext?: string;
            tone?: string;
            genderHandling?: string;
            styleGuideHighlights?: string;
          }
        | undefined = undefined;

      if (uploadDto.projectInstructions) {
        if (typeof uploadDto.projectInstructions === 'string') {
          try {
            parsedProjectInstructions = JSON.parse(
              uploadDto.projectInstructions,
            );
          } catch (e) {
            console.error('Failed to parse projectInstructions:', e);
            parsedProjectInstructions = undefined;
          }
        } else {
          parsedProjectInstructions = uploadDto.projectInstructions;
        }
      }

      // Phase 2: AI Processing (30-90%)
      // Create progress callback that maps AI progress (0-100%) to our range (30-90%)
      const aiProgressCallback = async (aiProgress: number) => {
        const overallProgress = 30 + (aiProgress * 60) / 100; // Map 0-100% to 30-90%
        await progressCallback(Math.round(overallProgress));
      };

      // Get user's effective AI mode (their preference or global default)
      const effectiveAIMode = await this.authService.getEffectiveAIMode(userId);

      // Process with AI with progress tracking
      const analysisResult = await this.aiService.processQAAnalysis(
        xliffData,
        glossaryPairs,
        project,
        parsedProjectInstructions,
        uploadDto.audience,
        aiProgressCallback,
        undefined, // tagParams
        effectiveAIMode, // User's preferred AI mode
      );

      await progressCallback(90);

      // Get the current AI configuration to log correctly
      const aiConfig = await this.aiProvidersService.getCurrentAIConfig();
      console.log(
        `${aiConfig.mode.toUpperCase()} AI analysis completed successfully`,
      );

      // Phase 3: Save results (90-100%)
      await progressCallback(95);

      // Create QA Analysis record
      const qaAnalysis = await this.prisma.qAAnalysis.create({
        data: {
          projectId: uploadDto.projectId,
          userId,
          aiProvider:
            await this.aiProvidersService.resolveProviderLabel(effectiveAIMode),
          projectInstructions: parsedProjectInstructions
            ? JSON.stringify(parsedProjectInstructions)
            : null,
          audience: uploadDto.audience,
          sourceLanguage: xliffData.sourceLanguage || null,
          targetLanguage: xliffData.targetLanguage || null,
          status: 'completed',
          totalSegments: analysisResult.totalSegments,
          confirmedSegments: analysisResult.confirmedSegments,
          issuesFound: analysisResult.issuesFound,
          notSureCount: analysisResult.notSureCount,
          // Token usage data
          claudeInputTokens: analysisResult.tokenUsage.claude?.inputTokens || 0,
          claudeOutputTokens:
            analysisResult.tokenUsage.claude?.outputTokens || 0,
          geminiInputTokens: analysisResult.tokenUsage.gemini?.inputTokens || 0,
          geminiOutputTokens:
            analysisResult.tokenUsage.gemini?.outputTokens || 0,
          totalCostUSD: analysisResult.tokenUsage.totalCostUSD,
          modelName: analysisResult.tokenUsage.claude?.modelName ?? null,
          cacheReadInputTokens:
            analysisResult.tokenUsage.claude?.cacheReadInputTokens ?? 0,
          cacheCreationInputTokens:
            analysisResult.tokenUsage.claude?.cacheCreationInputTokens ?? 0,
          pricingSource: analysisResult.tokenUsage.pricingSource,
          costIsEstimate: true,
        } as any, // Temporary type assertion to bypass TypeScript error
      });

      // Create segment results with individual AI responses
      const segmentResultsData = analysisResult.segments.map(
        (segment, index) => ({
          qaAnalysisId: qaAnalysis.id,
          segmentId: segment.segmentId,
          segmentOrder: index + 1, // Store the order starting from 1
          sourceText:
            xliffData.segments.find((s) => s.segmentId === segment.segmentId)
              ?.sourceText || '',
          targetText:
            xliffData.segments.find((s) => s.segmentId === segment.segmentId)
              ?.targetText || '',
          result: segment.result as any,
          reasons: segment.reasons,
          suggestedFix: segment.suggestedFix,
          claudeResult: segment.claudeResult as any,
          geminiResult: segment.geminiResult as any,
          isConfirmed: segment.result === 'YES',
        }),
      );

      await this.prisma.segmentResult.createMany({
        data: segmentResultsData,
      });

      // Generate markdown report for backward compatibility
      const aiResult = this.generateMarkdownReport(
        analysisResult,
        xliffData,
        project,
        aiConfig,
      );

      // Save AI result as a file
      const resultFileName = `qa-result-${Date.now()}.md`;
      const resultFileUrl = await this.supabaseService.uploadFile(
        Buffer.from(aiResult, 'utf-8'),
        resultFileName,
        uploadDto.projectId,
        userId,
      );

      // Save result file metadata
      const resultFile = await this.prisma.file.create({
        data: {
          projectId: uploadDto.projectId,
          userId,
          type: FileType.result,
          fileName: resultFileName,
          fileUrl: resultFileUrl,
          fileSize: Buffer.byteLength(aiResult, 'utf-8'),
          mimeType: 'text/markdown',
        },
      });

      // Update project status to completed after successful QA analysis
      await this.prisma.project.update({
        where: { id: uploadDto.projectId },
        data: {
          status: 'completed',
          progress: 100,
          updatedAt: new Date(),
        },
      });

      await progressCallback(100);

      return {
        success: true,
        aiResult,
        files: [savedXliffFile, savedTermListFile, resultFile]
          .filter(Boolean)
          .map((file) => ({
            id: file.id,
            fileName: file.fileName,
            type: file.type,
            fileUrl: file.fileUrl,
          })),
      };
    } catch (error) {
      // If AI processing fails, still return the uploaded files info
      return {
        success: false,
        aiResult: `AI processing failed: ${error.message}`,
        files: [savedXliffFile, savedTermListFile]
          .filter(Boolean)
          .map((file) => ({
            id: file.id,
            fileName: file.fileName,
            type: file.type,
            fileUrl: file.fileUrl,
          })),
      };
    }
  }

  /**
   * Upload only a term list file (without XLIFF)
   */
  async uploadTermListOnly(
    termListFile: Express.Multer.File,
    uploadDto: UploadFileDto,
    userId: string,
  ): Promise<XLIFFUploadResponseDto> {
    await assertProjectOwnership(this.prisma, uploadDto.projectId, userId);

    // Check if project already has a term list file
    const existingTermList = await this.prisma.file.findFirst({
      where: {
        projectId: uploadDto.projectId,
        type: FileType.termList,
      },
    });

    if (existingTermList) {
      throw new BadRequestException(
        `Project already has a term list file: ${existingTermList.fileName}. ` +
          `Please delete the existing term list before uploading a new one.`,
      );
    }

    // Validate Term List file content
    let termListContent: string;
    const isXlsxFile = termListFile.originalname.match(/\.(xlsx|xls)$/i);

    if (isXlsxFile) {
      const xlsxValidation = this.fileValidationService.validateXLSXContent(
        termListFile.buffer,
      );

      if (!xlsxValidation.isValid) {
        throw new BadRequestException(
          `Term list validation failed: ${xlsxValidation.errors.join(', ')}`,
        );
      }

      termListContent = xlsxValidation.csvContent!;
    } else {
      termListContent = termListFile.buffer.toString('utf-8');
      const csvValidation =
        this.fileValidationService.validateCSVContent(termListContent);

      if (!csvValidation.isValid) {
        throw new BadRequestException(
          `Term list validation failed: ${csvValidation.errors.join(', ')}`,
        );
      }
    }

    // Upload Term List file to Supabase
    const termListFileUrl = await this.supabaseService.uploadFile(
      termListFile.buffer,
      termListFile.originalname,
      uploadDto.projectId,
      userId,
    );

    // Save Term List file metadata to database
    const savedTermListFile = await this.prisma.file.create({
      data: {
        projectId: uploadDto.projectId,
        userId,
        type: FileType.termList,
        fileName: termListFile.originalname,
        fileUrl: termListFileUrl,
        fileSize: termListFile.size,
        mimeType: termListFile.mimetype,
      },
    });

    return {
      success: true,
      aiResult: '',
      files: [
        {
          id: savedTermListFile.id,
          fileName: savedTermListFile.fileName,
          type: savedTermListFile.type,
          fileUrl: savedTermListFile.fileUrl,
        },
      ],
    };
  }

  async uploadXLIFFWithTermList(
    xliffFile: Express.Multer.File,
    termListFile: Express.Multer.File | null,
    uploadDto: UploadFileDto,
    userId: string,
  ): Promise<XLIFFUploadResponseDto> {
    // Assert caller owns the project before uploading
    await assertProjectOwnership(this.prisma, uploadDto.projectId, userId);

    const projectRowLeg = await this.prisma.project.findFirstOrThrow({
      where: { id: uploadDto.projectId },
    });
    const project = decryptProject(projectRowLeg, projectRowLeg.userId);

    // Check if project already has uploaded files (prevent duplicate uploads)
    const existingFiles = await this.prisma.file.findFirst({
      where: {
        projectId: uploadDto.projectId,
        userId,
        type: { in: [FileType.xliff, FileType.csv, FileType.termList] },
      },
    });

    if (existingFiles) {
      throw new BadRequestException(
        `Project already has uploaded files. Each project can only have one set of XLIFF and Term List files. ` +
          `Existing file: ${existingFiles.fileName} (${existingFiles.type})`,
      );
    }

    // Validate XLIFF file content
    const xliffContent = xliffFile.buffer.toString('utf-8');
    const xliffValidation =
      this.fileValidationService.validateXLIFFContent(xliffContent);

    if (!xliffValidation.isValid) {
      throw new BadRequestException(
        `XLIFF file validation failed: ${xliffValidation.errors.join(', ')}`,
      );
    }

    // Validate Term List file content (only if provided)
    let termListContent: string | null = null;
    let termListValidation: { isValid: boolean; errors: string[] } | null =
      null;

    if (termListFile) {
      // Check if the term list file is XLSX/XLS or CSV
      const isXlsxFile = termListFile.originalname.match(/\.(xlsx|xls)$/i);

      if (isXlsxFile) {
        // Handle XLSX/XLS files
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        const xlsxValidation = this.fileValidationService.validateXLSXContent(
          termListFile.buffer,
        );

        if (!xlsxValidation.isValid) {
          throw new BadRequestException(
            `Term list validation failed: ${xlsxValidation.errors.join(', ')}`,
          );
        }

        termListContent = xlsxValidation.csvContent!;
        termListValidation = { isValid: true, errors: [] };
      } else {
        // Handle CSV files
        termListContent = termListFile.buffer.toString('utf-8');
        termListValidation =
          this.fileValidationService.validateCSVContent(termListContent);

        if (!termListValidation.isValid) {
          throw new BadRequestException(
            `Term list validation failed: ${termListValidation.errors.join(', ')}`,
          );
        }
      }
    }

    // Upload XLIFF file to Supabase
    const xliffFileUrl = await this.supabaseService.uploadFile(
      xliffFile.buffer,
      xliffFile.originalname,
      uploadDto.projectId,
      userId,
    );

    // Upload Term List file to Supabase (only if provided)
    let termListFileUrl: string | null = null;
    if (termListFile) {
      termListFileUrl = await this.supabaseService.uploadFile(
        termListFile.buffer,
        termListFile.originalname,
        uploadDto.projectId,
        userId,
      );
    }

    // Save XLIFF file metadata to database
    const savedXliffFile = await this.prisma.file.create({
      data: {
        projectId: uploadDto.projectId,
        userId,
        type: FileType.xliff,
        fileName: xliffFile.originalname,
        fileUrl: xliffFileUrl,
        fileSize: xliffFile.size,
        mimeType: xliffFile.mimetype,
      },
    });

    // Save Term List file metadata to database (only if provided)
    let savedTermListFile: any = null;
    if (termListFile && termListFileUrl) {
      savedTermListFile = await this.prisma.file.create({
        data: {
          projectId: uploadDto.projectId,
          userId,
          type: FileType.termList,
          fileName: termListFile.originalname,
          fileUrl: termListFileUrl,
          fileSize: termListFile.size,
          mimeType: termListFile.mimetype,
        },
      });
    }

    try {
      // Parse XLIFF content to extract segments
      const xliffData =
        this.fileValidationService.parseXLIFFContent(xliffContent);

      // Parse term list to JSON format (empty array if no term list provided)
      const glossaryPairs = termListContent
        ? this.fileValidationService.parseTermListToJSON(termListContent)
        : [];

      // Process projectInstructions if sent as string (from form data)
      let parsedProjectInstructions:
        | {
            projectContext?: string;
            tone?: string;
            genderHandling?: string;
            styleGuideHighlights?: string;
          }
        | undefined = undefined;

      if (uploadDto.projectInstructions) {
        if (typeof uploadDto.projectInstructions === 'string') {
          try {
            parsedProjectInstructions = JSON.parse(
              uploadDto.projectInstructions,
            );
          } catch (e) {
            console.error('Failed to parse projectInstructions:', e);
            parsedProjectInstructions = undefined;
          }
        } else {
          parsedProjectInstructions = uploadDto.projectInstructions;
        }
      }

      // Get user's effective AI mode (their preference or global default)
      const effectiveAIMode = await this.authService.getEffectiveAIMode(userId);

      // Process with AI using user's preferred mode
      const analysisResult = await this.aiService.processQAAnalysis(
        xliffData,
        glossaryPairs,
        project,
        parsedProjectInstructions,
        uploadDto.audience,
        undefined, // progressCallback
        undefined, // tagParams
        effectiveAIMode, // User's preferred AI mode
      );

      // Get the current AI configuration to log correctly
      const aiConfig = await this.aiProvidersService.getCurrentAIConfig();
      console.log(
        `${aiConfig.mode.toUpperCase()} AI analysis completed successfully`,
      );

      // Create QA Analysis record
      const qaAnalysis = await this.prisma.qAAnalysis.create({
        data: {
          projectId: uploadDto.projectId,
          userId,
          aiProvider:
            await this.aiProvidersService.resolveProviderLabel(effectiveAIMode), // Actual AI mode used, expanded to the specific model when generic
          projectInstructions: parsedProjectInstructions
            ? JSON.stringify(parsedProjectInstructions)
            : null,
          audience: uploadDto.audience,
          sourceLanguage: xliffData.sourceLanguage || null,
          targetLanguage: xliffData.targetLanguage || null,
          status: 'completed',
          totalSegments: analysisResult.totalSegments,
          confirmedSegments: analysisResult.confirmedSegments,
          issuesFound: analysisResult.issuesFound,
          notSureCount: analysisResult.notSureCount,
          // Token usage data
          claudeInputTokens: analysisResult.tokenUsage.claude?.inputTokens || 0,
          claudeOutputTokens:
            analysisResult.tokenUsage.claude?.outputTokens || 0,
          geminiInputTokens: analysisResult.tokenUsage.gemini?.inputTokens || 0,
          geminiOutputTokens:
            analysisResult.tokenUsage.gemini?.outputTokens || 0,
          totalCostUSD: analysisResult.tokenUsage.totalCostUSD,
          modelName: analysisResult.tokenUsage.claude?.modelName ?? null,
          cacheReadInputTokens:
            analysisResult.tokenUsage.claude?.cacheReadInputTokens ?? 0,
          cacheCreationInputTokens:
            analysisResult.tokenUsage.claude?.cacheCreationInputTokens ?? 0,
          pricingSource: analysisResult.tokenUsage.pricingSource,
          costIsEstimate: true,
        },
      });

      // Create segment results with individual AI responses
      const segmentResultsData = analysisResult.segments.map(
        (segment, index) => ({
          qaAnalysisId: qaAnalysis.id,
          segmentId: segment.segmentId,
          segmentOrder: index + 1, // Store the order starting from 1
          sourceText:
            xliffData.segments.find((s) => s.segmentId === segment.segmentId)
              ?.sourceText || '',
          targetText:
            xliffData.segments.find((s) => s.segmentId === segment.segmentId)
              ?.targetText || '',
          result: segment.result as any,
          reasons: segment.reasons,
          suggestedFix: segment.suggestedFix,
          claudeResult: segment.claudeResult as any,
          geminiResult: segment.geminiResult as any,
          // Automatically confirm segments that passed AI review (result === 'YES')
          // Only segments with issues (result === 'NO' or 'NOT_SURE') need manual review
          isConfirmed: segment.result === 'YES',
        }),
      );

      await this.prisma.segmentResult.createMany({
        data: segmentResultsData,
      });

      // Generate markdown report for backward compatibility
      const aiResult = this.generateMarkdownReport(
        analysisResult,
        xliffData,
        project,
        aiConfig,
      );

      // Save AI result as a file
      const resultFileName = `qa-result-${Date.now()}.md`;
      const resultFileUrl = await this.supabaseService.uploadFile(
        Buffer.from(aiResult, 'utf-8'),
        resultFileName,
        uploadDto.projectId,
        userId,
      );

      // Save result file metadata
      const resultFile = await this.prisma.file.create({
        data: {
          projectId: uploadDto.projectId,
          userId,
          type: FileType.result,
          fileName: resultFileName,
          fileUrl: resultFileUrl,
          fileSize: Buffer.byteLength(aiResult, 'utf-8'),
          mimeType: 'text/markdown',
        },
      });

      // Update project status to completed after successful QA analysis
      await this.prisma.project.update({
        where: { id: uploadDto.projectId },
        data: {
          status: 'completed',
          progress: 100,
          updatedAt: new Date(),
        },
      });

      return {
        success: true,
        aiResult,
        files: [savedXliffFile, savedTermListFile, resultFile]
          .filter(Boolean) // Remove null values
          .map((file) => ({
            id: file.id,
            fileName: file.fileName,
            type: file.type,
            fileUrl: file.fileUrl,
          })),
      };
    } catch (error) {
      // If AI processing fails, still return the uploaded files info
      return {
        success: false,
        aiResult: `AI processing failed: ${error.message}`,
        files: [savedXliffFile, savedTermListFile]
          .filter(Boolean) // Remove null values
          .map((file) => ({
            id: file.id,
            fileName: file.fileName,
            type: file.type,
            fileUrl: file.fileUrl,
          })),
      };
    }
  }

  async getFilesByProject(projectId: string, userId: string, userRole: string) {
    await assertProjectOwnership(this.prisma, projectId, userId);
    return this.prisma.file.findMany({
      where: { projectId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getFilesByType(type: FileType, userId: string) {
    return this.prisma.file.findMany({
      where: { type, userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getFileById(id: string, userId: string) {
    const file = await this.prisma.file.findFirst({
      where: { id },
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    await assertProjectOwnership(this.prisma, file.projectId, userId);
    return file;
  }

  async deleteFile(id: string, userId: string) {
    const file = await this.prisma.file.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!file) {
      throw new NotFoundException('File not found or already removed');
    }

    const activeAnalysis = await this.prisma.qAAnalysis.findFirst({
      where: {
        status: { in: ['pending', 'processing'] },
        OR: [{ sourceFileId: id }, { termListFileId: id }],
      },
    });
    if (activeAnalysis) {
      throw new ConflictException(
        'Cannot remove this file while an analysis using it is running. Wait for it to finish first.',
      );
    }

    await this.prisma.file.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    try {
      await this.supabaseService.deleteFile(file.fileUrl);
    } catch (e) {
      console.warn(
        `[deleteFile] storage delete failed for ${file.fileUrl}: ${(e as Error).message}`,
      );
    }

    return { message: 'File deleted successfully' };
  }

  async deleteAllProjectFiles(projectId: string, userId: string) {
    await assertProjectOwnership(this.prisma, projectId, userId);

    // Get all files for the project
    const files = await this.prisma.file.findMany({
      where: { projectId },
    });

    if (files.length === 0) {
      return { message: 'No files found for this project' };
    }

    // Delete all files from Supabase storage
    for (const file of files) {
      try {
        await this.supabaseService.deleteFile(file.fileUrl);
      } catch (error) {
        console.warn(
          `Failed to delete file from storage: ${file.fileName}`,
          error.message,
        );
      }
    }

    // Delete all files from database
    await this.prisma.file.deleteMany({
      where: { projectId },
    });

    return {
      message: `Successfully deleted ${files.length} files from project`,
      deletedFiles: files.map((file) => ({
        id: file.id,
        fileName: file.fileName,
        type: file.type,
      })),
    };
  }

  async checkProjectUploadStatus(
    projectId: string,
    userId: string,
    userRole: string,
  ) {
    await assertProjectOwnership(this.prisma, projectId, userId);

    // Check if project has uploaded files
    const files = await this.prisma.file.findMany({
      where: { projectId },
      select: {
        id: true,
        fileName: true,
        type: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    // Get the latest QA analysis to retrieve project instructions and audience
    const qaAnalysis = await this.prisma.qAAnalysis.findFirst({
      where: { projectId },
      select: {
        projectInstructions: true,
        audience: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    let projectInstructions: any = null;
    let audience: string | null = null;

    if (qaAnalysis) {
      // Parse project instructions if they exist
      if (qaAnalysis.projectInstructions) {
        try {
          projectInstructions = JSON.parse(qaAnalysis.projectInstructions);
        } catch (error) {
          console.warn('Failed to parse project instructions JSON:', error);
          projectInstructions = qaAnalysis.projectInstructions;
        }
      }
      audience = qaAnalysis.audience;
    }

    const hasXliff = files.some(
      (file) => file.type === FileType.xliff || file.type === FileType.csv,
    );
    const hasTermList = files.some((file) => file.type === FileType.termList);
    const hasResult = files.some((file) => file.type === FileType.result);

    return {
      projectId,
      canUpload: !hasXliff && !hasTermList,
      hasFiles: files.length > 0,
      files: {
        xliff: hasXliff,
        termList: hasTermList,
        result: hasResult,
      },
      fileList: files,
      projectInstructions,
      audience,
    };
  }

  private generateMarkdownReport(
    analysisResult: any,
    xliffData: any,
    project: any,
    aiConfig: any,
  ): string {
    const confirmedSegments = analysisResult.segments.filter(
      (s: any) => s.result === 'YES',
    );
    const issueSegments = analysisResult.segments.filter(
      (s: any) => s.result === 'NO',
    );
    const notSureSegments = analysisResult.segments.filter(
      (s: any) => s.result === 'NOT_SURE',
    );
    const skippedSegments = analysisResult.segments.filter(
      (s: any) => s.result === 'SKIPPED',
    );

    // Generate AI provider description
    let aiProviderDescription = '';
    switch (aiConfig.mode) {
      case 'dual':
        aiProviderDescription = 'Dual AI (Claude + Gemini)';
        break;
      case 'claude':
        aiProviderDescription = 'Claude (Anthropic)';
        break;
      case 'gemini':
        aiProviderDescription = 'Gemini (Google)';
        break;
      default:
        aiProviderDescription = aiConfig.mode;
    }

    let report = `# Translation QA Analysis Report

**Project:** ${project.title}
**Languages:** ${xliffData.sourceLanguage} → ${xliffData.targetLanguage}
**AI Provider:** ${aiProviderDescription}
**Total Segments:** ${analysisResult.totalSegments}
**Confirmed:** ${analysisResult.confirmedSegments}
**Issues Found:** ${analysisResult.issuesFound}
**Not Sure:** ${analysisResult.notSureCount}
**Skipped:** ${skippedSegments.length}

## Summary

- ✅ **${confirmedSegments.length} segments** are confirmed
- ❌ **${issueSegments.length} segments** have issues requiring attention
- 🟡 **${notSureSegments.length} segments** have AI disagreement (not sure)
- ⏸️ **${skippedSegments.length} segments** were skipped

---

`;

    // Add issue segments details
    if (issueSegments.length > 0) {
      report += `## 🚨 Segments with Issues

`;
      issueSegments.forEach((segment: any) => {
        const xliffSegment = xliffData.segments.find(
          (s: any) => s.segmentId === segment.segmentId,
        );
        report += `### Segment ${segment.segmentId}

**Source:** ${xliffSegment?.sourceText || 'N/A'}
**Target:** ${xliffSegment?.targetText || 'N/A'}
**Issues:** ${segment.reasons || 'No specific reasons provided'}
**Suggested Fix:** ${segment.suggestedFix || 'No suggestion provided'}

---

`;
      });
    }

    // Add not sure segments details
    if (notSureSegments.length > 0) {
      report += `## 🟡 Segments with AI Disagreement (Not Sure)

`;
      notSureSegments.forEach((segment: any) => {
        const xliffSegment = xliffData.segments.find(
          (s: any) => s.segmentId === segment.segmentId,
        );
        report += `### Segment ${segment.segmentId}

**Source:** ${xliffSegment?.sourceText || 'N/A'}
**Target:** ${xliffSegment?.targetText || 'N/A'}
**Issues:** ${segment.reasons || 'Both AIs found different issues'}
**Suggested Fix:** ${segment.suggestedFix || 'Manual review recommended'}

---

`;
      });
    }

    // Add confirmed segments (brief)
    if (confirmedSegments.length > 0) {
      report += `## ✅ Confirmed Segments (${confirmedSegments.length})

The following segments passed QA review:
${confirmedSegments.map((s: any) => `- Segment ${s.segmentId}`).join('\n')}

---

`;
    }

    // Add skipped segments if any
    if (skippedSegments.length > 0) {
      report += `## ⏸️ Skipped Segments (${skippedSegments.length})

The following segments could not be evaluated:
${skippedSegments.map((s: any) => `- Segment ${s.segmentId}`).join('\n')}
`;
    }

    return report;
  }

  async createJobForProject(
    projectId: string,
    userId: string,
    xliffFile: Express.Multer.File,
    termListFile: Express.Multer.File | null,
    uploadDto: any,
  ): Promise<{ jobId: string }> {
    const job = await this.prisma.job.create({
      data: {
        userId,
        projectId,
        status: 'pending',
        progress: 0,
      },
    });

    // Update project status to inProgress immediately when job is created
    await this.prisma.project.update({
      where: { id: projectId },
      data: { status: 'inProgress' },
    });

    // Start background processing with actual file data
    void this.processQAJobInBackground(
      job.id,
      projectId,
      xliffFile,
      termListFile,
      uploadDto,
      userId,
    );

    return { jobId: job.id };
  }

  async getJobStatus(jobId: string) {
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
    });

    if (!job) {
      throw new NotFoundException('Job not found');
    }

    return job;
  }

  private processQAJobInBackground(
    jobId: string,
    projectId: string,
    xliffFile: Express.Multer.File,
    termListFile: Express.Multer.File | null,
    uploadDto: any,
    userId: string,
  ): void {
    // Use setTimeout to avoid blocking
    setTimeout(() => {
      void this.executeJobProcessing(
        jobId,
        projectId,
        xliffFile,
        termListFile,
        uploadDto,
        userId,
      );
    }, 1000); // Start after 1 second
  }

  private async executeJobProcessing(
    jobId: string,
    projectId: string,
    xliffFile: Express.Multer.File,
    termListFile: Express.Multer.File | null,
    uploadDto: any,
    userId: string,
  ): Promise<void> {
    try {
      // Progress callback function to update job progress
      const updateProgress = async (progress: number) => {
        await this.prisma.job.update({
          where: { id: jobId },
          data: { progress },
        });
      };

      // Update status to in-progress and start at 0%
      await this.prisma.job.update({
        where: { id: jobId },
        data: {
          status: 'in-progress',
          progress: 0,
        },
      });

      // Call the real processing method with progress tracking
      await this.uploadXLIFFWithTermListWithProgress(
        xliffFile,
        termListFile,
        uploadDto,
        userId,
        updateProgress,
      );

      // Final update to 100%
      await this.prisma.job.update({
        where: { id: jobId },
        data: {
          progress: 100,
          status: 'completed',
          completedAt: new Date(),
        },
      });
    } catch (error) {
      console.error('Job processing error:', error);
      // Mark job as failed
      await this.prisma.job.update({
        where: { id: jobId },
        data: {
          status: 'failed',
          completedAt: new Date(),
        },
      });
    }
  }
}
