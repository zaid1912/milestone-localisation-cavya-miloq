import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { isDuplicateRun } from './duplicate-guard';
import {
  estimateAnalysisCost,
  DEFAULT_ESTIMATOR_CONFIG,
} from '../ai-processing/cost-estimator';
import { Prisma } from '@prisma/client';
import { assertProjectOwnership } from '../common/access/project-access.util';
import {
  encryptSegment,
  decryptSegment,
  decryptProject,
  decryptConsistencyCheck,
  decryptFileBasedCheck,
} from '../common/crypto/crypto-records';
import {
  UpdateSegmentConfirmationDto,
  UpdateSegmentTargetTextDto,
  CreateSegmentCommentDto,
  UpdateSegmentCommentDto,
} from './dto/qa-analysis-response.dto';
import * as XLSX from 'xlsx';
import * as ExcelJS from 'exceljs';
import { AIService } from '../ai-processing/ai.service';
import { FileValidationService } from '../files/file-validation.service';
import { SupabaseService } from '../supabase/supabase.service';
import { AIProvidersService } from '../ai-providers/ai-providers.service';
import { QAChecksService } from '../qa-checks/qa-checks.service';
import { FileType } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { CreditsService } from '../credits/credits.service';

@Injectable()
export class QAAnalysisService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AIService,
    private readonly fileValidationService: FileValidationService,
    private readonly supabaseService: SupabaseService,
    private readonly aiProvidersService: AIProvidersService,
    @Inject(forwardRef(() => QAChecksService))
    private readonly qaChecksService: QAChecksService,
    @Inject(forwardRef(() => AuthService))
    private readonly authService: AuthService,
    private readonly creditsService: CreditsService,
  ) {}

  // Helper method to get project by ID for filename generation
  async getProjectById(projectId: string) {
    const projectRow = await this.prisma.project.findFirst({
      where: { id: projectId },
    });

    if (!projectRow) {
      throw new NotFoundException('Project not found');
    }

    return decryptProject(projectRow, projectRow.userId) as typeof projectRow;
  }

  // Helper method to get QA analysis with project for filename generation
  async getQAAnalysisByIdForFilename(qaAnalysisId: string) {
    const qaAnalysis = await this.prisma.qAAnalysis.findFirst({
      where: { id: qaAnalysisId },
      include: {
        project: true,
        sourceFile: {
          select: { fileName: true },
        },
      },
    });

    if (!qaAnalysis) {
      throw new NotFoundException('QA analysis not found');
    }

    return qaAnalysis;
  }

  // Get all QA analyses for a project
  async getQAAnalysesByProjectId(
    projectId: string,
    userId: string,
    userRole: string,
  ) {
    await assertProjectOwnership(this.prisma, projectId, userId);

    // Get all QA analyses for this project
    const qaAnalyses = await this.prisma.qAAnalysis.findMany({
      where: { projectId },
      include: {
        sourceFile: {
          select: { id: true, fileName: true, type: true },
        },
        termListFile: {
          select: { id: true, fileName: true, type: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return qaAnalyses;
  }

  // Get single QA analysis by project ID (latest one for backward compatibility)
  async getQAAnalysisByProjectId(
    projectId: string,
    userId: string,
    userRole: string = 'user',
  ) {
    const qaAnalyses = await this.getQAAnalysesByProjectId(
      projectId,
      userId,
      userRole,
    );

    if (qaAnalyses.length === 0) {
      throw new NotFoundException('No QA analysis found for this project');
    }

    return qaAnalyses[0]; // Return the latest one
  }

  async getSegmentsByQAAnalysisId(
    qaAnalysisId: string,
    userId: string,
    userRole: string = 'user',
  ) {
    // Verify QA analysis exists and caller owns the parent project
    const qaAnalysis = await this.prisma.qAAnalysis.findFirst({
      where: { id: qaAnalysisId },
      select: { projectId: true },
    });

    if (!qaAnalysis) {
      throw new NotFoundException('QA analysis not found');
    }

    await assertProjectOwnership(this.prisma, qaAnalysis.projectId, userId);

    // Get all segment results for this QA analysis
    const segments = await this.prisma.segmentResult.findMany({
      where: { qaAnalysisId },
      orderBy: { segmentOrder: 'asc' }, // Order by segment order from XLIFF file
    });

    return segments.map((s) => decryptSegment(s, userId));
  }

  async getSegmentsByProjectId(
    projectId: string,
    userId: string,
    userRole: string = 'user',
  ) {
    try {
      // Get the QA analysis first
      const qaAnalysis = await this.getQAAnalysisByProjectId(
        projectId,
        userId,
        userRole,
      );

      // Then get the segments
      return this.getSegmentsByQAAnalysisId(qaAnalysis.id, userId, userRole);
    } catch (error) {
      // If no QA analysis exists yet, return empty array
      if (error instanceof NotFoundException) {
        return [];
      }
      throw error;
    }
  }

  async updateSegmentConfirmation(
    segmentId: string,
    userId: string,
    updateDto: UpdateSegmentConfirmationDto,
    userRole: string = 'user',
  ) {
    // Verify segment exists and caller owns the parent project
    const seg = await this.prisma.segmentResult.findFirst({
      where: { id: segmentId },
      select: {
        qaAnalysis: { select: { projectId: true } },
        qaAnalysisId: true,
      },
    });

    if (!seg) {
      throw new NotFoundException('Segment not found');
    }

    await assertProjectOwnership(this.prisma, seg.qaAnalysis.projectId, userId);

    // Fetch full segment for downstream stats update
    const segment = await this.prisma.segmentResult.findFirst({
      where: { id: segmentId },
      include: { qaAnalysis: true },
    });

    if (!segment) {
      throw new NotFoundException('Segment not found');
    }

    // Update the segment confirmation
    const updatedSegment = await this.prisma.segmentResult.update({
      where: { id: segmentId },
      data: encryptSegment(
        {
          isConfirmed: updateDto.isConfirmed,
          reviewedBy: userId,
          reviewedAt: new Date(),
        },
        userId,
      ),
    });

    // Update the QA analysis confirmed segments count
    await this.updateQAAnalysisStats(segment.qaAnalysisId);

    return decryptSegment(updatedSegment, userId);
  }

  async updateSegmentTargetText(
    segmentId: string,
    userId: string,
    updateDto: UpdateSegmentTargetTextDto,
  ) {
    // Verify segment exists and caller owns the parent project
    const segCheck = await this.prisma.segmentResult.findFirst({
      where: { id: segmentId },
      select: { qaAnalysis: { select: { projectId: true } } },
    });

    if (!segCheck) {
      throw new NotFoundException('Segment not found');
    }

    await assertProjectOwnership(
      this.prisma,
      segCheck.qaAnalysis.projectId,
      userId,
    );

    // Update the segment target text
    const updatedSegment = await this.prisma.segmentResult.update({
      where: { id: segmentId },
      data: encryptSegment(
        {
          targetText: updateDto.targetText,
          updatedAt: new Date(),
        },
        userId,
      ),
    });

    return decryptSegment(updatedSegment, userId);
  }

  private async updateQAAnalysisStats(qaAnalysisId: string) {
    // Count confirmed segments and issues
    const stats = await this.prisma.segmentResult.groupBy({
      by: ['result'],
      where: { qaAnalysisId },
      _count: {
        result: true,
      },
    });

    const confirmedCount = await this.prisma.segmentResult.count({
      where: {
        qaAnalysisId,
        OR: [
          { result: 'YES' }, // Automatically confirmed by AI
          { result: 'NO', isConfirmed: true }, // Manual confirmations of flagged segments
          { result: 'NOT_SURE', isConfirmed: true }, // Manual confirmations of unclear segments
        ],
      },
    });

    const issuesCount = await this.prisma.segmentResult.count({
      where: {
        qaAnalysisId,
        result: 'NO',
        isConfirmed: false,
      },
    });

    const notSureCount = await this.prisma.segmentResult.count({
      where: {
        qaAnalysisId,
        result: 'NOT_SURE',
      },
    });

    const totalSegments = await this.prisma.segmentResult.count({
      where: { qaAnalysisId },
    });

    // Update the QA analysis with current stats
    await this.prisma.qAAnalysis.update({
      where: { id: qaAnalysisId },
      data: {
        totalSegments,
        confirmedSegments: confirmedCount,
        issuesFound: issuesCount,
        notSureCount: notSureCount,
        updatedAt: new Date(),
      },
    });
  }

  async getQAAnalysisStats(projectId: string, userId: string) {
    try {
      const qaAnalysis = await this.getQAAnalysisByProjectId(projectId, userId);

      const segments = await this.prisma.segmentResult.findMany({
        where: { qaAnalysisId: qaAnalysis.id },
        select: { result: true, isConfirmed: true },
      });

      const stats = {
        total: segments.length,
        confirmed: segments.filter(
          (s) => s.result === 'YES' || (s.result === 'NO' && s.isConfirmed),
        ).length,
        issues: segments.filter((s) => s.result === 'NO' && !s.isConfirmed)
          .length,
        skipped: segments.filter((s) => s.result === 'SKIPPED').length,
        notSure: segments.filter((s) => s.result === 'NOT_SURE').length,
      };

      return {
        ...qaAnalysis,
        stats,
      };
    } catch (error) {
      // If no QA analysis exists yet, return default stats
      if (error instanceof NotFoundException) {
        return {
          id: null,
          status: 'pending',
          stats: {
            total: 0,
            confirmed: 0,
            issues: 0,
            skipped: 0,
            notSure: 0,
          },
        };
      }
      throw error;
    }
  }

  async exportQAAnalysisToExcel(
    projectId: string,
    userId: string,
    userRole: string = 'user',
    filterType: string = 'issues_only',
  ): Promise<Buffer> {
    await assertProjectOwnership(this.prisma, projectId, userId);

    // Get project details
    const projectRow = await this.prisma.project.findFirst({
      where: { id: projectId },
    });

    if (!projectRow) {
      throw new NotFoundException('Project not found');
    }

    const project = decryptProject(
      projectRow,
      projectRow.userId,
    ) as typeof projectRow;

    // Get QA analysis and segments
    const qaAnalysis = await this.prisma.qAAnalysis.findFirst({
      where: { projectId },
      include: {
        sourceFile: {
          select: { fileName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!qaAnalysis) {
      throw new NotFoundException('QA analysis not found');
    }

    const allSegments = await this.getSegmentsByQAAnalysisId(
      qaAnalysis.id,
      userId,
      userRole,
    );

    // Conditionally filter segments based on filterType
    let segments = allSegments;
    if (filterType === 'issues_only') {
      // Filter segments with issues or manually unconfirmed segments:
      // 1. AI found issues and not confirmed (result = "NO" and isConfirmed = false)
      // 2. AI not sure (result = "NOT_SURE")
      // 3. User manually unconfirmed (isConfirmed = false), except skipped segments
      segments = allSegments.filter(
        (segment) =>
          segment.result === 'NOT_SURE' ||
          (segment.result !== 'SKIPPED' && !segment.isConfirmed),
      );
    }
    // If filterType is 'all', use all segments without filtering

    // Create Excel workbook using ExcelJS for better styling support
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('QA Analysis Report');

    // Set column widths
    worksheet.columns = [
      { width: 12 }, // Segment Number
      { width: 35 }, // Source
      { width: 35 }, // Translation
      { width: 60 }, // QA Issue
      { width: 40 }, // Suggested Fix
      { width: 50 }, // Segment Comment
      { width: 30 }, // File Name
    ];

    // Add header row
    const headerRow = worksheet.addRow([
      'Segment Number',
      'Source',
      'Translation',
      'QA Issue',
      'Suggested Fix',
      'Segment Comment',
      'File Name',
    ]);
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF366092' },
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    // Add data rows
    segments.forEach((segment) => {
      let qaIssues = '';
      let suggestions = '';

      // Cast JSONB fields to proper types for access
      const claudeResult = segment.claudeResult as any;
      const geminiResult = segment.geminiResult as any;

      // Determine QA issues based on AI provider and available results
      // Check if both Claude and Gemini results exist (dual mode)
      const hasBothResults = claudeResult && geminiResult;
      const isClaudeProvider = qaAnalysis.aiProvider?.startsWith('claude');
      const isGeminiProvider = qaAnalysis.aiProvider?.startsWith('gemini');

      if (hasBothResults) {
        // For dual mode, combine both AI results with clear labeling
        const claudeIssues =
          claudeResult?.details || claudeResult?.reasons || '';
        const geminiIssues =
          geminiResult?.details || geminiResult?.reasons || '';

        const issuesParts: string[] = [];
        if (claudeIssues && claudeResult?.result === 'NO') {
          issuesParts.push(claudeIssues);
        }
        if (geminiIssues && geminiResult?.result === 'NO') {
          issuesParts.push(geminiIssues);
        }

        if (issuesParts.length > 0) {
          qaIssues = issuesParts.join(' | ');
        } else if (segment.result === 'NOT_SURE') {
          qaIssues = segment.reasons || 'Review needed';
        } else if (segment.result === 'YES') {
          qaIssues = 'No issues';
        } else {
          qaIssues = segment.reasons || '';
        }
      } else if (isClaudeProvider && claudeResult) {
        // For Claude-only mode (claude, claude-sonnet, claude-haiku)
        if (claudeResult?.result === 'NO') {
          qaIssues =
            claudeResult?.details ||
            claudeResult?.reasons ||
            segment.reasons ||
            'Issues found';
        } else if (segment.result === 'NOT_SURE') {
          qaIssues =
            claudeResult?.reasons || segment.reasons || 'Review needed';
        } else if (segment.result === 'YES') {
          qaIssues = 'No issues';
        } else {
          qaIssues = segment.reasons || '';
        }
      } else if (isGeminiProvider && geminiResult) {
        // For Gemini-only mode (gemini, gemini-flash, gemini-flash-lite)
        if (geminiResult?.result === 'NO') {
          qaIssues =
            geminiResult?.details ||
            geminiResult?.reasons ||
            segment.reasons ||
            'Issues found';
        } else if (segment.result === 'NOT_SURE') {
          qaIssues =
            geminiResult?.reasons || segment.reasons || 'Review needed';
        } else if (segment.result === 'YES') {
          qaIssues = 'No issues';
        } else {
          qaIssues = segment.reasons || '';
        }
      } else {
        // Fallback based on segment result
        if (segment.result === 'NO' && !segment.isConfirmed) {
          qaIssues = segment.reasons || 'Issues found';
        } else if (segment.result === 'NOT_SURE') {
          qaIssues = segment.reasons || 'Review needed';
        } else if (segment.result === 'YES') {
          qaIssues = 'No issues';
        } else {
          qaIssues = segment.reasons || '';
        }
      }

      // Extract suggestions from the appropriate AI result or general suggestedFix
      if (isClaudeProvider && claudeResult?.suggestedFix) {
        suggestions = claudeResult.suggestedFix;
      } else if (isGeminiProvider && geminiResult?.suggestedFix) {
        suggestions = geminiResult.suggestedFix;
      } else if (hasBothResults) {
        // For dual mode, prefer the one that has a suggestion, or combine both
        const claudeSuggestion = claudeResult?.suggestedFix || '';
        const geminiSuggestion = geminiResult?.suggestedFix || '';
        if (claudeSuggestion && geminiSuggestion) {
          suggestions = `${claudeSuggestion} | ${geminiSuggestion}`;
        } else {
          suggestions =
            claudeSuggestion || geminiSuggestion || segment.suggestedFix || '';
        }
      } else {
        suggestions = segment.suggestedFix || '';
      }

      // Format segment comments for better Excel display
      let segmentComments = '';
      if (
        segment.comments &&
        Array.isArray(segment.comments) &&
        segment.comments.length > 0
      ) {
        segmentComments = (segment.comments as any[])
          .map((comment: any, idx: number) => {
            return `[${idx + 1}] ${comment.content}`;
          })
          .join(' | ');
      } else {
        segmentComments = 'No comments';
      }

      // Add row to worksheet
      const row = worksheet.addRow([
        segment.segmentOrder,
        segment.sourceText,
        segment.targetText,
        qaIssues,
        suggestions || 'No suggestions',
        segmentComments,
        qaAnalysis.sourceFile?.fileName || 'Unknown',
      ]);

      // Apply text wrapping to all cells in this row
      row.eachCell((cell, colNumber) => {
        if (colNumber >= 2) {
          // Apply wrapping to all columns except segment number
          cell.alignment = { wrapText: true, vertical: 'top' };
        }
      });
    });

    // Generate Excel buffer using ExcelJS
    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  async exportQAAnalysisToExcelById(
    qaAnalysisId: string,
    userId: string,
    userRole: string = 'user',
    filterType: string = 'issues_only',
  ): Promise<Buffer> {
    // Verify QA analysis exists and caller owns the parent project
    const qaAnalysisCheck = await this.prisma.qAAnalysis.findFirst({
      where: { id: qaAnalysisId },
      select: { projectId: true },
    });

    if (!qaAnalysisCheck) {
      throw new NotFoundException('QA analysis not found');
    }

    await assertProjectOwnership(
      this.prisma,
      qaAnalysisCheck.projectId,
      userId,
    );

    // Get QA analysis with project and source file information
    const qaAnalysis = await this.prisma.qAAnalysis.findFirst({
      where: { id: qaAnalysisId },
      include: {
        project: true,
        sourceFile: {
          select: { fileName: true },
        },
      },
    });

    if (!qaAnalysis) {
      throw new NotFoundException('QA analysis not found');
    }

    // Get segments for this specific QA analysis
    const allSegments = await this.getSegmentsByQAAnalysisId(
      qaAnalysisId,
      userId,
      userRole,
    );

    // Conditionally filter segments based on filterType
    let segments = allSegments;
    if (filterType === 'issues_only') {
      // Filter segments with issues or manually unconfirmed segments:
      // 1. AI found issues and not confirmed (result = "NO" and isConfirmed = false)
      // 2. AI not sure (result = "NOT_SURE")
      // 3. User manually unconfirmed (isConfirmed = false), except skipped segments
      segments = allSegments.filter(
        (segment) =>
          segment.result === 'NOT_SURE' ||
          (segment.result !== 'SKIPPED' && !segment.isConfirmed),
      );
    }
    // If filterType is 'all', use all segments without filtering

    // Create Excel workbook using ExcelJS for better styling support
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('QA Analysis Report');

    // Set column widths
    worksheet.columns = [
      { width: 12 }, // Segment Number
      { width: 35 }, // Source
      { width: 35 }, // Translation
      { width: 60 }, // QA Issue
      { width: 40 }, // Suggested Fix
      { width: 50 }, // Segment Comment
      { width: 30 }, // File Name
    ];

    // Add header row
    const headerRow = worksheet.addRow([
      'Segment Number',
      'Source',
      'Translation',
      'QA Issue',
      'Suggested Fix',
      'Segment Comment',
      'File Name',
    ]);
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF366092' },
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    // Add data rows
    segments.forEach((segment) => {
      let qaIssues = '';
      let suggestions = '';

      // Cast JSONB fields to proper types for access
      const claudeResult = segment.claudeResult as any;
      const geminiResult = segment.geminiResult as any;

      // Determine QA issues based on AI provider and available results
      // Check if both Claude and Gemini results exist (dual mode)
      const hasBothResults = claudeResult && geminiResult;
      const isClaudeProvider = qaAnalysis.aiProvider?.startsWith('claude');
      const isGeminiProvider = qaAnalysis.aiProvider?.startsWith('gemini');

      if (hasBothResults) {
        // For dual mode, combine both AI results with clear labeling
        const claudeIssues =
          claudeResult?.details || claudeResult?.reasons || '';
        const geminiIssues =
          geminiResult?.details || geminiResult?.reasons || '';

        const issuesParts: string[] = [];
        if (claudeIssues && claudeResult?.result === 'NO') {
          issuesParts.push(claudeIssues);
        }
        if (geminiIssues && geminiResult?.result === 'NO') {
          issuesParts.push(geminiIssues);
        }

        if (issuesParts.length > 0) {
          qaIssues = issuesParts.join(' | ');
        } else if (segment.result === 'NOT_SURE') {
          qaIssues = segment.reasons || 'Review needed';
        } else if (segment.result === 'YES') {
          qaIssues = 'No issues';
        } else {
          qaIssues = segment.reasons || '';
        }
      } else if (isClaudeProvider && claudeResult) {
        // For Claude-only mode (claude, claude-sonnet, claude-haiku)
        if (claudeResult?.result === 'NO') {
          qaIssues =
            claudeResult?.details ||
            claudeResult?.reasons ||
            segment.reasons ||
            'Issues found';
        } else if (segment.result === 'NOT_SURE') {
          qaIssues =
            claudeResult?.reasons || segment.reasons || 'Review needed';
        } else if (segment.result === 'YES') {
          qaIssues = 'No issues';
        } else {
          qaIssues = segment.reasons || '';
        }
      } else if (isGeminiProvider && geminiResult) {
        // For Gemini-only mode (gemini, gemini-flash, gemini-flash-lite)
        if (geminiResult?.result === 'NO') {
          qaIssues =
            geminiResult?.details ||
            geminiResult?.reasons ||
            segment.reasons ||
            'Issues found';
        } else if (segment.result === 'NOT_SURE') {
          qaIssues =
            geminiResult?.reasons || segment.reasons || 'Review needed';
        } else if (segment.result === 'YES') {
          qaIssues = 'No issues';
        } else {
          qaIssues = segment.reasons || '';
        }
      } else {
        // Fallback based on segment result
        if (segment.result === 'NO' && !segment.isConfirmed) {
          qaIssues = segment.reasons || 'Issues found';
        } else if (segment.result === 'NOT_SURE') {
          qaIssues = segment.reasons || 'Review needed';
        } else if (segment.result === 'YES') {
          qaIssues = 'No issues';
        } else {
          qaIssues = segment.reasons || '';
        }
      }

      // Extract suggestions from the appropriate AI result or general suggestedFix
      if (isClaudeProvider && claudeResult?.suggestedFix) {
        suggestions = claudeResult.suggestedFix;
      } else if (isGeminiProvider && geminiResult?.suggestedFix) {
        suggestions = geminiResult.suggestedFix;
      } else if (hasBothResults) {
        // For dual mode, prefer the one that has a suggestion, or combine both
        const claudeSuggestion = claudeResult?.suggestedFix || '';
        const geminiSuggestion = geminiResult?.suggestedFix || '';
        if (claudeSuggestion && geminiSuggestion) {
          suggestions = `${claudeSuggestion} | ${geminiSuggestion}`;
        } else {
          suggestions =
            claudeSuggestion || geminiSuggestion || segment.suggestedFix || '';
        }
      } else {
        suggestions = segment.suggestedFix || '';
      }

      // Format segment comments for better Excel display
      let segmentComments = '';
      if (
        segment.comments &&
        Array.isArray(segment.comments) &&
        segment.comments.length > 0
      ) {
        segmentComments = (segment.comments as any[])
          .map((comment: any, idx: number) => {
            return `[${idx + 1}] ${comment.content}`;
          })
          .join(' | ');
      } else {
        segmentComments = 'No comments';
      }

      // Add row to worksheet
      const row = worksheet.addRow([
        segment.segmentOrder,
        segment.sourceText,
        segment.targetText,
        qaIssues,
        suggestions || 'No suggestions',
        segmentComments,
        qaAnalysis.sourceFile?.fileName || 'Unknown',
      ]);

      // Apply text wrapping to all cells in this row
      row.eachCell((cell, colNumber) => {
        if (colNumber >= 2) {
          // Apply wrapping to all columns except segment number
          cell.alignment = { wrapText: true, vertical: 'top' };
        }
      });
    });

    // Generate Excel buffer using ExcelJS
    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  // Comment methods
  async getSegmentComments(
    segmentId: string,
    userId: string,
    userRole: string = 'user',
  ) {
    // Verify segment exists and caller owns the parent project
    const segCheck = await this.prisma.segmentResult.findFirst({
      where: { id: segmentId },
      select: {
        id: true,
        comments: true,
        qaAnalysis: { select: { projectId: true } },
      },
    });

    if (!segCheck) {
      throw new NotFoundException('Segment not found');
    }

    await assertProjectOwnership(
      this.prisma,
      segCheck.qaAnalysis.projectId,
      userId,
    );

    // Return the comments array from the JSON field, or empty array if null
    return (segCheck.comments as any[]) || [];
  }

  async addSegmentComment(
    segmentId: string,
    userId: string,
    createCommentDto: CreateSegmentCommentDto,
    userRole: string = 'user',
  ) {
    // Verify segment exists and caller owns the parent project
    const segment = await this.prisma.segmentResult.findFirst({
      where: { id: segmentId },
      select: {
        id: true,
        comments: true,
        qaAnalysis: { select: { projectId: true } },
      },
    });

    if (!segment) {
      throw new NotFoundException('Segment not found');
    }

    await assertProjectOwnership(
      this.prisma,
      segment.qaAnalysis.projectId,
      userId,
    );

    // Get user details for the comment
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        // Note: Add avatarUrl field to User model in the future if needed
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Create new comment object
    const newComment = {
      id: crypto.randomUUID(), // Generate UUID for comment
      content: createCommentDto.content,
      userId: userId,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: null, // Add this field to User model later if needed
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Get existing comments and add the new one
    const existingComments = (segment.comments as any[]) || [];
    const updatedComments = [...existingComments, newComment];

    // Update the segment with the new comments array
    await this.prisma.segmentResult.update({
      where: { id: segmentId },
      data: {
        comments: updatedComments,
        updatedAt: new Date(),
      },
    });

    return newComment;
  }

  async updateSegmentComment(
    commentId: string,
    userId: string,
    updateCommentDto: UpdateSegmentCommentDto,
    userRole: string = 'user',
  ) {
    // Find the segment that contains this comment
    // Since we can't easily query JSON arrays in Prisma, we'll get all segments
    // and filter in JavaScript (for now - consider indexing for performance later)
    const allSegments = await this.prisma.segmentResult.findMany({
      where: { comments: { not: Prisma.JsonNull } },
      select: {
        id: true,
        comments: true,
        qaAnalysis: { select: { projectId: true } },
      },
    });

    // Filter segments that contain the comment ID
    const segmentsWithComment = allSegments.filter((seg) => {
      const comments = (seg.comments as any[]) || [];
      return comments.some((c) => c.id === commentId);
    });

    if (segmentsWithComment.length === 0) {
      throw new NotFoundException('Comment not found or access denied');
    }

    const segment = segmentsWithComment[0];

    // Assert project ownership now that we know which project this segment belongs to
    await assertProjectOwnership(
      this.prisma,
      segment.qaAnalysis.projectId,
      userId,
    );

    const comments = (segment.comments as any[]) || [];

    // Find the specific comment and verify ownership
    const commentIndex = comments.findIndex((c) => c.id === commentId);
    if (commentIndex === -1) {
      throw new NotFoundException('Comment not found');
    }

    const comment = comments[commentIndex];
    if (comment.userId !== userId) {
      throw new ForbiddenException('You can only update your own comments');
    }

    // Update the comment
    comments[commentIndex] = {
      ...comment,
      content: updateCommentDto.content,
      updatedAt: new Date().toISOString(),
    };

    // Update the segment with the modified comments array
    await this.prisma.segmentResult.update({
      where: { id: segment.id },
      data: {
        comments: comments,
        updatedAt: new Date(),
      },
    });

    return comments[commentIndex];
  }

  async deleteSegmentComment(
    commentId: string,
    userId: string,
    userRole: string = 'user',
  ) {
    // Find the segment that contains this comment
    // Since we can't easily query JSON arrays in Prisma, we'll get all segments
    // and filter in JavaScript (for now - consider indexing for performance later)
    const allDeleteSegs = await this.prisma.segmentResult.findMany({
      where: { comments: { not: Prisma.JsonNull } },
      select: {
        id: true,
        comments: true,
        qaAnalysis: { select: { projectId: true } },
      },
    });

    // Filter segments that contain the comment ID
    const segmentsWithComment = allDeleteSegs.filter((seg) => {
      const comments = (seg.comments as any[]) || [];
      return comments.some((c) => c.id === commentId);
    });

    if (segmentsWithComment.length === 0) {
      throw new NotFoundException('Comment not found or access denied');
    }

    const segment = segmentsWithComment[0];

    // Assert project ownership now that we know which project this segment belongs to
    await assertProjectOwnership(
      this.prisma,
      segment.qaAnalysis.projectId,
      userId,
    );

    const comments = (segment.comments as any[]) || [];

    // Find the specific comment and verify ownership
    const commentIndex = comments.findIndex((c) => c.id === commentId);
    if (commentIndex === -1) {
      throw new NotFoundException('Comment not found');
    }

    const comment = comments[commentIndex];
    if (comment.userId !== userId) {
      throw new ForbiddenException('You can only delete your own comments');
    }

    // Remove the comment from the array
    const updatedComments = comments.filter((c) => c.id !== commentId);

    // Update the segment with the modified comments array
    await this.prisma.segmentResult.update({
      where: { id: segment.id },
      data: {
        comments: updatedComments,
        updatedAt: new Date(),
      },
    });

    return { message: 'Comment deleted successfully' };
  }

  // Start a new QA analysis manually
  async startQAAnalysis(
    projectId: string,
    userId: string,
    sourceFileId: string,
    termListFileId: string | null,
    analysisName: string | null,
    projectInstructions?: {
      projectContext?: string;
      tone?: string;
      genderHandling?: string;
      styleGuideHighlights?: string;
    },
    audience?: string,
    progressCallback?: (progress: number) => Promise<void>,
  ) {
    await assertProjectOwnership(this.prisma, projectId, userId);

    const projectRow = await this.prisma.project.findFirst({
      where: { id: projectId },
    });

    if (!projectRow) {
      throw new NotFoundException('Project not found');
    }

    const project = decryptProject(
      projectRow,
      projectRow.userId,
    ) as typeof projectRow;

    // Verify source file exists and belongs to project.
    const sourceFile = await this.prisma.file.findFirst({
      where: {
        id: sourceFileId,
        projectId,
        type: { in: [FileType.xliff, FileType.csv] },
      },
    });

    if (!sourceFile) {
      throw new NotFoundException(
        'Source file not found (must be XLIFF or CSV)',
      );
    }

    // Verify term list file exists if provided
    let termListFile: any = null;
    if (termListFileId) {
      termListFile = await this.prisma.file.findFirst({
        where: {
          id: termListFileId,
          projectId,
          type: FileType.termList,
        },
      });

      if (!termListFile) {
        throw new NotFoundException('Term list file not found');
      }
    }

    if (progressCallback) await progressCallback(10);

    // Download source file and parse into ParsedXliffData (the shape consumed

    const sourceContent = await this.supabaseService.downloadFileAsString(
      sourceFile.fileUrl,
    );

    let xliffData: ReturnType<
      typeof this.fileValidationService.parseXLIFFContent
    >;
    if (sourceFile.type === FileType.csv) {
      const csvSourceLang = project.sourceLanguage;
      const csvTargetLang = project.targetLanguage;
      if (!csvSourceLang || !csvTargetLang) {
        throw new BadRequestException(
          'CSV source file requires sourceLanguage and targetLanguage on the project. ' +
            'These should have been set at upload time.',
        );
      }
      xliffData = this.fileValidationService.parseCSVForBilingual(
        sourceContent,
        csvSourceLang,
        csvTargetLang,
      );
    } else {
      xliffData = this.fileValidationService.parseXLIFFContent(sourceContent);
    }

    // Download and parse term list file if provided
    let glossaryPairs: any[] = [];
    if (termListFile && termListFile.fileUrl) {
      // Download as Buffer for Excel files
      const termListBuffer = await this.supabaseService.downloadFileAsBuffer(
        termListFile.fileUrl,
      );

      // Convert XLSX to CSV
      const xlsxValidation =
        this.fileValidationService.validateXLSXContent(termListBuffer);

      if (!xlsxValidation.isValid || !xlsxValidation.csvContent) {
        console.error(
          'Failed to parse term list XLSX file:',
          xlsxValidation.errors,
        );
        throw new Error('Invalid term list XLSX file');
      }

      // Parse CSV content to get term pairs
      glossaryPairs = this.fileValidationService.parseTermListToJSON(
        xlsxValidation.csvContent,
      );
      console.log(`Loaded ${glossaryPairs.length} terms from term list file`);
    }

    if (progressCallback) await progressCallback(20);

    // Get user's effective AI mode (user preference or global setting)
    const effectiveAiMode = await this.authService.getEffectiveAIMode(userId);

    // Process with AI (reserve space for rules-based checks)
    const aiProgressCallback = progressCallback
      ? async (aiProgress: number) => {
          const overallProgress = 20 + (aiProgress * 50) / 100; // Map 0-100% to 20-70%
          await progressCallback(Math.round(overallProgress));
        }
      : undefined;

    const analysisResult = await this.aiService.processQAAnalysis(
      xliffData,
      glossaryPairs,
      project,
      projectInstructions,
      audience,
      aiProgressCallback,
      undefined, // tagParams
      effectiveAiMode, // User's preferred AI mode (overrides global setting)
    );

    if (progressCallback) await progressCallback(70);

    // Create QA Analysis record
    const qaAnalysis = await this.prisma.qAAnalysis.create({
      data: {
        projectId,
        userId,
        sourceFileId,
        termListFileId,
        analysisName:
          analysisName || `QA Analysis ${new Date().toLocaleString()}`,
        aiProvider:
          await this.aiProvidersService.resolveProviderLabel(effectiveAiMode), // Actual AI mode used, expanded to the specific model when generic
        projectInstructions: projectInstructions
          ? JSON.stringify(projectInstructions)
          : null,
        audience,
        sourceLanguage: xliffData.sourceLanguage || null,
        targetLanguage: xliffData.targetLanguage || null,
        status: 'completed',
        totalSegments: analysisResult.totalSegments,
        confirmedSegments: analysisResult.confirmedSegments,
        issuesFound: analysisResult.issuesFound,
        notSureCount: analysisResult.notSureCount,
        // Token usage data
        claudeInputTokens: analysisResult.tokenUsage.claude?.inputTokens || 0,
        claudeOutputTokens: analysisResult.tokenUsage.claude?.outputTokens || 0,
        geminiInputTokens: analysisResult.tokenUsage.gemini?.inputTokens || 0,
        geminiOutputTokens: analysisResult.tokenUsage.gemini?.outputTokens || 0,
        totalCostUSD: analysisResult.tokenUsage.totalCostUSD,
        modelName: analysisResult.tokenUsage.claude?.modelName ?? null,
        cacheReadInputTokens:
          analysisResult.tokenUsage.claude?.cacheReadInputTokens ?? 0,
        cacheCreationInputTokens:
          analysisResult.tokenUsage.claude?.cacheCreationInputTokens ?? 0,
        pricingSource: analysisResult.tokenUsage.pricingSource,
        costIsEstimate: true,
      } as any,
    });

    // Create segment results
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
      data: segmentResultsData.map((s) => encryptSegment(s, userId)),
    });

    if (progressCallback) await progressCallback(95);

    return qaAnalysis;
  }

  // Start a new QA analysis as a background job
  /**
   * Pre-flight cost estimate for one source file.
   *
   * Reuses the runner's own batch-sizing and pricing functions, so the
   * estimate cannot drift from what the analysis will actually do. Segment
   * statistics come from the File row (computed at upload); files uploaded
   * before that column existed fall back to `null` stats and are reported as
   * un-estimatable rather than guessed at.
   */
  async estimateAnalysisCost(
    projectId: string,
    userId: string,
    sourceFileId: string,
    termListFileId?: string | null,
  ) {
    await assertProjectOwnership(this.prisma, projectId, userId);

    const file = await this.prisma.file.findFirst({
      where: { id: sourceFileId, projectId },
      select: {
        id: true,
        fileName: true,
        segmentCount: true,
        aiSegmentCount: true,
        segmentChars: true,
      },
    });
    if (!file) throw new NotFoundException('Source file not found');

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { targetLanguage: true },
    });

    const settings = await this.aiProvidersService.getAppSettings();
    const threshold = Number(settings.costGateThresholdUsd ?? 2.5);

    // No precomputed stats (file predates the feature) -> cannot estimate.
    if (
      file.segmentCount === null ||
      file.aiSegmentCount === null ||
      file.segmentChars === null
    ) {
      return {
        fileId: file.id,
        fileName: file.fileName,
        estimable: false as const,
        thresholdUSD: threshold,
        exceedsThreshold: false,
      };
    }

    const provider =
      await this.aiProvidersService.getSelectedProvider('claude');
    const modelName = provider?.modelName ?? 'claude-sonnet-4-5-20250929';
    const maxTokens =
      (provider?.config as { maxTokens?: number })?.maxTokens || 16000;

    const rate = await this.aiService.getRateForEstimate(modelName, new Date());
    if (!rate) {
      // Unpriced model: refuse to invent a number.
      return {
        fileId: file.id,
        fileName: file.fileName,
        estimable: false as const,
        thresholdUSD: threshold,
        exceedsThreshold: false,
      };
    }

    let glossaryTermCount = 0;
    if (termListFileId) {
      const termFile = await this.prisma.file.findFirst({
        where: { id: termListFileId, projectId },
        select: { segmentCount: true },
      });
      glossaryTermCount = termFile?.segmentCount ?? 1;
    }

    const estimate = estimateAnalysisCost({
      totalSegments: file.segmentCount,
      aiSegments: file.aiSegmentCount,
      segmentChars: file.segmentChars,
      targetLanguage: project?.targetLanguage ?? '',
      glossaryTermCount,
      maxTokens,
      rate,
      config: {
        ...DEFAULT_ESTIMATOR_CONFIG,
        outputTokensPerSegment: Number(
          settings.estOutputTokensPerSegment ??
            DEFAULT_ESTIMATOR_CONFIG.outputTokensPerSegment,
        ),
      },
    });

    return {
      fileId: file.id,
      fileName: file.fileName,
      estimable: true as const,
      ...estimate,
      thresholdUSD: threshold,
      exceedsThreshold: estimate.costUSD > threshold,
    };
  }

  async startQAAnalysisAsJob(
    projectId: string,
    userId: string,
    sourceFileId: string,
    termListFileId: string | null,
    analysisName: string | null,
    projectInstructions?: {
      projectContext?: string;
      tone?: string;
      genderHandling?: string;
      styleGuideHighlights?: string;
    },
    audience?: string,
  ): Promise<{ jobId: string }> {
    await assertProjectOwnership(this.prisma, projectId, userId);

    const projectRowForJob = await this.prisma.project.findFirst({
      where: { id: projectId },
    });

    if (!projectRowForJob) {
      throw new NotFoundException('Project not found');
    }

    // Check credits for Cavya users (5 credits per analysis)
    try {
      const balance = await this.creditsService.getUserCredits(userId);
      if (balance < 5) {
        throw new HttpException(
          'Insufficient credits to run QA analysis. Please purchase more credits in Cavya.',
          HttpStatus.PAYMENT_REQUIRED,
        );
      }
    } catch (e) {
      if (e instanceof HttpException) {
        throw e; // Re-throw insufficient credits error
      }
      if (e instanceof NotFoundException) {
        // Standalone Miloq user (not in Cavya user_meta) - skip credit check
        console.log(
          `User ${userId} not found in Cavya user_meta - standalone user, skipping credit check`,
        );
      } else {
        throw e; // Re-throw unexpected errors
      }
    }

    // Pre-flight spend gate. Enforced here as well as in the UI: the client
    // check is trivially bypassed with a direct API call, and this is a
    // spend control. Files uploaded before segment stats existed report
    // estimable=false and are allowed through rather than blocked on a
    // number we cannot compute.
    const preflight = await this.estimateAnalysisCost(
      projectId,
      userId,
      sourceFileId,
      termListFileId,
    );
    if (preflight.estimable && preflight.exceedsThreshold) {
      throw new BadRequestException({
        code: 'COST_LIMIT_EXCEEDED',
        message:
          `This file is too large to run automatically. The estimated cost is ` +
          `$${preflight.costUSD.toFixed(2)}, above the $${preflight.thresholdUSD.toFixed(2)} limit. ` +
          `Please contact support to run this analysis.`,
        estimatedCostUSD: preflight.costUSD,
        thresholdUSD: preflight.thresholdUSD,
        totalSegments: preflight.totalSegments,
      });
    }

    // Refuse a second concurrent run of the same file. Running an identical
    // analysis twice costs the same again and produces nothing new — on
    // 2026-08-13 one 47.5k-segment file was analysed twice for $208. Keyed on
    // sourceFileId rather than projectId because starting several *different*
    // files in one project concurrently is a supported flow.
    const stalenessHours = Number(process.env.QA_JOB_STALENESS_HOURS ?? 6);
    const existingJob = await this.prisma.job.findFirst({
      where: {
        projectId,
        sourceFileId,
        status: { in: ['pending', 'in-progress'] },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, progress: true, status: true, createdAt: true },
    });

    if (isDuplicateRun(existingJob, new Date(), stalenessHours)) {
      throw new ConflictException({
        message:
          'A QA analysis is already running for this file. Wait for it to finish, or open the in-progress run.',
        jobId: existingJob!.id,
        progress: existingJob!.progress,
      });
    }

    // Create job record
    const job = await this.prisma.job.create({
      data: {
        userId,
        projectId,
        sourceFileId,
        status: 'pending',
        progress: 0,
      },
    });

    // Update project status to inProgress when job is created
    await this.prisma.project.update({
      where: { id: projectId },
      data: { status: 'inProgress' },
    });

    // Start background processing
    void this.processQAAnalysisInBackground(
      job.id,
      projectId,
      userId,
      sourceFileId,
      termListFileId,
      analysisName,
      projectInstructions,
      audience,
    );

    return { jobId: job.id };
  }

  // Process QA analysis in background with job tracking
  private async processQAAnalysisInBackground(
    jobId: string,
    projectId: string,
    userId: string,
    sourceFileId: string,
    termListFileId: string | null,
    analysisName: string | null,
    projectInstructions?: {
      projectContext?: string;
      tone?: string;
      genderHandling?: string;
      styleGuideHighlights?: string;
    },
    audience?: string,
  ): Promise<void> {
    console.log(`Starting QA analysis job ${jobId} for project ${projectId}`);

    try {
      // Update job status to in-progress
      console.log(`Updating job ${jobId} status to in-progress`);
      await this.prisma.job.update({
        where: { id: jobId },
        data: {
          status: 'in-progress',
          progress: 5,
        },
      });

      // Create progress callback that updates the job
      const progressCallback = async (progress: number): Promise<void> => {
        try {
          console.log(`Updating job ${jobId} progress to ${progress}%`);
          await this.prisma.job.update({
            where: { id: jobId },
            data: { progress: Math.round(progress) },
          });
        } catch (error) {
          console.error(`Failed to update job ${jobId} progress:`, error);
        }
      };

      // Call the original startQAAnalysis method with progress tracking
      console.log(`Starting QA analysis for job ${jobId}`);
      let qaAnalysis;

      try {
        qaAnalysis = await this.startQAAnalysis(
          projectId,
          userId,
          sourceFileId,
          termListFileId,
          analysisName,
          projectInstructions,
          audience,
          progressCallback,
        );
        console.log(`QA analysis completed successfully for job ${jobId}`);

        // Deduct 5 credits from Cavya user account after successful analysis
        try {
          const analysisId = String((qaAnalysis as { id: string }).id);
          await this.creditsService.deductCreditsForAnalysis(
            userId,
            analysisId,
            5,
          );
          console.log(
            `Credits deducted successfully for user ${userId}, analysis ${analysisId}`,
          );
        } catch (creditsError) {
          if (creditsError instanceof NotFoundException) {
            // Standalone Miloq user - not in Cavya user_meta, skip
            console.log(
              `User ${userId} is a standalone user - skipping credit deduction`,
            );
          } else if (
            creditsError instanceof HttpException &&
            creditsError.getStatus() === 402
          ) {
            console.warn(
              `Insufficient credits for user ${userId} during deduction (race condition)`,
            );
          } else {
            console.error(
              `Failed to deduct credits for user ${userId}:`,
              creditsError,
            );
          }
        }

        // Check if automatic rules checks are enabled
        const appSettings = await this.aiProvidersService.getAppSettings();
        if (appSettings.autoRunRulesChecks) {
          // Run QA checks after analysis completes (if enabled in settings)
          console.log(
            `Starting QA checks for analysis ${qaAnalysis.id} (auto-run enabled)`,
          );
          try {
            // Create progress callback for rules checks (70-95%)
            const rulesProgressCallback = async (rulesProgress: number) => {
              try {
                const overallProgress = 70 + (rulesProgress * 25) / 100; // Map 0-100% to 70-95%
                console.log(
                  `Rules checks progress: ${rulesProgress}%, overall: ${overallProgress}%`,
                );
                await this.prisma.job.update({
                  where: { id: jobId },
                  data: { progress: Math.round(overallProgress) },
                });
              } catch (error) {
                console.error(`Failed to update rules checks progress:`, error);
              }
            };

            await this.qaChecksService.runQAChecks(
              qaAnalysis.id,
              userId,
              rulesProgressCallback,
            );
            console.log(`QA checks completed for analysis ${qaAnalysis.id}`);
          } catch (checksError) {
            console.error(
              `QA checks failed for analysis ${qaAnalysis.id}:`,
              checksError,
            );
            // Don't throw - checks failure shouldn't fail the main analysis
          }
        } else {
          console.log(
            `Skipping automatic QA checks for analysis ${qaAnalysis.id} (auto-run disabled in settings)`,
          );
        }
      } catch (analysisError) {
        console.error(`QA analysis failed for job ${jobId}:`, analysisError);
        throw analysisError; // Re-throw to be caught by outer catch block
      }

      console.log(
        `QA analysis completed for job ${jobId}, updating status to completed`,
      );

      // Mark job as completed - use a separate try-catch to ensure this always happens
      try {
        const updatedJob = await this.prisma.job.update({
          where: { id: jobId },
          data: {
            status: 'completed',
            progress: 100,
            completedAt: new Date(),
          },
        });
        console.log(
          `Successfully marked job ${jobId} as completed. Status: ${updatedJob.status}, Progress: ${updatedJob.progress}`,
        );
      } catch (updateError) {
        console.error(`Failed to mark job ${jobId} as completed:`, updateError);
        // Even if the status update fails, log it but don't throw since the analysis itself succeeded
      }

      // Update project status to completed when QA analysis finishes successfully
      try {
        await this.prisma.project.update({
          where: { id: projectId },
          data: { status: 'completed' },
        });
        console.log(
          `Successfully updated project ${projectId} status to completed`,
        );
      } catch (projectUpdateError) {
        console.error(
          `Failed to update project ${projectId} status to completed:`,
          projectUpdateError,
        );
        // Log error but don't throw since the analysis itself succeeded
      }

      console.log(`QA analysis job ${jobId} completed successfully`);
    } catch (error) {
      console.error(`QA analysis job ${jobId} failed:`, error);

      try {
        // Mark job as failed
        await this.prisma.job.update({
          where: { id: jobId },
          data: {
            status: 'failed',
            completedAt: new Date(),
          },
        });
        console.log(`Marked job ${jobId} as failed`);
      } catch (updateError) {
        console.error(
          `Failed to update job ${jobId} status to failed:`,
          updateError,
        );
      }

      // Reset project status to draft when QA analysis fails
      try {
        await this.prisma.project.update({
          where: { id: projectId },
          data: { status: 'draft' },
        });
        console.log(
          `Reset project ${projectId} status to draft due to analysis failure`,
        );
      } catch (projectUpdateError) {
        console.error(
          `Failed to reset project ${projectId} status to draft:`,
          projectUpdateError,
        );
      }
    }
  }

  // Get aggregated tokens and cost for all QA analyses in a project
  async getProjectQAAnalysesAggregatedStats(
    projectId: string,
    userId: string,
    userRole: string = 'user',
  ) {
    await assertProjectOwnership(this.prisma, projectId, userId);

    // Get aggregated stats for all QA analyses in the project
    const aggregatedStats = await this.prisma.qAAnalysis.aggregate({
      where: { projectId },
      _sum: {
        claudeInputTokens: true,
        claudeOutputTokens: true,
        geminiInputTokens: true,
        geminiOutputTokens: true,
        totalCostUSD: true,
      },
      _count: {
        id: true,
      },
    });

    // Calculate totals with null-safe handling
    const totalClaudeTokens =
      (aggregatedStats._sum.claudeInputTokens || 0) +
      (aggregatedStats._sum.claudeOutputTokens || 0);
    const totalGeminiTokens =
      (aggregatedStats._sum.geminiInputTokens || 0) +
      (aggregatedStats._sum.geminiOutputTokens || 0);
    const totalTokens = totalClaudeTokens + totalGeminiTokens;

    return {
      totalAnalyses: aggregatedStats._count.id,
      tokenUsage: {
        claude: {
          inputTokens: aggregatedStats._sum.claudeInputTokens || 0,
          outputTokens: aggregatedStats._sum.claudeOutputTokens || 0,
          totalTokens: totalClaudeTokens,
        },
        gemini: {
          inputTokens: aggregatedStats._sum.geminiInputTokens || 0,
          outputTokens: aggregatedStats._sum.geminiOutputTokens || 0,
          totalTokens: totalGeminiTokens,
        },
        combined: {
          totalTokens,
        },
      },
      totalCostUSD: aggregatedStats._sum.totalCostUSD || 0,
    };
  }

  // Export consolidated report combining AI issues and QA checks
  async exportConsolidatedReport(
    qaAnalysisId: string,
    userId: string,
  ): Promise<Buffer> {
    // Verify QA analysis exists and caller owns the parent project
    const qaAnalysisCheck = await this.prisma.qAAnalysis.findFirst({
      where: { id: qaAnalysisId },
      select: { projectId: true },
    });

    if (!qaAnalysisCheck) {
      throw new NotFoundException('QA analysis not found');
    }

    await assertProjectOwnership(
      this.prisma,
      qaAnalysisCheck.projectId,
      userId,
    );

    const qaAnalysis = await this.prisma.qAAnalysis.findFirst({
      where: { id: qaAnalysisId },
      include: {
        project: true,
      },
    });

    if (!qaAnalysis) {
      throw new NotFoundException('QA analysis not found');
    }

    // Get segments with issues (AI-generated) or manually unconfirmed
    const rawSegmentsWithComments = await this.prisma.segmentResult.findMany({
      where: {
        qaAnalysisId,
        OR: [
          { result: 'NOT_SURE' },
          { result: 'YES', isConfirmed: false },
          { result: 'NO', isConfirmed: false },
        ],
      },
      orderBy: { segmentOrder: 'asc' },
    });
    const segmentsWithComments = rawSegmentsWithComments.map((s) =>
      decryptSegment(s, userId),
    );

    // Get QA checks (unconfirmed issues)
    const allQaChecks = await this.qaChecksService.getChecks(
      qaAnalysisId,
      userId,
    );
    const qaChecks = allQaChecks.filter((check) => !check.isConfirmed);

    // Create Excel workbook
    const workbook = XLSX.utils.book_new();

    // Sheet 1: AI Issues
    const aiIssuesData = segmentsWithComments.map((segment) => {
      let qaIssues = '';
      let suggestions = '';

      const claudeResult = segment.claudeResult as any;
      const geminiResult = segment.geminiResult as any;

      const hasBothResults = claudeResult && geminiResult;
      const isClaudeProvider = qaAnalysis.aiProvider?.startsWith('claude');
      const isGeminiProvider = qaAnalysis.aiProvider?.startsWith('gemini');

      if (hasBothResults) {
        const claudeIssues =
          claudeResult?.details || claudeResult?.reasons || '';
        const geminiIssues =
          geminiResult?.details || geminiResult?.reasons || '';

        const issuesParts: string[] = [];
        if (claudeIssues && claudeResult?.result === 'NO') {
          issuesParts.push(claudeIssues);
        }
        if (geminiIssues && geminiResult?.result === 'NO') {
          issuesParts.push(geminiIssues);
        }

        qaIssues =
          issuesParts.length > 0
            ? issuesParts.join(' | ')
            : segment.reasons || 'Review needed';
      } else if (isClaudeProvider && claudeResult) {
        qaIssues =
          claudeResult?.details ||
          claudeResult?.reasons ||
          segment.reasons ||
          'Issues found';
      } else if (isGeminiProvider && geminiResult) {
        qaIssues =
          geminiResult?.details ||
          geminiResult?.reasons ||
          segment.reasons ||
          'Issues found';
      } else {
        qaIssues = segment.reasons || 'Issues found';
      }

      if (isClaudeProvider && claudeResult?.suggestedFix) {
        suggestions = claudeResult.suggestedFix;
      } else if (isGeminiProvider && geminiResult?.suggestedFix) {
        suggestions = geminiResult.suggestedFix;
      } else if (hasBothResults) {
        const claudeSuggestion = claudeResult?.suggestedFix || '';
        const geminiSuggestion = geminiResult?.suggestedFix || '';
        if (claudeSuggestion && geminiSuggestion) {
          suggestions = `${claudeSuggestion} | ${geminiSuggestion}`;
        } else {
          suggestions = claudeSuggestion || geminiSuggestion || '';
        }
      } else {
        suggestions = segment.suggestedFix || '';
      }

      let segmentComments = '';
      if (
        segment.comments &&
        Array.isArray(segment.comments) &&
        segment.comments.length > 0
      ) {
        segmentComments = (segment.comments as any[])
          .map((comment: any, idx: number) => `[${idx + 1}] ${comment.content}`)
          .join(' | ');
      } else {
        segmentComments = 'No comments';
      }

      return {
        'Segment Number': segment.segmentOrder,
        Source: segment.sourceText,
        Translation: segment.targetText,
        'AI Issues': qaIssues,
        'Suggested Fix': suggestions || 'No suggestions',
        Comments: segmentComments,
      };
    });

    // Create AI Issues worksheet
    const aiIssuesWorksheet = XLSX.utils.json_to_sheet(aiIssuesData);
    aiIssuesWorksheet['!cols'] = [
      { wch: 12 }, // Segment Number
      { wch: 35 }, // Source
      { wch: 35 }, // Translation
      { wch: 60 }, // AI Issues
      { wch: 40 }, // Suggested Fix
      { wch: 50 }, // Comments
    ];

    // Sheet 2: QA Checks
    const qaChecksData = qaChecks.map((check, index) => {
      const categoryLabels: Record<string, string> = {
        TAGS: 'Tags',
        DATES_NUMBERS: 'Dates & Numbers',
        PUNCTUATION: 'Punctuation',
        SPELLING: 'Spelling',
        CONSISTENCY: 'Consistency',
        FORMATTING: 'Formatting',
        TERMINOLOGY: 'Terminology',
        TRANSLATION_MEMORY: 'Translation Memory',
        OTHER: 'Other',
      };

      let checkComments = '';
      if (
        check.comments &&
        Array.isArray(check.comments) &&
        check.comments.length > 0
      ) {
        checkComments = (check.comments as any[])
          .map((comment: any, idx: number) => `[${idx + 1}] ${comment.content}`)
          .join(' | ');
      } else {
        checkComments = 'No comments';
      }

      return {
        'Segment Number': check.segmentOrder,
        Source: check.sourceText,
        Translation: check.targetText,
        Category: categoryLabels[check.checkCategory] || check.checkCategory,
        Description: check.description,
        'Segment Comments': checkComments,
      };
    });

    // Create QA Checks worksheet
    const qaChecksWorksheet = XLSX.utils.json_to_sheet(qaChecksData);
    qaChecksWorksheet['!cols'] = [
      { wch: 12 }, // Segment Number
      { wch: 35 }, // Source
      { wch: 35 }, // Translation
      { wch: 18 }, // Category
      { wch: 50 }, // Description
      { wch: 30 }, // Segment Comments
    ];

    // Add worksheets to workbook
    XLSX.utils.book_append_sheet(workbook, aiIssuesWorksheet, 'AI Issues');
    XLSX.utils.book_append_sheet(workbook, qaChecksWorksheet, 'QA Checks');

    // Generate Excel buffer
    const excelBuffer = XLSX.write(workbook, {
      type: 'buffer',
      bookType: 'xlsx',
      compression: true,
    });

    return Buffer.from(excelBuffer);
  }

  /**
   * Export comprehensive consolidated report for entire project
   * Includes: All AI QA issues + Rules-based checks + Cross-file consistency checks
   */
  async exportConsolidatedProjectReport(
    projectId: string,
    userId: string,
    userRole: string,
  ): Promise<Buffer> {
    // Verify project exists and caller owns it
    await assertProjectOwnership(this.prisma, projectId, userId);

    const projectRowCpr = await this.prisma.project.findFirst({
      where: { id: projectId },
    });

    if (!projectRowCpr) {
      throw new NotFoundException('Project not found');
    }

    const project = decryptProject(
      projectRowCpr,
      projectRowCpr.userId,
    ) as typeof projectRowCpr;

    // Get all QA analyses for this project
    const qaAnalyses = await this.prisma.qAAnalysis.findMany({
      where: { projectId },
      include: {
        sourceFile: {
          select: { id: true, fileName: true, type: true },
        },
        termListFile: {
          select: { id: true, fileName: true, type: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    // Get all cross-file consistency analyses for this project
    const consistencyAnalyses =
      await this.prisma.crossFileConsistencyAnalysis.findMany({
        where: { projectId },
        orderBy: { createdAt: 'asc' },
      });

    // Collect all issues from all analyses
    const allIssues: Array<{
      affectedFileAndSegment: string;
      type: string;
      sourceText: string;
      targetText: string;
      issueDescription: string;
    }> = [];

    // Track unique files and glossaries
    const filesSet = new Set<string>();
    const glossariesSet = new Set<string>();

    // Process each QA analysis
    for (const qaAnalysis of qaAnalyses) {
      // Add file to set
      if (qaAnalysis.sourceFile) {
        filesSet.add(qaAnalysis.sourceFile.fileName);
      }

      // Add glossary to set
      if (qaAnalysis.termListFile) {
        glossariesSet.add(qaAnalysis.termListFile.fileName);
      }

      // Get unconfirmed AI QA issues or manually unconfirmed segments
      const rawAiIssues = await this.prisma.segmentResult.findMany({
        where: {
          qaAnalysisId: qaAnalysis.id,
          OR: [
            { result: 'NOT_SURE' },
            { result: 'YES', isConfirmed: false },
            { result: 'NO', isConfirmed: false },
          ],
        },
        orderBy: { segmentOrder: 'asc' },
      });
      const aiIssues = rawAiIssues.map((s) => decryptSegment(s, userId));

      // Add AI issues to the list
      for (const issue of aiIssues) {
        let issueDescription = '';

        const claudeResult = issue.claudeResult as any;
        const geminiResult = issue.geminiResult as any;

        // Determine which AI provider was used
        const hasBothResults = claudeResult && geminiResult;
        const isClaudeProvider = qaAnalysis.aiProvider?.startsWith('claude');
        const isGeminiProvider = qaAnalysis.aiProvider?.startsWith('gemini');

        if (hasBothResults) {
          const claudeIssues =
            claudeResult?.details || claudeResult?.reasons || '';
          const geminiIssues =
            geminiResult?.details || geminiResult?.reasons || '';

          const issuesParts: string[] = [];
          if (claudeIssues && claudeResult?.result === 'NO') {
            issuesParts.push(claudeIssues);
          }
          if (geminiIssues && geminiResult?.result === 'NO') {
            issuesParts.push(geminiIssues);
          }

          issueDescription =
            issuesParts.length > 0
              ? issuesParts.join(' | ')
              : issue.reasons || 'Review needed';
        } else if (isClaudeProvider && claudeResult) {
          issueDescription =
            claudeResult?.details ||
            claudeResult?.reasons ||
            issue.reasons ||
            'Issues found';
        } else if (isGeminiProvider && geminiResult) {
          issueDescription =
            geminiResult?.details ||
            geminiResult?.reasons ||
            issue.reasons ||
            'Issues found';
        } else {
          issueDescription = issue.reasons || 'Issues found';
        }

        allIssues.push({
          affectedFileAndSegment: `${qaAnalysis.sourceFile?.fileName || 'Unknown'} - Segment ${issue.segmentOrder}`,
          type: 'AI QA Issue',
          sourceText: issue.sourceText,
          targetText: issue.targetText,
          issueDescription,
        });
      }

      // Get unconfirmed rules-based checks
      const qaChecks = await this.prisma.qACheck.findMany({
        where: {
          qaAnalysisId: qaAnalysis.id,
          isConfirmed: false,
        },
        orderBy: { segmentOrder: 'asc' },
      });

      // Add QA checks to the list
      for (const check of qaChecks) {
        const categoryLabels: Record<string, string> = {
          TAGS: 'Tags Check',
          DATES_NUMBERS: 'Dates & Numbers Check',
          PUNCTUATION: 'Punctuation Check',
          SPELLING: 'Spelling Check',
          CONSISTENCY: 'Consistency Check',
          FORMATTING: 'Formatting Check',
          TERMINOLOGY: 'Terminology Check',
          TRANSLATION_MEMORY: 'Translation Memory Check',
          OTHER: 'Other Check',
        };

        allIssues.push({
          affectedFileAndSegment: `${qaAnalysis.sourceFile?.fileName || 'Unknown'} - Segment ${check.segmentOrder}`,
          type: categoryLabels[check.checkCategory] || check.checkCategory,
          sourceText: check.sourceText,
          targetText: check.targetText,
          issueDescription: check.description,
        });
      }
    }

    // Process cross-file consistency analyses
    for (const consistencyAnalysis of consistencyAnalyses) {
      // Get files from selectedFileIds
      if (
        consistencyAnalysis.selectedFileIds &&
        Array.isArray(consistencyAnalysis.selectedFileIds)
      ) {
        const selectedFiles = await this.prisma.file.findMany({
          where: {
            id: { in: consistencyAnalysis.selectedFileIds as string[] },
          },
          select: { fileName: true },
        });
        selectedFiles.forEach((file) => filesSet.add(file.fileName));
      }

      // Get term list file
      if (consistencyAnalysis.termListFileId) {
        const termListFile = await this.prisma.file.findUnique({
          where: { id: consistencyAnalysis.termListFileId },
          select: { fileName: true },
        });
        if (termListFile) {
          glossariesSet.add(termListFile.fileName);
        }
      }

      // Get unconfirmed consistency checks. description/sourceText/targetText
      // are encrypted at rest, so they have to be decrypted here or the
      // spreadsheet ends up full of ciphertext.
      const consistencyCheckRows =
        await this.prisma.crossFileConsistencyCheck.findMany({
          where: {
            consistencyAnalysisId: consistencyAnalysis.id,
            isConfirmed: false,
          },
          orderBy: { createdAt: 'asc' },
        });
      const consistencyChecks = consistencyCheckRows.map((c) =>
        decryptConsistencyCheck(c, userId),
      );

      // Add consistency checks to the list
      for (const check of consistencyChecks) {
        const checkTypeLabels: Record<string, string> = {
          cross_file_target_inconsistency: 'Cross-File Target Inconsistency',
          terms_list_violation: 'Terms List Violation',
          cross_file_source_inconsistency: 'Cross-File Source Inconsistency',
        };

        // Handle affected files (can be multiple)
        const affectedFiles = Array.isArray(check.affectedFiles)
          ? check.affectedFiles
          : [];

        if (affectedFiles.length === 0) {
          // No specific files, add single row
          allIssues.push({
            affectedFileAndSegment: 'Multiple files',
            type: checkTypeLabels[check.checkType] || 'Consistency Check',
            sourceText: check.sourceText,
            targetText: check.targetText || '',
            issueDescription: check.description,
          });
        } else {
          // Create one row per affected file
          for (const file of affectedFiles as any[]) {
            allIssues.push({
              affectedFileAndSegment: `${file.fileName || 'Unknown'} - Segment ${file.segmentOrder || ''}`,
              type: checkTypeLabels[check.checkType] || 'Consistency Check',
              sourceText: check.sourceText,
              targetText: check.targetText || '',
              issueDescription: check.description,
            });
          }
        }
      }
    }

    // Process file-based check runs
    const fileBasedCheckRuns = await this.prisma.file_based_check_runs.findMany(
      {
        where: { project_id: projectId },
        orderBy: { created_at: 'asc' },
      },
    );

    for (const checkRun of fileBasedCheckRuns) {
      // Get files from selectedFileIds
      if (
        checkRun.selected_file_ids &&
        Array.isArray(checkRun.selected_file_ids)
      ) {
        const selectedFiles = await this.prisma.file.findMany({
          where: {
            id: { in: checkRun.selected_file_ids },
          },
          select: { fileName: true },
        });
        selectedFiles.forEach((file) => filesSet.add(file.fileName));
      }

      // Get term list file
      if (checkRun.term_list_file_id) {
        const termListFile = await this.prisma.file.findUnique({
          where: { id: checkRun.term_list_file_id },
          select: { fileName: true },
        });
        if (termListFile) {
          glossariesSet.add(termListFile.fileName);
        }
      }

      // Get unconfirmed file-based QA checks
      const fileBasedChecks = await this.prisma.file_based_qa_checks.findMany({
        where: {
          check_run_id: checkRun.id,
          is_confirmed: false,
        },
        include: {
          files: {
            select: { fileName: true },
          },
        },
        orderBy: { segment_order: 'asc' },
      });

      // Add file-based checks to the list
      const fileBasedCategoryLabels: Record<string, string> = {
        TAGS: 'Tags Check',
        DATES_NUMBERS: 'Dates & Numbers Check',
        PUNCTUATION: 'Punctuation Check',
        SPELLING: 'Spelling Check',
        CONSISTENCY: 'Consistency Check',
        FORMATTING: 'Formatting Check',
        TERMINOLOGY: 'Terminology Check',
        TRANSLATION_MEMORY: 'Translation Memory Check',
        OTHER: 'Other Check',
      };

      for (const encryptedCheck of fileBasedChecks) {
        // Encrypted at rest, same as the consistency checks above.
        const check = decryptFileBasedCheck(encryptedCheck, userId);
        allIssues.push({
          affectedFileAndSegment: `${check.files?.fileName || 'Unknown'} - Segment ${check.segment_order}`,
          type:
            fileBasedCategoryLabels[check.check_category] ||
            check.check_category,
          sourceText: check.source_text,
          targetText: check.target_text,
          issueDescription: check.description,
        });
      }
    }

    // Generate Excel file
    const workbook = XLSX.utils.book_new();

    // Prepare header rows
    const headerData: any[][] = [];

    // Row 1: Title
    const languagePair = `${project.sourceLanguage}`;
    headerData.push([
      `QA report for ${project.title} (${languagePair})`,
      '',
      '',
      '',
      '',
    ]);

    // Row 2: Generated date
    const generatedDate = new Date().toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    headerData.push([`Generated on ${generatedDate}`, '', '', '', '']);

    // Row 3: Generated by
    headerData.push(['Generated by Cavya.ai', '', '', '', '']);

    // Row 4: Empty
    headerData.push(['', '', '', '', '']);

    // Row 5: Files
    const filesList = Array.from(filesSet).join(', ') || 'No files';
    headerData.push(['Files:', filesList, '', '', '']);

    // Row 6: Glossaries
    const glossariesList =
      Array.from(glossariesSet).join(', ') || 'No glossaries';
    headerData.push(['Glossaries:', glossariesList, '', '', '']);

    // Row 7: Empty
    headerData.push(['', '', '', '', '']);

    // Row 8: Column headers
    headerData.push([
      'Affected files and segments',
      'Type',
      'Source Text',
      'Target Text',
      'Issue Description',
    ]);

    // Add data rows
    const dataRows = allIssues.map((issue) => [
      issue.affectedFileAndSegment,
      issue.type,
      issue.sourceText,
      issue.targetText,
      issue.issueDescription,
    ]);

    // Combine header and data
    const allRows = [...headerData, ...dataRows];

    // Create worksheet from array of arrays
    const worksheet = XLSX.utils.aoa_to_sheet(allRows);

    // Set column widths
    worksheet['!cols'] = [
      { wch: 40 }, // Affected files and segments
      { wch: 25 }, // Type
      { wch: 35 }, // Source Text
      { wch: 35 }, // Target Text
      { wch: 60 }, // Issue Description
    ];

    // Merge cells for header rows
    if (!worksheet['!merges']) worksheet['!merges'] = [];
    worksheet['!merges'].push(
      { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }, // Row 1: Title
      { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } }, // Row 2: Date
      { s: { r: 2, c: 0 }, e: { r: 2, c: 4 } }, // Row 3: Generated by
      { s: { r: 4, c: 1 }, e: { r: 4, c: 4 } }, // Row 5: Files list
      { s: { r: 5, c: 1 }, e: { r: 5, c: 4 } }, // Row 6: Glossaries list
    );

    // Add worksheet to workbook
    XLSX.utils.book_append_sheet(workbook, worksheet, 'QA Report');

    // Generate Excel buffer
    const excelBuffer = XLSX.write(workbook, {
      type: 'buffer',
      bookType: 'xlsx',
      compression: true,
    });

    return Buffer.from(excelBuffer);
  }

  // Delete a QA analysis and all its segment results
  async deleteQAAnalysis(qaAnalysisId: string, userId: string) {
    // Verify the QA analysis belongs to the user
    const qaAnalysis = await this.prisma.qAAnalysis.findFirst({
      where: { id: qaAnalysisId, userId },
    });

    if (!qaAnalysis) {
      throw new NotFoundException('QA analysis not found or access denied');
    }

    // Delete the QA analysis (segment results will be cascade deleted)
    await this.prisma.qAAnalysis.delete({
      where: { id: qaAnalysisId },
    });

    return { message: 'QA analysis deleted successfully' };
  }

  /**
   * Export a selective consolidated report for a project
   * Only includes the specified analyses
   */
  async exportSelectiveConsolidatedReport(
    projectId: string,
    userId: string,
    userRole: string,
    qaAnalysisIds: string[],
    fileBasedCheckRunIds: string[],
    consistencyAnalysisIds: string[],
  ): Promise<Buffer> {
    // Verify project exists and caller owns it
    await assertProjectOwnership(this.prisma, projectId, userId);

    const projectRowScr = await this.prisma.project.findFirst({
      where: { id: projectId },
    });

    if (!projectRowScr) {
      throw new NotFoundException('Project not found');
    }

    const project = decryptProject(
      projectRowScr,
      projectRowScr.userId,
    ) as typeof projectRowScr;

    // Data structures for Sheet 1: Issues per file
    // Map: fileName -> { aiQaIssues: [], ruleBasedIssues: [] }
    const issuesPerFile = new Map<
      string,
      {
        aiQaIssues: Array<{
          segmentOrder: number;
          sourceText: string;
          targetText: string;
          qaIssues: string;
          suggestedFix: string;
          comments: string;
        }>;
        ruleBasedIssues: Array<{
          segmentOrder: number;
          sourceText: string;
          targetText: string;
          category: string;
          description: string;
          comments: string;
        }>;
      }
    >();

    // Data structures for Sheet 2: Cross file consistency issues
    const crossFileIssues: Array<{
      affectedFilesAndSegments: string;
      type: string;
      sourceText: string;
      targetText: string;
      issueDescription: string;
      comments: string;
    }> = [];

    // Track unique files and glossaries for Sheet 1
    const filesSet = new Set<string>();
    const glossariesSet = new Set<string>();

    // Track unique files and glossaries for Sheet 2 (consistency checks only)
    const consistencyFilesSet = new Set<string>();
    const consistencyGlossariesSet = new Set<string>();

    // Helper to get or create file entry
    const getFileEntry = (fileName: string) => {
      if (!issuesPerFile.has(fileName)) {
        issuesPerFile.set(fileName, { aiQaIssues: [], ruleBasedIssues: [] });
      }
      return issuesPerFile.get(fileName)!;
    };

    // Category labels for rule-based checks
    const categoryLabels: Record<string, string> = {
      TAGS: 'Tags Check',
      DATES_NUMBERS: 'Dates & Numbers Check',
      PUNCTUATION: 'Punctuation Check',
      SPELLING: 'Spelling Check',
      CONSISTENCY: 'Consistency Check',
      FORMATTING: 'Formatting Check',
      TERMINOLOGY: 'Terminology Check',
      TRANSLATION_MEMORY: 'Translation Memory Check',
      OTHER: 'Other Check',
    };

    // Process selected QA analyses
    if (qaAnalysisIds.length > 0) {
      const qaAnalyses = await this.prisma.qAAnalysis.findMany({
        where: {
          projectId,
          id: { in: qaAnalysisIds },
        },
        include: {
          sourceFile: {
            select: { id: true, fileName: true, type: true },
          },
          termListFile: {
            select: { id: true, fileName: true, type: true },
          },
        },
        orderBy: { createdAt: 'asc' },
      });

      for (const qaAnalysis of qaAnalyses) {
        const fileName = qaAnalysis.sourceFile?.fileName || 'Unknown';

        // Add file to set
        if (qaAnalysis.sourceFile) {
          filesSet.add(qaAnalysis.sourceFile.fileName);
        }

        // Add glossary to set
        if (qaAnalysis.termListFile) {
          glossariesSet.add(qaAnalysis.termListFile.fileName);
        }

        // Get unconfirmed AI QA issues with comments or manually unconfirmed segments
        const rawSelectiveAiIssues = await this.prisma.segmentResult.findMany({
          where: {
            qaAnalysisId: qaAnalysis.id,
            OR: [
              { result: 'NOT_SURE' },
              { result: 'YES', isConfirmed: false },
              { result: 'NO', isConfirmed: false },
            ],
          },
          orderBy: { segmentOrder: 'asc' },
        });
        const aiIssues = rawSelectiveAiIssues.map((s) =>
          decryptSegment(s, userId),
        );

        // Add AI issues to file entry
        for (const issue of aiIssues) {
          let qaIssuesText = '';
          let suggestedFix = '';

          const claudeResult = issue.claudeResult as any;
          const geminiResult = issue.geminiResult as any;

          // Determine which AI provider was used
          const hasBothResults = claudeResult && geminiResult;
          const isClaudeProvider = qaAnalysis.aiProvider?.startsWith('claude');
          const isGeminiProvider = qaAnalysis.aiProvider?.startsWith('gemini');

          if (hasBothResults) {
            const claudeIssues =
              claudeResult?.details || claudeResult?.reasons || '';
            const geminiIssues =
              geminiResult?.details || geminiResult?.reasons || '';

            const issuesParts: string[] = [];
            if (claudeIssues && claudeResult?.result === 'NO') {
              issuesParts.push(claudeIssues);
            }
            if (geminiIssues && geminiResult?.result === 'NO') {
              issuesParts.push(geminiIssues);
            }

            qaIssuesText =
              issuesParts.length > 0
                ? issuesParts.join(' | ')
                : issue.reasons || 'Review needed';

            // Get suggested fix from either result
            suggestedFix =
              claudeResult?.suggestedFix ||
              geminiResult?.suggestedFix ||
              issue.suggestedFix ||
              '';
          } else if (isClaudeProvider && claudeResult) {
            qaIssuesText =
              claudeResult?.details ||
              claudeResult?.reasons ||
              issue.reasons ||
              'Issues found';
            suggestedFix =
              claudeResult?.suggestedFix || issue.suggestedFix || '';
          } else if (isGeminiProvider && geminiResult) {
            qaIssuesText =
              geminiResult?.details ||
              geminiResult?.reasons ||
              issue.reasons ||
              'Issues found';
            suggestedFix =
              geminiResult?.suggestedFix || issue.suggestedFix || '';
          } else {
            qaIssuesText = issue.reasons || 'Issues found';
            suggestedFix = issue.suggestedFix || '';
          }

          // Extract comments from JSON field
          let commentsText = '';
          if (issue.comments) {
            const commentsArray = Array.isArray(issue.comments)
              ? issue.comments
              : [];
            commentsText = commentsArray
              .map((c: any) => c.text || c.content || '')
              .filter(Boolean)
              .join(' | ');
          }

          const fileEntry = getFileEntry(fileName);
          fileEntry.aiQaIssues.push({
            segmentOrder: issue.segmentOrder,
            sourceText: issue.sourceText,
            targetText: issue.targetText,
            qaIssues: qaIssuesText,
            suggestedFix,
            comments: commentsText,
          });
        }

        // Get unconfirmed rules-based checks with comments
        const qaChecks = await this.prisma.qACheck.findMany({
          where: {
            qaAnalysisId: qaAnalysis.id,
            isConfirmed: false,
          },
          include: {
            comments: {
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { segmentOrder: 'asc' },
        });

        // Add QA checks to file entry
        for (const check of qaChecks) {
          const commentsText = check.comments
            .map((c) => c.content)
            .filter(Boolean)
            .join(' | ');

          const fileEntry = getFileEntry(fileName);
          fileEntry.ruleBasedIssues.push({
            segmentOrder: check.segmentOrder,
            sourceText: check.sourceText,
            targetText: check.targetText,
            category:
              categoryLabels[check.checkCategory] || check.checkCategory,
            description: check.description,
            comments: commentsText,
          });
        }
      }
    }

    // Process selected file-based check runs (goes into Sheet 1)
    if (fileBasedCheckRunIds.length > 0) {
      const fileBasedCheckRuns =
        await this.prisma.file_based_check_runs.findMany({
          where: {
            project_id: projectId,
            id: { in: fileBasedCheckRunIds },
          },
          orderBy: { created_at: 'asc' },
        });

      for (const checkRun of fileBasedCheckRuns) {
        // Get files from selectedFileIds
        if (
          checkRun.selected_file_ids &&
          Array.isArray(checkRun.selected_file_ids)
        ) {
          const selectedFiles = await this.prisma.file.findMany({
            where: {
              id: { in: checkRun.selected_file_ids },
            },
            select: { fileName: true },
          });
          selectedFiles.forEach((file) => filesSet.add(file.fileName));
        }

        // Get term list file
        if (checkRun.term_list_file_id) {
          const termListFile = await this.prisma.file.findUnique({
            where: { id: checkRun.term_list_file_id },
            select: { fileName: true },
          });
          if (termListFile) {
            glossariesSet.add(termListFile.fileName);
          }
        }

        // Get unconfirmed file-based QA checks with comments
        const fileBasedChecks = await this.prisma.file_based_qa_checks.findMany(
          {
            where: {
              check_run_id: checkRun.id,
              is_confirmed: false,
            },
            include: {
              files: {
                select: { fileName: true },
              },
              file_based_check_comments: {
                orderBy: { created_at: 'asc' },
              },
            },
            orderBy: { segment_order: 'asc' },
          },
        );

        // Add file-based checks to file entries
        for (const encryptedCheck of fileBasedChecks) {
          // Encrypted at rest, same as the consistency checks below.
          const check = decryptFileBasedCheck(encryptedCheck, userId);
          const fileName = check.files?.fileName || 'Unknown';
          const commentsText = check.file_based_check_comments
            .map((c) => c.content)
            .filter(Boolean)
            .join(' | ');

          const fileEntry = getFileEntry(fileName);
          fileEntry.ruleBasedIssues.push({
            segmentOrder: check.segment_order,
            sourceText: check.source_text,
            targetText: check.target_text,
            category:
              categoryLabels[check.check_category] || check.check_category,
            description: check.description,
            comments: commentsText,
          });
        }
      }
    }

    // Process selected consistency analyses (goes into Sheet 2)
    if (consistencyAnalysisIds.length > 0) {
      const consistencyAnalyses =
        await this.prisma.crossFileConsistencyAnalysis.findMany({
          where: {
            projectId,
            id: { in: consistencyAnalysisIds },
          },
          orderBy: { createdAt: 'asc' },
        });

      for (const consistencyAnalysis of consistencyAnalyses) {
        // Get files from selectedFileIds
        if (
          consistencyAnalysis.selectedFileIds &&
          Array.isArray(consistencyAnalysis.selectedFileIds)
        ) {
          const selectedFiles = await this.prisma.file.findMany({
            where: {
              id: { in: consistencyAnalysis.selectedFileIds as string[] },
            },
            select: { fileName: true },
          });
          selectedFiles.forEach((file) =>
            consistencyFilesSet.add(file.fileName),
          );
        }

        // Get term list file
        if (consistencyAnalysis.termListFileId) {
          const termListFile = await this.prisma.file.findUnique({
            where: { id: consistencyAnalysis.termListFileId },
            select: { fileName: true },
          });
          if (termListFile) {
            consistencyGlossariesSet.add(termListFile.fileName);
          }
        }

        // Get unconfirmed consistency checks. description/sourceText/targetText
        // are encrypted at rest, so they have to be decrypted here or the
        // spreadsheet ends up full of ciphertext.
        const consistencyCheckRows =
          await this.prisma.crossFileConsistencyCheck.findMany({
            where: {
              consistencyAnalysisId: consistencyAnalysis.id,
              isConfirmed: false,
            },
            orderBy: { createdAt: 'asc' },
          });
        const consistencyChecks = consistencyCheckRows.map((c) =>
          decryptConsistencyCheck(c, userId),
        );

        // Add consistency checks to the list
        const checkTypeLabels: Record<string, string> = {
          cross_file_target_inconsistency: 'Cross-File Target Inconsistency',
          terms_list_violation: 'Terms List Violation',
          cross_file_source_inconsistency: 'Cross-File Source Inconsistency',
        };

        for (const check of consistencyChecks) {
          // Handle affected files (can be multiple)
          const affectedFiles = Array.isArray(check.affectedFiles)
            ? check.affectedFiles
            : [];

          // Build affected files and segments string
          let affectedFilesAndSegments = '';
          if (affectedFiles.length === 0) {
            affectedFilesAndSegments = 'Multiple files';
          } else {
            affectedFilesAndSegments = (affectedFiles as any[])
              .map(
                (file) =>
                  `${file.fileName || 'Unknown'} - Segment ${file.segmentOrder || ''}`,
              )
              .join('\n');
          }

          // Extract comments from JSON field
          let commentsText = '';
          if (check.comments) {
            const commentsArray = Array.isArray(check.comments)
              ? check.comments
              : [];
            commentsText = (commentsArray as any[])
              .map((c: any) => c.text || c.content || '')
              .filter(Boolean)
              .join(' | ');
          }

          crossFileIssues.push({
            affectedFilesAndSegments,
            type: checkTypeLabels[check.checkType] || 'Consistency Check',
            sourceText: check.sourceText,
            targetText: check.targetText || '',
            issueDescription: check.description,
            comments: commentsText,
          });
        }
      }
    }

    // Generate Excel file using ExcelJS
    const workbook = new ExcelJS.Workbook();

    // Helper for date formatting
    const generatedDate = new Date().toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    const languagePair = project.sourceLanguage || '';

    // ========== SHEET 1: Issues per file ==========
    const sheet1 = workbook.addWorksheet('Issues per file');

    // Set column widths for Sheet 1
    sheet1.columns = [
      { width: 15 }, // Segment Number
      { width: 40 }, // Source
      { width: 40 }, // Translation
      { width: 40 }, // QA Issues / Category
      { width: 40 }, // Suggested Fix / Description
      { width: 35 }, // Segment Comments
    ];

    // Header section
    sheet1.addRow([`QA report for ${project.title} (${languagePair})`]);
    sheet1.mergeCells(`A1:F1`);

    sheet1.addRow([`Generated on ${generatedDate}`]);
    sheet1.mergeCells(`A2:F2`);

    sheet1.addRow([]); // Empty row

    sheet1.addRow(['Generated by Cavya.ai']);
    sheet1.mergeCells(`A4:F4`);

    sheet1.addRow([]); // Empty row

    // Files row
    const filesList = Array.from(filesSet).join(', ') || 'No files';
    const filesRow1 = sheet1.addRow(['Files:', filesList]);
    sheet1.mergeCells(`B6:F6`);
    filesRow1.getCell(1).font = { bold: true };

    // Glossaries row
    const glossariesList =
      Array.from(glossariesSet).join(', ') || 'No glossaries';
    const glossariesRow1 = sheet1.addRow(['Glossaries:', glossariesList]);
    sheet1.mergeCells(`B7:F7`);
    glossariesRow1.getCell(1).font = { bold: true };

    sheet1.addRow([]); // Empty row

    // Add issues grouped by file
    const fileNames = Array.from(issuesPerFile.keys()).sort();

    for (const fileName of fileNames) {
      const fileData = issuesPerFile.get(fileName)!;

      // Skip files with no issues
      if (
        fileData.aiQaIssues.length === 0 &&
        fileData.ruleBasedIssues.length === 0
      ) {
        continue;
      }

      sheet1.addRow([]); // Empty row before file name

      // File name header (bold)
      const fileNameRow = sheet1.addRow([fileName]);
      fileNameRow.getCell(1).font = { bold: true };

      sheet1.addRow([]); // Empty row

      // AI QA Section (if there are AI QA issues)
      if (fileData.aiQaIssues.length > 0) {
        const aiQaLabelRow = sheet1.addRow(['AI QA:']);
        aiQaLabelRow.getCell(1).font = { bold: true };

        // AI QA Headers
        const aiQaHeaderRow = sheet1.addRow([
          'Segment Number',
          'Source',
          'Translation',
          'QA Issue',
          'Suggested Fix',
          'Segment Comment',
        ]);
        aiQaHeaderRow.eachCell((cell) => {
          cell.font = { bold: true };
        });

        // AI QA Data rows
        for (const issue of fileData.aiQaIssues) {
          const row = sheet1.addRow([
            issue.segmentOrder,
            issue.sourceText,
            issue.targetText,
            issue.qaIssues,
            issue.suggestedFix,
            issue.comments,
          ]);
          // Set wrap text for content columns
          row.eachCell((cell, colNumber) => {
            if (colNumber >= 2) {
              cell.alignment = { wrapText: true, vertical: 'top' };
            }
          });
        }

        sheet1.addRow([]); // Empty row after AI QA section
      }

      // Rule Based QA Section (if there are rule-based issues)
      if (fileData.ruleBasedIssues.length > 0) {
        const ruleBasedLabelRow = sheet1.addRow(['Rule Based QA:']);
        ruleBasedLabelRow.getCell(1).font = { bold: true };

        // Rule Based Headers
        const ruleBasedHeaderRow = sheet1.addRow([
          'Segment Number',
          'Source',
          'Translation',
          'Category',
          'Description',
          'Segment Comments',
        ]);
        ruleBasedHeaderRow.eachCell((cell) => {
          cell.font = { bold: true };
        });

        // Rule Based Data rows
        for (const issue of fileData.ruleBasedIssues) {
          const row = sheet1.addRow([
            issue.segmentOrder,
            issue.sourceText,
            issue.targetText,
            issue.category,
            issue.description,
            issue.comments,
          ]);
          // Set wrap text for content columns
          row.eachCell((cell, colNumber) => {
            if (colNumber >= 2) {
              cell.alignment = { wrapText: true, vertical: 'top' };
            }
          });
        }

        sheet1.addRow([]); // Empty row after Rule Based section
      }
    }

    // ========== SHEET 2: Cross file consistency issues ==========
    const sheet2 = workbook.addWorksheet('Cross file consistency issues');

    // Set column widths for Sheet 2
    sheet2.columns = [
      { width: 40 }, // Affected files and segments
      { width: 30 }, // Type
      { width: 40 }, // Source Text
      { width: 40 }, // Target Text
      { width: 50 }, // Issue Description
      { width: 35 }, // Comments
    ];

    // Header section
    sheet2.addRow([`QA report for ${project.title} (${languagePair})`]);
    sheet2.mergeCells(`A1:F1`);

    sheet2.addRow([`Generated on ${generatedDate}`]);
    sheet2.mergeCells(`A2:F2`);

    sheet2.addRow([]); // Empty row

    sheet2.addRow(['Generated by Cavya.ai']);
    sheet2.mergeCells(`A4:F4`);

    sheet2.addRow([]); // Empty row

    // Files row (files involved in consistency check)
    const consistencyFilesList =
      Array.from(consistencyFilesSet).join(', ') || 'No files';
    const filesRow2 = sheet2.addRow(['Files:', consistencyFilesList]);
    sheet2.mergeCells(`B6:F6`);
    filesRow2.getCell(1).font = { bold: true };

    // Glossaries row
    const consistencyGlossariesList =
      Array.from(consistencyGlossariesSet).join(', ') || 'No glossaries';
    const glossariesRow2 = sheet2.addRow([
      'Glossaries:',
      consistencyGlossariesList,
    ]);
    sheet2.mergeCells(`B7:F7`);
    glossariesRow2.getCell(1).font = { bold: true };

    sheet2.addRow([]); // Empty row

    // Column headers
    const headerRow2 = sheet2.addRow([
      'Affected files and segments',
      'Type',
      'Source Text',
      'Target Text',
      'Issue Description',
      'Comments',
    ]);
    headerRow2.eachCell((cell) => {
      cell.font = { bold: true };
    });

    // Data rows
    for (const issue of crossFileIssues) {
      const row = sheet2.addRow([
        issue.affectedFilesAndSegments,
        issue.type,
        issue.sourceText,
        issue.targetText,
        issue.issueDescription,
        issue.comments,
      ]);
      // Set wrap text for all content columns
      row.eachCell((cell) => {
        cell.alignment = { wrapText: true, vertical: 'top' };
      });
    }

    // Generate Excel buffer
    const buffer = await workbook.xlsx.writeBuffer();

    return Buffer.from(buffer);
  }
}
