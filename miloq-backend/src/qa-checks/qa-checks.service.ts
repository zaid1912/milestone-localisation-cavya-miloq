import { Injectable, NotFoundException } from '@nestjs/common';
import { assertProjectOwnership } from '../common/access/project-access.util';
import {
  encryptQACheck,
  decryptQACheck,
  encryptComment,
  decryptComment,
} from '../common/crypto/crypto-records';
import { PrismaService } from '../database/prisma.service';
import { CheckCategory, Severity, QACheckStatus } from '@prisma/client';
import {
  SegmentData,
  CheckResult,
  CheckStats,
} from './types/check-result.interface';
import { BaseChecker } from './checkers/base-checker';
import { TagChecker } from './checkers/tag-checker';
import { NumberChecker } from './checkers/number-checker';
import { PunctuationChecker } from './checkers/punctuation-checker';
// import { SpellingChecker } from './checkers/spelling-checker';
import { ConsistencyChecker } from './checkers/consistency-checker';
import { OtherChecker } from './checkers/other-checker';
import { FormattingChecker } from './checkers/formatting-checker';
import { TerminologyChecker } from './checkers/terminology-checker';
import { TranslationMemoryChecker } from './checkers/translation-memory-checker';
import { SupabaseService } from '../supabase/supabase.service';
import { FileValidationService } from '../files/file-validation.service';
import { HunspellService } from './services/hunspell.service';
import {
  CHECK_METADATA,
  getAllCategories,
  getAllTags,
  getCheckTypesForCategory,
} from './metadata/check-metadata';

