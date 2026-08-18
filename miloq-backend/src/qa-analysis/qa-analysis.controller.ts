import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  Res,
  Request,
  Query,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { QAAnalysisService } from './qa-analysis.service';
import {
  QAAnalysisResponseDto,
  SegmentResultDto,
  UpdateSegmentConfirmationDto,
  UpdateSegmentTargetTextDto,
  SegmentCommentDto,
  CreateSegmentCommentDto,
  UpdateSegmentCommentDto,
} from './dto/qa-analysis-response.dto';

@ApiTags('QA Analysis')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('qa-analysis')
export class QAAnalysisController {
  constructor(private readonly qaAnalysisService: QAAnalysisService) {}

  @Get('project/:projectId/list')
  @ApiOperation({
    summary: 'Get all QA analyses for a project',
    description: 'Retrieve all QA analysis results for a specific project',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'QA analyses retrieved successfully',
    type: [QAAnalysisResponseDto],
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  async getQAAnalysesByProjectId(
    @Param('projectId') projectId: string,
    @Request() req,
  ) {
    return this.qaAnalysisService.getQAAnalysesByProjectId(
      projectId,
      req.user.id,
      req.user.role,
    );
  }

  @Get('project/:projectId')
  @ApiOperation({
    summary: 'Get latest QA analysis for a project',
    description:
      'Retrieve the latest QA analysis result for a specific project (for backward compatibility)',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'QA analysis retrieved successfully',
    type: QAAnalysisResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Project or QA analysis not found',
  })
  async getQAAnalysisByProjectId(
    @Param('projectId') projectId: string,
    @GetUser('id') userId: string,
    @Request() req,
  ) {
    return this.qaAnalysisService.getQAAnalysisByProjectId(
      projectId,
      userId,
      req.user.role,
    );
  }

  @Get('project/:projectId/stats')
  @ApiOperation({
    summary: 'Get QA analysis statistics for a project',
    description:
      'Retrieve detailed statistics for the QA analysis including confirmation counts',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'QA analysis statistics retrieved successfully',
  })
  async getQAAnalysisStats(
    @Param('projectId') projectId: string,
    @GetUser('id') userId: string,
  ) {
    return this.qaAnalysisService.getQAAnalysisStats(projectId, userId);
  }

  @Get('project/:projectId/aggregated-stats')
  @ApiOperation({
    summary: 'Get aggregated tokens and cost for all QA analyses in a project',
    description:
      'Retrieve combined token usage and total cost for all QA analyses in a project',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Aggregated statistics retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        totalAnalyses: { type: 'number', example: 3 },
        tokenUsage: {
          type: 'object',
          properties: {
            claude: {
              type: 'object',
              properties: {
                inputTokens: { type: 'number', example: 15000 },
                outputTokens: { type: 'number', example: 8000 },
                totalTokens: { type: 'number', example: 23000 },
              },
            },
            gemini: {
              type: 'object',
              properties: {
                inputTokens: { type: 'number', example: 12000 },
                outputTokens: { type: 'number', example: 7000 },
                totalTokens: { type: 'number', example: 19000 },
              },
            },
            combined: {
              type: 'object',
              properties: {
                totalTokens: { type: 'number', example: 42000 },
              },
            },
          },
        },
        totalCostUSD: { type: 'number', example: 0.1254 },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  async getProjectQAAnalysesAggregatedStats(
    @Param('projectId') projectId: string,
    @Request() req,
  ) {
    return this.qaAnalysisService.getProjectQAAnalysesAggregatedStats(
      projectId,
      req.user.id,
      req.user.role,
    );
  }

  @Get('project/:projectId/segments')
  @ApiOperation({
    summary: 'Get segments for a project',
    description: "Retrieve all segment results for a project's QA analysis",
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Segments retrieved successfully',
    type: [SegmentResultDto],
  })
  @ApiResponse({
    status: 404,
    description: 'Project or QA analysis not found',
  })
  async getSegmentsByProjectId(
    @Param('projectId') projectId: string,
    @GetUser('id') userId: string,
    @Request() req,
  ) {
    return this.qaAnalysisService.getSegmentsByProjectId(
      projectId,
      userId,
      req.user.role,
    );
  }

  @Get(':qaAnalysisId/segments')
  @ApiOperation({
    summary: 'Get segments by QA analysis ID',
    description: 'Retrieve all segment results for a specific QA analysis',
  })
  @ApiParam({
    name: 'qaAnalysisId',
    description: 'QA Analysis ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Segments retrieved successfully',
    type: [SegmentResultDto],
  })
  @ApiResponse({
    status: 404,
    description: 'QA analysis not found',
  })
  async getSegmentsByQAAnalysisId(
    @Param('qaAnalysisId') qaAnalysisId: string,
    @GetUser('id') userId: string,
    @Request() req,
  ) {
    return this.qaAnalysisService.getSegmentsByQAAnalysisId(
      qaAnalysisId,
      userId,
      req.user.role,
    );
  }

  @Patch('segments/:segmentId/confirm')
  @ApiOperation({
    summary: 'Update segment confirmation status',
    description:
      'Manually confirm or unconfirm a segment result (for false positives)',
  })
  @ApiParam({
    name: 'segmentId',
    description: 'Segment Result ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Segment confirmation updated successfully',
    type: SegmentResultDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Segment not found',
  })
  async updateSegmentConfirmation(
    @Param('segmentId') segmentId: string,
    @Body() updateDto: UpdateSegmentConfirmationDto,
    @Request() req,
  ) {
    return this.qaAnalysisService.updateSegmentConfirmation(
      segmentId,
      req.user.id,
      updateDto,
      req.user.role,
    );
  }

  @Patch('segments/:segmentId/target-text')
  @ApiOperation({
    summary: 'Update segment target text',
    description: 'Update the target text translation for a segment',
  })
  @ApiParam({
    name: 'segmentId',
    description: 'Segment Result ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Segment target text updated successfully',
    type: SegmentResultDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Segment not found',
  })
  async updateSegmentTargetText(
    @Param('segmentId') segmentId: string,
    @Body() updateDto: UpdateSegmentTargetTextDto,
    @GetUser('id') userId: string,
  ) {
    return this.qaAnalysisService.updateSegmentTargetText(
      segmentId,
      userId,
      updateDto,
    );
  }

  @Get('project/:projectId/export/excel')
  @ApiOperation({
    summary: 'Export latest QA analysis to Excel',
    description:
      'Export the latest QA analysis results to Excel format (for backward compatibility)',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiQuery({
    name: 'filterType',
    description: 'Filter type for segments export',
    required: false,
    enum: ['all', 'issues_only'],
    example: 'issues_only',
  })
  @ApiResponse({
    status: 200,
    description: 'Excel file generated successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Project or QA analysis not found',
  })
  async exportToExcel(
    @Param('projectId') projectId: string,
    @GetUser('id') userId: string,
    @Query('filterType') filterType: string = 'issues_only',
    @Res() res: Response,
    @Request() req,
  ) {
    const buffer = await this.qaAnalysisService.exportQAAnalysisToExcel(
      projectId,
      userId,
      req.user.role,
      filterType,
    );

    const project = await this.qaAnalysisService.getProjectById(projectId);
    const date = new Date().toISOString().split('T')[0];
    const projectTitle = project.title.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `AIQA-Analysis-${projectTitle}_${project.sourceLanguage}_to_${project.targetLanguage}-${date}.xlsx`;

    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });

    res.end(buffer);
  }

  @Get(':qaAnalysisId/export/excel')
  @ApiOperation({
    summary: 'Export specific QA analysis to Excel',
    description:
      'Export a specific QA analysis by ID to Excel format matching the client requirements',
  })
  @ApiParam({
    name: 'qaAnalysisId',
    description: 'QA Analysis ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiQuery({
    name: 'filterType',
    description: 'Filter type for segments export',
    required: false,
    enum: ['all', 'issues_only'],
    example: 'issues_only',
  })
  @ApiResponse({
    status: 200,
    description: 'Excel file generated successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'QA analysis not found',
  })
  async exportQAAnalysisToExcel(
    @Param('qaAnalysisId') qaAnalysisId: string,
    @GetUser('id') userId: string,
    @Query('filterType') filterType: string = 'issues_only',
    @Res() res: Response,
    @Request() req,
  ) {
    const buffer = await this.qaAnalysisService.exportQAAnalysisToExcelById(
      qaAnalysisId,
      userId,
      req.user.role,
      filterType,
    );

    // Get QA analysis and project details for filename
    const qaAnalysis =
      await this.qaAnalysisService.getQAAnalysisByIdForFilename(qaAnalysisId);
    const date = new Date().toISOString().split('T')[0];
    const projectTitle = qaAnalysis.project.title.replace(
      /[^a-zA-Z0-9_-]/g,
      '_',
    );
    const sourceFileName =
      qaAnalysis.sourceFile?.fileName
        ?.replace(/\.[^/.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_') || 'file';
    const filename = `QA-Analysis-${projectTitle}-${sourceFileName}_${qaAnalysis.project.sourceLanguage}_to_${qaAnalysis.project.targetLanguage}-${date}.xlsx`;

    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });

    res.end(buffer);
  }

  @Get('project/:projectId/export/consolidated-project-report')
  @ApiOperation({
    summary: 'Export consolidated project-level report',
    description:
      'Export a comprehensive consolidated report for the entire project including all AI QA issues, rules-based checks, and cross-file consistency checks across all analyses',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description:
      'Excel file with consolidated project report generated successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  async exportConsolidatedProjectReport(
    @Param('projectId') projectId: string,
    @Res() res: Response,
    @Request() req,
  ) {
    const buffer = await this.qaAnalysisService.exportConsolidatedProjectReport(
      projectId,
      req.user.id,
      req.user.role,
    );

    const filename = `qa-project-report-${projectId}-${Date.now()}.xlsx`;

    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });

    res.end(buffer);
  }

  @Post('project/:projectId/export/selective-consolidated-report')
  @ApiOperation({
    summary: 'Export selective consolidated project report',
    description:
      'Export a consolidated report containing only the selected AI QA analyses, file-based check runs, and consistency analyses',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description:
      'Excel file with selective consolidated report generated successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Project not found',
  })
  async exportSelectiveConsolidatedReport(
    @Param('projectId') projectId: string,
    @Body()
    body: {
      qaAnalysisIds?: string[];
      fileBasedCheckRunIds?: string[];
      consistencyAnalysisIds?: string[];
    },
    @Res() res: Response,
    @Request() req,
  ) {
    const buffer =
      await this.qaAnalysisService.exportSelectiveConsolidatedReport(
        projectId,
        req.user.id,
        req.user.role,
        body.qaAnalysisIds || [],
        body.fileBasedCheckRunIds || [],
        body.consistencyAnalysisIds || [],
      );

    const filename = `consolidated-report-${projectId}-${Date.now()}.xlsx`;

    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });

    res.end(buffer);
  }

  @Get(':qaAnalysisId/export/consolidated-report')
  @ApiOperation({
    summary: 'Export consolidated report with AI issues and QA checks',
    description:
      'Export a consolidated report combining both AI-generated issues and QA checks for a specific QA analysis',
  })
  @ApiParam({
    name: 'qaAnalysisId',
    description: 'QA Analysis ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Excel file with consolidated report generated successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'QA analysis not found',
  })
  async exportConsolidatedReport(
    @Param('qaAnalysisId') qaAnalysisId: string,
    @GetUser('id') userId: string,
    @Res() res: Response,
  ) {
    const buffer = await this.qaAnalysisService.exportConsolidatedReport(
      qaAnalysisId,
      userId,
    );

    const filename = `consolidated-report-${qaAnalysisId}-${Date.now()}.xlsx`;

    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });

