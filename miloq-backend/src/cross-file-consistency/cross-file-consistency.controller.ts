import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CrossFileConsistencyService } from './cross-file-consistency.service';
import { CreateConsistencyAnalysisDto } from './dto/create-consistency-analysis.dto';
import { UpdateCheckStatusDto } from './dto/update-check-status.dto';
import { BulkUpdateCheckConfirmationDto } from './dto/bulk-update-check-confirmation.dto';

@Controller()
@UseGuards(JwtAuthGuard)
export class CrossFileConsistencyController {
  constructor(
    private readonly consistencyService: CrossFileConsistencyService,
  ) {}

  /**
   * Create and run a new cross-file consistency analysis
   * POST /projects/:projectId/consistency-analyses
   */
  @Post('projects/:projectId/consistency-analyses')
  async createConsistencyAnalysis(
    @Param('projectId') projectId: string,
    @Body() dto: CreateConsistencyAnalysisDto,
    @Request() req: any,
  ) {
    return this.consistencyService.createConsistencyAnalysis(
      projectId,
      req.user.id,
      dto,
    );
  }

  /**
   * Get all consistency analyses for a project
   * GET /projects/:projectId/consistency-analyses
   */
  @Get('projects/:projectId/consistency-analyses')
  async getConsistencyAnalyses(
    @Param('projectId') projectId: string,
    @Request() req: any,
  ) {
    return this.consistencyService.getConsistencyAnalyses(
      projectId,
      req.user.id,
    );
  }

  /**
   * Get a specific consistency analysis
   * GET /consistency-analyses/:analysisId
   */
  @Get('consistency-analyses/:analysisId')
  async getConsistencyAnalysis(
    @Param('analysisId') analysisId: string,
    @Request() req: any,
  ) {
    return this.consistencyService.getConsistencyAnalysis(
      analysisId,
      req.user.id,
    );
  }

  /**
   * Get checks for a specific consistency analysis with filters
   * GET /consistency-analyses/:analysisId/checks
   */
  @Get('consistency-analyses/:analysisId/checks')
  async getConsistencyChecks(
    @Param('analysisId') analysisId: string,
    @Query('checkType') checkType?: string,
    @Query('status') status?: string,
    @Query('severity') severity?: string,
    @Query('isConfirmed') isConfirmed?: string,
    @Query('search') search?: string,
    @Request() req?: any,
  ) {
    return this.consistencyService.getConsistencyChecks(
      analysisId,
      req.user.id,
      {
        checkType,
        status,
        severity,
        isConfirmed:
          isConfirmed === 'true'
            ? true
            : isConfirmed === 'false'
              ? false
              : undefined,
        search,
      },
    );
  }

  /**
   * Get statistics for a consistency analysis
   * GET /consistency-analyses/:analysisId/statistics
   */
  @Get('consistency-analyses/:analysisId/statistics')
  async getStatistics(
    @Param('analysisId') analysisId: string,
    @Request() req: any,
  ) {
    return this.consistencyService.getStatistics(analysisId, req.user.id);
  }

  /**
   * Bulk confirm/unconfirm checks
   * PATCH /consistency-checks/bulk/confirm
   *
   * Declared before the ':checkId' route below so 'bulk' isn't matched as an id.
   */
  @Patch('consistency-checks/bulk/confirm')
  async bulkUpdateCheckConfirmation(
    @Body() dto: BulkUpdateCheckConfirmationDto,
    @Request() req: any,
  ) {
    return this.consistencyService.bulkUpdateCheckConfirmation(
      dto.checkIds,
      req.user.id,
      dto.isConfirmed,
    );
  }

  /**
   * Update check status
   * PATCH /consistency-checks/:checkId
   */
  @Patch('consistency-checks/:checkId')
  async updateCheckStatus(
    @Param('checkId') checkId: string,
    @Body() dto: UpdateCheckStatusDto,
    @Request() req: any,
  ) {
    return this.consistencyService.updateCheckStatus(checkId, req.user.id, dto);
  }
}
