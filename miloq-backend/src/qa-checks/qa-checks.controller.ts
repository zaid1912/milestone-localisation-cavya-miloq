import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  BadRequestException,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
  ApiBody,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { QAChecksService } from './qa-checks.service';
import { HunspellService } from './services/hunspell.service';
import { CheckCategory, Severity, QACheckStatus } from '@prisma/client';
import {
  QACheckDto,
  UpdateCheckStatusDto,
  CheckStatsDto,
  UpdateCheckConfirmationDto,
  BulkUpdateCheckConfirmationDto,
  CreateCheckCommentDto,
  CheckCommentDto,
  RerunChecksDto,
  GetCheckMetadataResponseDto,
} from './dto/qa-check-response.dto';

@ApiTags('QA Checks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('qa-checks')
export class QAChecksController {
  constructor(
    private readonly qaChecksService: QAChecksService,
    private readonly hunspellService: HunspellService,
  ) {}

  @Get('metadata')
  @ApiOperation({
    summary: 'Get QA check metadata',
    description:
      'Retrieve metadata for all available quality checks including categories, tags, and descriptions',
  })
  @ApiResponse({
    status: 200,
    description: 'Check metadata retrieved successfully',
    type: GetCheckMetadataResponseDto,
  })
  async getCheckMetadata() {
    return this.qaChecksService.getCheckMetadata();
  }

  @Get('health/spell-check')
  @ApiOperation({
    summary: 'Health check for spell check services',
    description:
      'Check the health and status of Hunspell and LanguageTool spell checking services',
  })
  @ApiResponse({
    status: 200,
    description: 'Health check completed successfully',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', example: 'healthy' },
        hunspell: {
          type: 'object',
          properties: {
            available: { type: 'boolean', example: true },
            cachedDictionaries: { type: 'number', example: 5 },
            maxDictionaries: { type: 'number', example: 10 },
            failedDictionaries: { type: 'number', example: 0 },
            languages: {
              type: 'array',
              items: { type: 'string' },
              example: ['en', 'es', 'fr', 'de', 'et', 'it'],
            },
          },
        },
        languageTool: {
          type: 'object',
          properties: {
            available: { type: 'boolean', example: true },
            url: { type: 'string', example: 'http://127.0.0.1:8010' },
          },
        },
        timestamp: { type: 'string', example: '2025-11-20T14:24:00.000Z' },
      },
    },
  })
  async getSpellCheckHealth() {
    const cacheStats = this.hunspellService.getCacheStats();

    // Test LanguageTool availability
    let languageToolAvailable = false;
    const languageToolUrl = 'http://127.0.0.1:8010';
    try {
      // Try to check a simple word to test LanguageTool
      await this.hunspellService['checkSpellingWithLanguageTool']('test', 'en');
      languageToolAvailable = true;
    } catch {
      languageToolAvailable = false;
    }

    return {
      status:
        cacheStats.loaded > 0 || languageToolAvailable ? 'healthy' : 'degraded',
      hunspell: {
        available: cacheStats.loaded > 0,
        cachedDictionaries: cacheStats.loaded,
        maxDictionaries: cacheStats.max,
        failedDictionaries: cacheStats.failed,
        languages: cacheStats.languages,
      },
      languageTool: {
        available: languageToolAvailable,
        url: languageToolUrl,
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Get('qa-analysis/:qaAnalysisId')
  @ApiOperation({
    summary: 'Get all QA checks for an analysis',
    description:
      'Retrieve all quality checks for a specific QA analysis with optional filters',
  })
  @ApiParam({
    name: 'qaAnalysisId',
    description: 'QA Analysis ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiQuery({
    name: 'category',
    required: false,
    enum: CheckCategory,
    description: 'Filter by check category',
  })
  @ApiQuery({
    name: 'severity',
    required: false,
    enum: Severity,
    description: 'Filter by severity',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: QACheckStatus,
    description: 'Filter by status',
  })
  @ApiResponse({
    status: 200,
    description: 'QA checks retrieved successfully',
    type: [QACheckDto],
  })
  async getChecks(
    @Param('qaAnalysisId') qaAnalysisId: string,
    @Req() req: any,
    @Query('category') category?: CheckCategory,
    @Query('severity') severity?: Severity,
    @Query('status') status?: QACheckStatus,
  ) {
    return this.qaChecksService.getChecks(qaAnalysisId, req.user.id, {
      category,
      severity,
      status,
    });
  }

  @Get('qa-analysis/:qaAnalysisId/stats')
  @ApiOperation({
    summary: 'Get QA check statistics',
    description:
      'Retrieve statistics for QA checks (counts by category, severity, status)',
  })
  @ApiParam({
    name: 'qaAnalysisId',
    description: 'QA Analysis ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Statistics retrieved successfully',
    type: CheckStatsDto,
  })
  async getCheckStats(@Param('qaAnalysisId') qaAnalysisId: string, @Req() req: any) {
    return this.qaChecksService.getCheckStats(qaAnalysisId, req.user.id);
  }

  @Get('segment/:segmentId')
  @ApiOperation({
    summary: 'Get checks for a specific segment',
    description: 'Retrieve all quality checks for a specific segment',
  })
  @ApiParam({
    name: 'segmentId',
    description: 'Segment ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Segment checks retrieved successfully',
    type: [QACheckDto],
  })
  async getChecksBySegmentId(@Param('segmentId') segmentId: string, @Req() req: any) {
    return this.qaChecksService.getChecksBySegmentId(segmentId, req.user.id);
  }

  @Patch(':checkId/status')
  @ApiOperation({
    summary: 'Update check status',
    description:
      'Update the status of a QA check (reviewed, ignored, false_positive)',
  })
  @ApiParam({
    name: 'checkId',
    description: 'Check ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Check status updated successfully',
    type: QACheckDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Check not found',
  })
  async updateCheckStatus(
    @Param('checkId') checkId: string,
    @Body() updateDto: UpdateCheckStatusDto,
    @Req() req: any,
  ) {
    return this.qaChecksService.updateCheckStatus(checkId, updateDto.status, req.user.id);
  }

  @Post('qa-analysis/:qaAnalysisId/rerun')
  @ApiOperation({
    summary: 'Re-run QA checks',
    description:
      'Re-run all quality checks for a QA analysis. Optionally accepts array of categories to run selectively.',
  })
  @ApiParam({
    name: 'qaAnalysisId',
    description: 'QA Analysis ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiBody({ type: RerunChecksDto, required: false })
  @ApiResponse({
    status: 200,
    description: 'Checks re-run successfully',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'QA checks completed successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      'Checks already performed for this analysis or validation error',
  })
  @ApiResponse({
    status: 404,
    description: 'QA analysis not found',
  })
  async rerunChecks(
    @Param('qaAnalysisId') qaAnalysisId: string,
    @Body() body: RerunChecksDto = {},
    @Req() req: any,
  ) {
    try {
      await this.qaChecksService.rerunChecks(
        qaAnalysisId,
        req.user.id,
        body.categories,
        body.checkTypes,
      );
      return { message: 'QA checks completed successfully' };
    } catch (error) {
      if (error.message === 'Checks already performed for this analysis') {
        throw new BadRequestException(
          'Checks already performed for this analysis',
        );
      }
      throw error;
    }
  }

  @Patch('bulk/confirm')
  @ApiOperation({
    summary: 'Bulk confirm or unconfirm checks',
    description: 'Update the confirmation status of multiple QA checks',
  })
  @ApiResponse({
    status: 200,
    description: 'Checks confirmation updated successfully',
    schema: {
      type: 'object',
      properties: {
        count: { type: 'number', example: 5 },
      },
    },
  })
  async bulkUpdateCheckConfirmation(
    @Body() updateDto: BulkUpdateCheckConfirmationDto,
    @Req() req: any,
  ) {
    const result = await this.qaChecksService.bulkUpdateCheckConfirmation(
      updateDto.checkIds,
      updateDto.isConfirmed,
      req.user.id,
    );
    return { count: result.count };
  }

  @Get(':checkId')
  @ApiOperation({
    summary: 'Get check by ID',
    description: 'Retrieve a single check with all details including comments',
  })
  @ApiParam({
    name: 'checkId',
    description: 'Check ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Check retrieved successfully',
    type: QACheckDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Check not found',
  })
  async getCheckById(@Param('checkId') checkId: string, @Req() req: any) {
    return this.qaChecksService.getCheckById(checkId, req.user.id);
  }

  @Patch(':checkId/confirm')
  @ApiOperation({
    summary: 'Confirm or unconfirm a check',
    description: 'Update the confirmation status of a QA check',
  })
  @ApiParam({
    name: 'checkId',
    description: 'Check ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Check confirmation updated successfully',
    type: QACheckDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Check not found',
  })
  async updateCheckConfirmation(
    @Param('checkId') checkId: string,
    @Body() updateDto: UpdateCheckConfirmationDto,
    @Req() req: any,
  ) {
    return this.qaChecksService.updateCheckConfirmation(
      checkId,
      updateDto.isConfirmed,
      req.user.id,
    );
  }

  @Get(':checkId/comments')
  @ApiOperation({
    summary: 'Get check comments',
    description: 'Retrieve all comments for a specific check',
  })
  @ApiParam({
    name: 'checkId',
    description: 'Check ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Comments retrieved successfully',
    type: [CheckCommentDto],
  })
  @ApiResponse({
    status: 404,
    description: 'Check not found',
  })
  async getCheckComments(@Param('checkId') checkId: string, @Req() req: any) {
    return this.qaChecksService.getCheckComments(checkId, req.user.id);
  }

  @Post(':checkId/comments')
  @ApiOperation({
    summary: 'Add a comment to a check',
    description: 'Create a new comment for a specific check',
  })
  @ApiParam({
    name: 'checkId',
    description: 'Check ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 201,
    description: 'Comment created successfully',
    type: CheckCommentDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Check not found',
  })
  async addCheckComment(
    @Param('checkId') checkId: string,
    @Body() createDto: CreateCheckCommentDto,
    @Req() req: any,
  ) {
    return this.qaChecksService.addCheckComment(
      checkId,
      req.user.id,
      createDto.content,
    );
  }

  @Delete('comments/:commentId')
  @ApiOperation({
    summary: 'Delete a check comment',
    description: 'Delete a comment (only by the comment author)',
  })
  @ApiParam({
    name: 'commentId',
    description: 'Comment ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Comment deleted successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Comment not found',
  })
  @ApiResponse({
    status: 403,
    description: 'Unauthorized to delete this comment',
  })
  async deleteCheckComment(
    @Param('commentId') commentId: string,
    @Req() req: any,
  ) {
    return this.qaChecksService.deleteCheckComment(commentId, req.user.id);
  }
}