@Injectable()
export class QAChecksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supabaseService: SupabaseService,
    private readonly fileValidationService: FileValidationService,
    private readonly hunspellService: HunspellService,
  ) {}

  /**
   * Get metadata for all available QA checks
   */
  async getCheckMetadata() {
    return {
      checks: CHECK_METADATA,
      categories: getAllCategories(),
      tags: getAllTags(),
    };
  }

  /**
   * Run all QA checks for a given QA analysis
   */
  async runQAChecks(
    qaAnalysisId: string,
    userId: string,
    progressCallback?: (progress: number) => Promise<void>,
    selectedCategories?: CheckCategory[],
    selectedCheckTypes?: string[],
  ): Promise<void> {
    console.log(`Starting QA checks for analysis ${qaAnalysisId}`);

    // Get QA analysis with term list file info and language information
    const qaAnalysis = await this.prisma.qAAnalysis.findUnique({
      where: { id: qaAnalysisId },
      include: {
        termListFile: {
          select: { id: true, fileName: true, fileUrl: true },
        },
      },
    });

    if (!qaAnalysis) {
      throw new NotFoundException('QA Analysis not found');
    }

    // Get all segments for this QA analysis
    const segments = await this.prisma.segmentResult.findMany({
      where: { qaAnalysisId },
      orderBy: { segmentOrder: 'asc' },
      select: {
        segmentId: true,
        segmentOrder: true,
        sourceText: true,
        targetText: true,
      },
    });

    // Add targetLanguage to each segment for language-aware checks
    const segmentsWithLanguage = segments.map((segment) => ({
      ...segment,
      targetLanguage: qaAnalysis.targetLanguage,
    }));

    if (segments.length === 0) {
      console.log(`No segments found for QA analysis ${qaAnalysisId}`);
      return;
    }

    console.log(`Found ${segments.length} segments to check`);

    // Determine which categories and check types to run
    // If specific check types are provided, derive categories from them
    let categoriesToRun: CheckCategory[] | undefined;
    let checkTypesToRun: Set<string> | undefined;

    if (selectedCheckTypes && selectedCheckTypes.length > 0) {
      // Build set of check types for fast lookup
      checkTypesToRun = new Set(selectedCheckTypes);

      // Derive categories from the selected check types
      const categoriesSet = new Set<CheckCategory>();
      selectedCheckTypes.forEach((checkType) => {
        const metadata = CHECK_METADATA.find((m) => m.checkType === checkType);
        if (metadata) {
          categoriesSet.add(metadata.category);
        }
      });
      categoriesToRun = Array.from(categoriesSet);

      console.log(
        `Running specific check types: ${selectedCheckTypes.join(', ')}`,
      );
      console.log(`Derived categories: ${categoriesToRun.join(', ')}`);
    } else if (selectedCategories && selectedCategories.length > 0) {
      categoriesToRun = selectedCategories;
      console.log(`Running categories: ${categoriesToRun.join(', ')}`);
    } else {
      console.log('Running all checks');
    }

    // Delete existing checks for this QA analysis (in case of re-run)
    if (checkTypesToRun) {
      // Delete only specific check types
      await this.prisma.qACheck.deleteMany({
        where: {
          qaAnalysisId,
          checkType: { in: Array.from(checkTypesToRun) },
        },
      });
    } else if (categoriesToRun && categoriesToRun.length > 0) {
      // Delete only specific categories
      await this.prisma.qACheck.deleteMany({
        where: {
          qaAnalysisId,
          checkCategory: { in: categoriesToRun },
        },
      });
    } else {
      // Delete all checks
      await this.prisma.qACheck.deleteMany({
        where: { qaAnalysisId },
      });
    }

    // Helper function to determine if category should run
    const shouldRunCategory = (category: CheckCategory): boolean => {
      return !categoriesToRun || categoriesToRun.includes(category);
    };

    // Build checkers array dynamically based on selected categories
    const checkersToRun: BaseChecker[] = [];

    if (shouldRunCategory('TAGS')) {
      checkersToRun.push(new TagChecker());
    }

    if (shouldRunCategory('DATES_NUMBERS')) {
      checkersToRun.push(new NumberChecker());
    }

    if (shouldRunCategory('PUNCTUATION')) {
      checkersToRun.push(new PunctuationChecker());
    }

    if (shouldRunCategory('CONSISTENCY')) {
      checkersToRun.push(new ConsistencyChecker());
    }

    if (shouldRunCategory('TRANSLATION_MEMORY')) {
      checkersToRun.push(new TranslationMemoryChecker());
    }

    if (shouldRunCategory('OTHER')) {
      checkersToRun.push(new OtherChecker());
    }

    if (shouldRunCategory('FORMATTING')) {
      checkersToRun.push(new FormattingChecker());
    }

    // If term list exists AND terminology category should run, add terminology checker
    if (
      shouldRunCategory('TERMINOLOGY') &&
      qaAnalysis.termListFile &&
      qaAnalysis.termListFile.fileUrl
    ) {
      try {
        console.log(
          `[QAChecks] Term list file detected: ${qaAnalysis.termListFile.fileName}`,
        );
        console.log(`[QAChecks] File URL: ${qaAnalysis.termListFile.fileUrl}`);

        // Download as Buffer for Excel files
        console.log('[QAChecks] Downloading term list file...');
        const termListBuffer = await this.supabaseService.downloadFileAsBuffer(
          qaAnalysis.termListFile.fileUrl,
        );
        console.log(
          `[QAChecks] Downloaded file, size: ${termListBuffer.length} bytes`,
        );

        // Convert XLSX to CSV
        console.log('[QAChecks] Validating and converting XLSX to CSV...');
        const xlsxValidation =
          this.fileValidationService.validateXLSXContent(termListBuffer);

        if (!xlsxValidation.isValid || !xlsxValidation.csvContent) {
          console.error(
            '[QAChecks] Failed to parse XLSX file:',
            xlsxValidation.errors,
          );
          throw new Error('Invalid XLSX file');
        }

        console.log(
          `[QAChecks] XLSX converted to CSV successfully, CSV length: ${xlsxValidation.csvContent.length}`,
        );

        // Parse CSV content to get term pairs
        console.log('[QAChecks] Parsing CSV content to extract term pairs...');
        const termList = this.fileValidationService.parseTermListToJSON(
          xlsxValidation.csvContent,
        );

        if (termList && termList.length > 0) {
          console.log(
            `[QAChecks] ✓ Successfully parsed ${termList.length} terms from term list`,
          );
          console.log('[QAChecks] Creating TerminologyChecker...');
          const terminologyChecker = new TerminologyChecker(termList);
          checkersToRun.push(terminologyChecker);
          console.log('[QAChecks] ✓ TerminologyChecker added to checkers list');
        } else {
          console.warn(
            '[QAChecks] ⚠️ Term list is empty or could not be parsed - no terms extracted',
          );
        }
      } catch (error) {
        console.error(
          '[QAChecks] ❌ Error loading term list for terminology checks:',
          error,
        );
        if (error instanceof Error) {
          console.error('[QAChecks] Stack trace:', error.stack);
        }
        // Continue with other checks even if term list fails
      }
    } else {
      console.log(
        '[QAChecks] No term list file configured for this QA analysis',
      );
    }

    // Report initial progress
    if (progressCallback) await progressCallback(10);

    // Run all checkers with progress tracking
    const totalCheckers = checkersToRun.length;
    let completedCheckers = 0;
    const allCheckResults: any[] = [];

    for (const checker of checkersToRun) {
      console.log(
        `Running checker: ${checker.constructor.name} (${completedCheckers + 1}/${totalCheckers})`,
      );
      const checkerResults = await checker.check(
        segmentsWithLanguage as SegmentData[],
      );

      // Filter results by checkTypesToRun if specified
      const filteredResults = checkTypesToRun
        ? checkerResults.filter((result) =>
            checkTypesToRun.has(result.checkType),
          )
        : checkerResults;

      allCheckResults.push(filteredResults);

      completedCheckers++;
      const progress =
        Math.round((completedCheckers / totalCheckers) * 90) + 10; // 10-100%
      console.log(
        `Checker ${checker.constructor.name} completed. Results: ${checkerResults.length}, Filtered: ${filteredResults.length}, Progress: ${progress}%`,
      );

      if (progressCallback) await progressCallback(progress);
    }

    // Flatten results from all checkers
    const results = allCheckResults.flat();

    console.log(`Found ${results.length} total issues`);

    // Save all checks to database
    if (results.length > 0) {
      await this.prisma.qACheck.createMany({
        data: results.map((result) =>
          encryptQACheck(
            {
              qaAnalysisId,
              segmentId: result.segmentId,
              segmentOrder: result.segmentOrder,
              checkCategory: result.checkCategory,
              checkType: result.checkType,
              severity: result.severity,
              description: result.description,
              sourceText: result.sourceText,
              targetText: result.targetText,
              expectedValue: result.expectedValue,
              actualValue: result.actualValue,
              position: result.position,
              context: result.context as any,
              status: 'pending',
            },
            userId,
          ),
        ),
      });

      console.log(`Saved ${results.length} QA checks to database`);
    }

    // Mark that checks have been performed for this analysis (even if 0 issues found)
    await this.prisma.qAAnalysis.update({
      where: { id: qaAnalysisId },
      data: { checksPerformed: true },
    });

    console.log(`QA checks completed for analysis ${qaAnalysisId}`);
  }

  /**
   * Get all checks for a QA analysis with optional filters
   */
  async getChecks(
    qaAnalysisId: string,
    userId: string,
    filters?: {
      category?: CheckCategory;
      severity?: Severity;
      status?: QACheckStatus;
    },
  ) {
    const qa = await this.prisma.qAAnalysis.findFirst({
      where: { id: qaAnalysisId },
      select: { projectId: true },
    });
    if (!qa) throw new NotFoundException('QA analysis not found');
    await assertProjectOwnership(this.prisma, qa.projectId, userId);

    const where: any = { qaAnalysisId };

    if (filters?.category) {
      where.checkCategory = filters.category;
    }
    if (filters?.severity) {
      where.severity = filters.severity;
    }
    if (filters?.status) {
      where.status = filters.status;
    }

    const checks = await this.prisma.qACheck.findMany({
      where,
      include: {
        comments: {
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [
        { severity: 'desc' }, // Errors first, then warnings, then info
        { segmentOrder: 'asc' },
      ],
    });

    return checks.map((check) => ({
      ...decryptQACheck(check, userId),
      comments: check.comments.map((c) => decryptComment(c, userId)),
    }));
  }

  /**
   * Get checks for a specific segment
   */
  async getChecksBySegmentId(segmentId: string, userId: string) {
    const sampleCheck = await this.prisma.qACheck.findFirst({
      where: { segmentId },
      select: { qaAnalysis: { select: { projectId: true } } },
    });
    if (sampleCheck) {
      await assertProjectOwnership(
        this.prisma,
        sampleCheck.qaAnalysis.projectId,
        userId,
      );
    }

    const checks = await this.prisma.qACheck.findMany({
      where: { segmentId },
      orderBy: { severity: 'desc' },
    });
    return checks.map((c) => decryptQACheck(c, userId));
  }

  /**
   * Get statistics for checks
   */
  async getCheckStats(
    qaAnalysisId: string,
    userId: string,
  ): Promise<CheckStats> {
    // Assert ownership first
    const qaOwnership = await this.prisma.qAAnalysis.findFirst({
      where: { id: qaAnalysisId },
      select: { projectId: true },
    });
    if (!qaOwnership) throw new NotFoundException('QA analysis not found');
    await assertProjectOwnership(this.prisma, qaOwnership.projectId, userId);

    // Get checksPerformed flag from QAAnalysis
    const qaAnalysis = await this.prisma.qAAnalysis.findUnique({
      where: { id: qaAnalysisId },
      select: { checksPerformed: true },
    });

    const checks = await this.prisma.qACheck.findMany({
      where: { qaAnalysisId },
      select: {
        checkCategory: true,
        severity: true,
        status: true,
      },
    });

    const byCategory: Record<CheckCategory, number> = {
      TAGS: 0,
      DATES_NUMBERS: 0,
      PUNCTUATION: 0,
      SPELLING: 0,
      CONSISTENCY: 0,
      FORMATTING: 0,
      TERMINOLOGY: 0,
      TRANSLATION_MEMORY: 0,
      OTHER: 0,
    };

    const bySeverity: Record<Severity, number> = {
      error: 0,
      warning: 0,
      info: 0,
    };

    const byStatus: Record<QACheckStatus, number> = {
      pending: 0,
      reviewed: 0,
      ignored: 0,
      false_positive: 0,
    };

    for (const check of checks) {
      byCategory[check.checkCategory]++;
      bySeverity[check.severity]++;
      byStatus[check.status]++;
    }

    return {
      total: checks.length,
      byCategory,
      bySeverity,
      byStatus,
      checksPerformed: qaAnalysis?.checksPerformed || false,
    };
  }

  /**
   * Update check status
   */
  async updateCheckStatus(
    checkId: string,
    status: QACheckStatus,
    userId: string,
  ) {
    const check = await this.prisma.qACheck.findFirst({
      where: { id: checkId },
      select: { qaAnalysis: { select: { projectId: true } } },
    });

    if (!check) {
      throw new NotFoundException('Check not found');
    }
    await assertProjectOwnership(
      this.prisma,
      check.qaAnalysis.projectId,
      userId,
    );

    return this.prisma.qACheck.update({
      where: { id: checkId },
      data: { status },
    });
  }

  /**
   * Delete all checks for a QA analysis
   */
  async deleteChecksForQAAnalysis(qaAnalysisId: string): Promise<void> {
    await this.prisma.qACheck.deleteMany({
      where: { qaAnalysisId },
    });
  }

  /**
   * Re-run checks for a QA analysis
   */
  async rerunChecks(
    qaAnalysisId: string,
    userId: string,
    categories?: CheckCategory[],
    checkTypes?: string[],
  ): Promise<void> {
    // Verify QA analysis exists and caller owns the parent project
    const qaAnalysis = await this.prisma.qAAnalysis.findUnique({
      where: { id: qaAnalysisId },
      select: { checksPerformed: true, projectId: true },
    });

    if (!qaAnalysis) {
      throw new NotFoundException('QA Analysis not found');
    }
    await assertProjectOwnership(this.prisma, qaAnalysis.projectId, userId);

    // Check if checks have already been performed for this analysis
    if (qaAnalysis.checksPerformed) {
      throw new Error('Checks already performed for this analysis');
    }

    await this.runQAChecks(
      qaAnalysisId,
      userId,
      undefined,
      categories,
      checkTypes,
    );
  }

  /**
   * Update check confirmation status
   */
  async updateCheckConfirmation(
    checkId: string,
    isConfirmed: boolean,
    userId: string,
  ) {
    const check = await this.prisma.qACheck.findFirst({
      where: { id: checkId },
      select: { status: true, qaAnalysis: { select: { projectId: true } } },
    });

    if (!check) {
      throw new NotFoundException('Check not found');
    }
    await assertProjectOwnership(
      this.prisma,
      check.qaAnalysis.projectId,
      userId,
    );

    return this.prisma.qACheck.update({
      where: { id: checkId },
      data: {
        isConfirmed,
        status: isConfirmed ? 'reviewed' : check.status,
        reviewedBy: isConfirmed ? userId : null,
        reviewedAt: isConfirmed ? new Date() : null,
      },
    });
  }

  /**
   * Bulk update check confirmation status
   */
  async bulkUpdateCheckConfirmation(
    checkIds: string[],
    isConfirmed: boolean,
    userId: string,
  ) {
    const checks = await this.prisma.qACheck.findMany({
      where: { id: { in: checkIds } },
      select: { qaAnalysis: { select: { projectId: true } } },
    });
    const projectIds = [...new Set(checks.map((c) => c.qaAnalysis.projectId))];
    for (const projectId of projectIds) {
      await assertProjectOwnership(this.prisma, projectId, userId);
    }

    return this.prisma.qACheck.updateMany({
      where: {
        id: { in: checkIds },
      },
      data: {
        isConfirmed,
        status: isConfirmed ? 'reviewed' : 'pending',
        reviewedBy: isConfirmed ? userId : null,
        reviewedAt: isConfirmed ? new Date() : null,
      },
    });
  }

  /**
   * Get comments for a check
   */
  async getCheckComments(checkId: string, userId: string) {
    const check = await this.prisma.qACheck.findFirst({
      where: { id: checkId },
      select: { qaAnalysis: { select: { projectId: true } } },
    });

    if (!check) {
      throw new NotFoundException('Check not found');
    }
    await assertProjectOwnership(
      this.prisma,
      check.qaAnalysis.projectId,
      userId,
    );

    const comments = await this.prisma.checkComment.findMany({
      where: { checkId },
      orderBy: { createdAt: 'desc' },
    });
    return comments.map((c) => decryptComment(c, userId));
  }

  /**
   * Add a comment to a check
   */
  async addCheckComment(checkId: string, userId: string, content: string) {
    const check = await this.prisma.qACheck.findFirst({
      where: { id: checkId },
      select: { qaAnalysis: { select: { projectId: true } } },
    });

    if (!check) {
      throw new NotFoundException('Check not found');
    }
    await assertProjectOwnership(
      this.prisma,
      check.qaAnalysis.projectId,
      userId,
    );

    const created = await this.prisma.checkComment.create({
      data: encryptComment({ checkId, userId, content }, userId),
    });
    return decryptComment(created, userId);
  }

  /**
   * Delete a check comment
   */
  async deleteCheckComment(commentId: string, userId: string) {
    const comment = await this.prisma.checkComment.findFirst({
      where: { id: commentId },
      select: {
        userId: true,
        check: { select: { qaAnalysis: { select: { projectId: true } } } },
      },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }
    await assertProjectOwnership(
      this.prisma,
      comment.check.qaAnalysis.projectId,
      userId,
    );

    // Only the comment author can delete their comment
    if (comment.userId !== userId) {
      throw new Error('Unauthorized: You can only delete your own comments');
    }

    return this.prisma.checkComment.delete({
      where: { id: commentId },
    });
  }

  /**
   * Get a single check by ID with comments
   */
  async getCheckById(checkId: string, userId: string) {
    const check = await this.prisma.qACheck.findFirst({
      where: { id: checkId },
      include: {
        comments: {
          orderBy: { createdAt: 'desc' },
        },
        qaAnalysis: { select: { projectId: true } },
      },
    });

    if (!check) {
      throw new NotFoundException('Check not found');
    }
    await assertProjectOwnership(
      this.prisma,
      check.qaAnalysis.projectId,
      userId,
    );

    return {
      ...decryptQACheck(check, userId),
      comments: check.comments.map((c) => decryptComment(c, userId)),
    };
  }
}