    res.end(buffer);
  }

  // Comment endpoints
  @Get('segments/:segmentId/comments')
  @ApiOperation({
    summary: 'Get comments for a segment',
    description: 'Retrieve all comments for a specific segment',
  })
  @ApiParam({
    name: 'segmentId',
    description: 'Segment Result ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Comments retrieved successfully',
    type: [SegmentCommentDto],
  })
  @ApiResponse({
    status: 404,
    description: 'Segment not found',
  })
  async getSegmentComments(
    @Param('segmentId') segmentId: string,
    @GetUser('id') userId: string,
    @Request() req,
  ) {
    return this.qaAnalysisService.getSegmentComments(
      segmentId,
      userId,
      req.user.role,
    );
  }

  @Post('segments/:segmentId/comments')
  @ApiOperation({
    summary: 'Add a comment to a segment',
    description: 'Add a new comment to a specific segment',
  })
  @ApiParam({
    name: 'segmentId',
    description: 'Segment Result ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 201,
    description: 'Comment added successfully',
    type: SegmentCommentDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Segment not found',
  })
  async addSegmentComment(
    @Param('segmentId') segmentId: string,
    @Body() createCommentDto: CreateSegmentCommentDto,
    @GetUser('id') userId: string,
    @Request() req,
  ) {
    return this.qaAnalysisService.addSegmentComment(
      segmentId,
      userId,
      createCommentDto,
      req.user.role,
    );
  }

  @Patch('comments/:commentId')
  @ApiOperation({
    summary: 'Update a comment',
    description: 'Update an existing comment (only by the comment author)',
  })
  @ApiParam({
    name: 'commentId',
    description: 'Comment ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Comment updated successfully',
    type: SegmentCommentDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Comment not found',
  })
  @ApiResponse({
    status: 403,
    description: 'Not authorized to update this comment',
  })
  async updateSegmentComment(
    @Param('commentId') commentId: string,
    @Body() updateCommentDto: UpdateSegmentCommentDto,
    @GetUser('id') userId: string,
    @Request() req,
  ) {
    return this.qaAnalysisService.updateSegmentComment(
      commentId,
      userId,
      updateCommentDto,
      req.user.role,
    );
  }

  @Delete('comments/:commentId')
  @ApiOperation({
    summary: 'Delete a comment',
    description: 'Delete an existing comment (only by the comment author)',
  })
  @ApiParam({
    name: 'commentId',
    description: 'Comment ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Comment deleted successfully',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string', example: 'Comment deleted successfully' },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Comment not found',
  })
  @ApiResponse({
    status: 403,
    description: 'Not authorized to delete this comment',
  })
  async deleteSegmentComment(
    @Param('commentId') commentId: string,
    @GetUser('id') userId: string,
    @Request() req,
  ) {
    return this.qaAnalysisService.deleteSegmentComment(
      commentId,
      userId,
      req.user.role,
    );
  }

  @Get('project/:projectId/estimate')
  @ApiOperation({
    summary: 'Estimate the cost of running QA analysis on a file',
    description:
      'Pre-flight estimate of combined input+output cost. Returns whether the ' +
      'estimate exceeds the configured spend threshold, so the UI can block ' +
      'the run before any tokens are spent.',
  })
  @ApiParam({ name: 'projectId', description: 'Project ID' })
  @ApiResponse({ status: 200, description: 'Cost estimate' })
  async estimateAnalysisCost(
    @Param('projectId') projectId: string,
    @Query('sourceFileId') sourceFileId: string,
    @Query('termListFileId') termListFileId: string | undefined,
    @GetUser('id') userId: string,
  ) {
    return this.qaAnalysisService.estimateAnalysisCost(
      projectId,
      userId,
      sourceFileId,
      termListFileId ?? null,
    );
  }

  @Post('project/:projectId/start')
  @ApiOperation({
    summary: 'Start a new QA analysis',
    description:
      'Manually trigger a new QA analysis for selected files in a project',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 201,
    description: 'QA analysis started successfully',
    schema: {
      type: 'object',
      properties: {
        jobId: { type: 'string', example: 'clxyz123456789' },
        message: {
          type: 'string',
          example: 'QA analysis job started successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Project or files not found',
  })
  async startQAAnalysis(
    @Param('projectId') projectId: string,
    @Body()
    startQADto: {
      sourceFileId: string;
      termListFileId?: string;
      analysisName?: string;
      projectInstructions?: {
        projectContext?: string;
        tone?: string;
        genderHandling?: string;
        styleGuideHighlights?: string;
      };
      audience?: string;
    },
    @GetUser('id') userId: string,
  ) {
    const result = await this.qaAnalysisService.startQAAnalysisAsJob(
      projectId,
      userId,
      startQADto.sourceFileId,
      startQADto.termListFileId || null,
      startQADto.analysisName || null,
      startQADto.projectInstructions,
      startQADto.audience,
    );

    return {
      jobId: result.jobId,
      message: 'QA analysis job started successfully',
    };
  }

  @Delete(':qaAnalysisId')
  @ApiOperation({
    summary: 'Delete a QA analysis',
    description: 'Delete a specific QA analysis and all its segment results',
  })
  @ApiParam({
    name: 'qaAnalysisId',
    description: 'QA Analysis ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'QA analysis deleted successfully',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'QA analysis deleted successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'QA analysis not found',
  })
  async deleteQAAnalysis(
    @Param('qaAnalysisId') qaAnalysisId: string,
    @GetUser('id') userId: string,
  ) {
    return this.qaAnalysisService.deleteQAAnalysis(qaAnalysisId, userId);
  }
}
