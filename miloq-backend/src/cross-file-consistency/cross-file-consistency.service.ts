import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { SupabaseService } from '../supabase/supabase.service';
import { FileValidationService } from '../files/file-validation.service';
import {
  CrossFileCheckType,
  XLIFFFileData,
  ParsedXLIFFSegment,
  TermListEntry,
  CheckResult,
  AffectedFileInfo,
} from './types/consistency-check.types';
import { CreateConsistencyAnalysisDto } from './dto/create-consistency-analysis.dto';
import { UpdateCheckStatusDto } from './dto/update-check-status.dto';
import { assertProjectOwnership } from '../common/access/project-access.util';
import {
  encryptConsistencyCheck,
  decryptConsistencyCheck,
  decryptProject,
} from '../common/crypto/crypto-records';

@Injectable()
export class CrossFileConsistencyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supabaseService: SupabaseService,
    private readonly fileValidationService: FileValidationService,
  ) {}

  /**
   * Create and run a new cross-file consistency analysis
   */
  async createConsistencyAnalysis(
    projectId: string,
    userId: string,
    dto: CreateConsistencyAnalysisDto,
  ) {
    // Assert that the caller owns this project
    await assertProjectOwnership(this.prisma, projectId, userId);

    // Validate that all selected files exist and belong to this project
    const files = await this.prisma.file.findMany({
      where: {
        id: { in: dto.selectedFileIds },
        projectId,
        type: { in: ['xliff', 'csv'] },
      },
    });

    if (files.length !== dto.selectedFileIds.length) {
      throw new BadRequestException(
        'One or more selected files not found or are not source files (XLIFF or CSV)',
      );
    }

    // If term list is provided, validate it exists
    let termListFile: any = null;
    if (dto.termListFileId) {
      termListFile = await this.prisma.file.findFirst({
        where: {
          id: dto.termListFileId,
          projectId,
          type: 'termList',
        },
      });

      if (!termListFile) {
        throw new BadRequestException('Term list file not found');
      }
    }

    // Create the consistency analysis record
    const analysis = await this.prisma.crossFileConsistencyAnalysis.create({
      data: {
        projectId,
        analysisName: dto.analysisName,
        selectedFileIds: dto.selectedFileIds,
        termListFileId: dto.termListFileId,
        createdById: userId,
        status: 'processing',
      },
    });

    // Run the consistency checks asynchronously
    this.runConsistencyChecks(analysis.id, files, termListFile, userId).catch(
      (error) => {
        console.error('Error running consistency checks:', error);
        // Update analysis status to failed
        this.prisma.crossFileConsistencyAnalysis.update({
          where: { id: analysis.id },
          data: { status: 'failed' },
        });
      },
    );

    return analysis;
  }

  /**
   * Run the actual consistency checks
   */
  private async runConsistencyChecks(
    analysisId: string,
    files: any[],
    termListFile: any | null,
    userId: string,
  ) {
    try {
      // Fetch project languages once (needed for any CSV files)
      const projectForLanguagesRow =
        files.length > 0
          ? await this.prisma.project.findUnique({
              where: { id: files[0].projectId },
              select: { sourceLanguage: true, targetLanguage: true },
            })
          : null;
      const projectForLanguages = projectForLanguagesRow
        ? (decryptProject(
            projectForLanguagesRow as any,
            '',
          ) as typeof projectForLanguagesRow)
        : null;

      // Parse all source files (XLIFF or CSV)
      const xliffFilesData: XLIFFFileData[] = await Promise.all(
        files.map(async (file) => {
          const content = await this.downloadFileContent(file.fileUrl);

          let parsed: ReturnType<
            typeof this.fileValidationService.parseXLIFFContent
          >;
          if (file.type === 'csv') {
            const csvSourceLang = projectForLanguages?.sourceLanguage;
            const csvTargetLang = projectForLanguages?.targetLanguage;
            if (!csvSourceLang || !csvTargetLang) {
              console.warn(
                `[CrossFileConsistency] CSV file ${file.fileName} requires languages on project. Skipping.`,
              );
              return {
                fileId: file.id,
                fileName: file.fileName,
                segments: [],
              };
            }
            parsed = this.fileValidationService.parseCSVForBilingual(
              content,
              csvSourceLang,
              csvTargetLang,
            );
          } else {
            parsed = this.fileValidationService.parseXLIFFContent(content);
          }

          // Add segment order to parsed segments
          const segmentsWithOrder = parsed.segments.map((seg, index) => ({
            segmentId: seg.segmentId,
            segmentOrder: index + 1,
            sourceText: seg.sourceText,
            targetText: seg.targetText,
          }));

          return {
            fileId: file.id,
            fileName: file.fileName,
            segments: segmentsWithOrder,
          };
        }),
      );

      // Parse term list if provided
      let termsList: TermListEntry[] = [];
      if (termListFile) {
        termsList = await this.parseTermListFile(termListFile);
        console.log(
          `[Consistency] Loaded ${termsList.length} terms from ${termListFile.fileName}`,
        );
      }

      // Run the three types of consistency checks
      const checkResults: CheckResult[] = [];

      // Check 1: Cross-file target inconsistency
      checkResults.push(
        ...this.checkCrossFileTargetInconsistency(xliffFilesData),
      );

      // Check 2: Terms list violations
      if (termsList.length > 0) {
        checkResults.push(
          ...this.checkTermsListViolations(xliffFilesData, termsList),
        );
      }

      // Check 3: Cross-file source inconsistency
      checkResults.push(
        ...this.checkCrossFileSourceInconsistency(xliffFilesData),
      );

      // Save all check results to the database
      await this.saveCheckResults(analysisId, checkResults, userId);

      // Update analysis statistics
      const stats = this.calculateStatistics(checkResults);
      await this.prisma.crossFileConsistencyAnalysis.update({
        where: { id: analysisId },
        data: {
          status: 'completed',
          totalIssuesFound: stats.total,
          targetInconsistencies: stats.targetInconsistencies,
          sourceInconsistencies: stats.sourceInconsistencies,
          termListViolations: stats.termListViolations,
        },
      });
    } catch (error) {
      console.error('Error in runConsistencyChecks:', error);
      throw error;
    }
  }

  /**
   * Check for cross-file target inconsistencies
   * Same source text has different target translations across files
   */
  private checkCrossFileTargetInconsistency(
    xliffFilesData: XLIFFFileData[],
  ): CheckResult[] {
    const results: CheckResult[] = [];
    // Keyed by the lowercased source text; the original casing of the first
    // occurrence is kept alongside so the reported sourceText is the actual
    // source string (it must never be taken from a segment's targetText).
    const sourceTextMap = new Map<
      string,
      { sourceText: string; occurrences: AffectedFileInfo[] }
    >();
    // Build a map of source texts to their occurrences across files
    xliffFilesData.forEach((fileData) => {
      fileData.segments.forEach((segment) => {
        const sourceKey = segment.sourceText.toLowerCase().trim();

        if (!sourceTextMap.has(sourceKey)) {
          sourceTextMap.set(sourceKey, {
            sourceText: segment.sourceText.trim(),
            occurrences: [],
          });
        }

        sourceTextMap.get(sourceKey)!.occurrences.push({
          fileId: fileData.fileId,
          fileName: fileData.fileName,
          segmentId: segment.segmentId,
          segmentOrder: segment.segmentOrder,
          targetText: segment.targetText,
        });
      });
    });

    // Check for inconsistencies
    sourceTextMap.forEach(({ sourceText, occurrences }) => {
      // Only check if this source text appears in multiple files
      const uniqueFileIds = new Set(occurrences.map((o) => o.fileId));
      if (uniqueFileIds.size < 2) {
        return;
      }

      // Get unique target translations
      const uniqueTargets = new Set(
        occurrences
          .map((o) => o.targetText.toLowerCase().trim())
          .filter((t) => t.length > 0),
      );

      // If there are multiple different targets, it's an inconsistency
      if (uniqueTargets.size > 1) {
        const allVariants = Array.from(
          new Set(
            occurrences.map((o) => o.targetText).filter((t) => t.length > 0),
          ),
        );

        results.push({
          checkType: CrossFileCheckType.CROSS_FILE_TARGET_INCONSISTENCY,
          severity: 'warning',
          description: `The source text "${sourceText}" has ${uniqueTargets.size} different translations across ${uniqueFileIds.size} files: ${allVariants.join(', ')}`,
          sourceText,
          // This issue is precisely that several targets exist, so record all
          // of them rather than an arbitrary one.
          targetText: allVariants.join(' | '),
          affectedFiles: occurrences,
          context: {
            allVariants,
            uniqueTargetCount: uniqueTargets.size,
            fileCount: uniqueFileIds.size,
          },
        });
      }
    });

    return results;
  }

  /**
   * Check for terms list violations
   * XLIFF files don't follow the exact source/target specified in terms list
   */
  private checkTermsListViolations(
    xliffFilesData: XLIFFFileData[],
    termsList: TermListEntry[],
  ): CheckResult[] {
    const results: CheckResult[] = [];

    // Create a map of source texts from terms list for quick lookup
    const termsMap = new Map<string, string>();
    termsList.forEach((term) => {
      termsMap.set(term.source.toLowerCase().trim(), term.target);
    });

    // Check each segment in each file against the terms list
    xliffFilesData.forEach((fileData) => {
      fileData.segments.forEach((segment) => {
        const sourceKey = segment.sourceText.toLowerCase().trim();

        // Check if this source text is in the terms list
        if (termsMap.has(sourceKey)) {
          const expectedTarget = termsMap.get(sourceKey)!;
          const actualTarget = segment.targetText.trim();

          // Check for exact match (case-sensitive)
          if (expectedTarget !== actualTarget) {
            results.push({
              checkType: CrossFileCheckType.TERMS_LIST_VIOLATION,
              severity: 'error',
              description: `Translation does not match terms list. Expected: "${expectedTarget}", Found: "${actualTarget}"`,
              sourceText: segment.sourceText,
              targetText: actualTarget,
              expectedValue: expectedTarget,
              actualValue: actualTarget,
              affectedFiles: [
                {
                  fileId: fileData.fileId,
                  fileName: fileData.fileName,
                  segmentId: segment.segmentId,
                  segmentOrder: segment.segmentOrder,
                  targetText: actualTarget,
                },
              ],
            });
          }
        }
      });
    });

    return results;
  }

  /**
   * Check for cross-file source inconsistencies
   * Different source texts have the same target translation across files
   */
  private checkCrossFileSourceInconsistency(
    xliffFilesData: XLIFFFileData[],
  ): CheckResult[] {
    const results: CheckResult[] = [];
    const targetTextMap = new Map<string, AffectedFileInfo[]>();

    // Build a map of target texts to their source occurrences across files
    xliffFilesData.forEach((fileData) => {
      fileData.segments.forEach((segment) => {
        const targetKey = segment.targetText.toLowerCase().trim();

        // Skip empty targets
        if (!targetKey) {
          return;
        }

        if (!targetTextMap.has(targetKey)) {
          targetTextMap.set(targetKey, []);
        }

        targetTextMap.get(targetKey)!.push({
          fileId: fileData.fileId,
          fileName: fileData.fileName,
          segmentId: segment.segmentId,
          segmentOrder: segment.segmentOrder,
          targetText: segment.sourceText, // Store source text in targetText field for context
        });
      });
    });

    // Check for inconsistencies
    targetTextMap.forEach((occurrences, targetKey) => {
      // Only check if this target text appears in multiple files
      const uniqueFileIds = new Set(occurrences.map((o) => o.fileId));
      if (uniqueFileIds.size < 2) {
        return;
      }

      // Get unique source texts
      const uniqueSources = new Set(
        occurrences.map((o) => o.targetText.toLowerCase().trim()),
      );

      // If there are multiple different sources, it's an inconsistency
      if (uniqueSources.size > 1) {
        const allVariants = Array.from(
          new Set(occurrences.map((o) => o.targetText)),
        );

        // Find the first occurrence to get the original target text
        const targetText =
          xliffFilesData
            .flatMap((f) => f.segments)
            .find((s) => s.targetText.toLowerCase().trim() === targetKey)
            ?.targetText || targetKey;

        results.push({
          checkType: CrossFileCheckType.CROSS_FILE_SOURCE_INCONSISTENCY,
          severity: 'info',
          description: `The target text "${targetText}" is used for ${uniqueSources.size} different source texts across ${uniqueFileIds.size} files: ${allVariants.join(', ')}`,
          // The issue is precisely that several sources share one target, so
          // record all of them rather than an arbitrary one. Mirrors how the
          // target-inconsistency check records all of its target variants.
          sourceText: allVariants.join(' | '),
          targetText,
          affectedFiles: occurrences,
          context: {
            allVariants,
            uniqueSourceCount: uniqueSources.size,
            fileCount: uniqueFileIds.size,
          },
        });
      }
    });

    return results;
  }

  /**
   * Save check results to the database
   */
  private async saveCheckResults(
    analysisId: string,
    checkResults: CheckResult[],
    userId: string,
  ) {
    if (checkResults.length === 0) {
      return;
    }

    await this.prisma.crossFileConsistencyCheck.createMany({
      data: checkResults.map((result) =>
        encryptConsistencyCheck(
          {
            consistencyAnalysisId: analysisId,
            checkType: result.checkType,
            severity: result.severity,
            description: result.description,
            sourceText: result.sourceText,
            targetText: result.targetText,
            expectedValue: result.expectedValue,
            actualValue: result.actualValue,
            affectedFiles: result.affectedFiles as any,
            context: result.context as any,
            status: 'pending',
          },
          userId,
        ),
      ),
    });
  }

  /**
   * Calculate statistics from check results
   */
  private calculateStatistics(checkResults: CheckResult[]) {
    return {
      total: checkResults.length,
      targetInconsistencies: checkResults.filter(
        (r) =>
          r.checkType === CrossFileCheckType.CROSS_FILE_TARGET_INCONSISTENCY,
      ).length,
      sourceInconsistencies: checkResults.filter(
        (r) =>
          r.checkType === CrossFileCheckType.CROSS_FILE_SOURCE_INCONSISTENCY,
      ).length,
      termListViolations: checkResults.filter(
        (r) => r.checkType === CrossFileCheckType.TERMS_LIST_VIOLATION,
      ).length,
    };
  }

  /**
   * Download file content from Supabase storage
   */
  private async downloadFileContent(fileUrl: string): Promise<string> {
    const buffer = await this.supabaseService.downloadFileAsBuffer(fileUrl);
    return buffer.toString('utf-8');
  }

  /**
   * Parse an uploaded term list into source/target pairs.
   *
   * Term lists are stored in whatever format they were uploaded in, so an
   * XLSX/XLS workbook must be converted to CSV before parsing — the same step
   * QA analysis and rule-based checks already do. Reading a workbook's raw
   * bytes as UTF-8 text yields binary garbage, which parsed to zero terms and
   * silently skipped the term-violation check entirely.
   *
   * An unreadable term list is logged and treated as empty rather than failing
   * the whole analysis, matching how the other checkers handle it — the
   * cross-file target/source inconsistency results are still worth keeping.
   */
  private async parseTermListFile(termListFile: {
    fileName: string;
    fileUrl: string;
  }): Promise<TermListEntry[]> {
    const isSpreadsheet = /\.(xlsx|xls)$/i.test(termListFile.fileName);

    if (isSpreadsheet) {
      const buffer = await this.supabaseService.downloadFileAsBuffer(
        termListFile.fileUrl,
      );
      const xlsxValidation =
        this.fileValidationService.validateXLSXContent(buffer);

      if (!xlsxValidation.isValid || !xlsxValidation.csvContent) {
        console.error(
          `[Consistency] Could not read term list "${termListFile.fileName}" — term violations will not be reported:`,
          xlsxValidation.errors,
        );
        return [];
      }

      return this.fileValidationService.parseTermListToJSON(
        xlsxValidation.csvContent,
      );
    }

    const csvContent = await this.downloadFileContent(termListFile.fileUrl);
    return this.fileValidationService.parseTermListToJSON(csvContent);
  }

  /**
   * Get all consistency analyses for a project
   */
  async getConsistencyAnalyses(projectId: string, userId: string) {
    // Assert that the caller owns this project
    await assertProjectOwnership(this.prisma, projectId, userId);

    return this.prisma.crossFileConsistencyAnalysis.findMany({
      where: { projectId },
      include: {
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Get a specific consistency analysis
   */
  async getConsistencyAnalysis(analysisId: string, userId: string) {
    const analysis = await this.prisma.crossFileConsistencyAnalysis.findUnique({
      where: { id: analysisId },
      include: {
        project: true,
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!analysis) {
      throw new NotFoundException('Consistency analysis not found');
    }

    await assertProjectOwnership(this.prisma, analysis.projectId, userId);

    return analysis;
  }

  /**
   * Get checks for a specific consistency analysis with filters
   */
  async getConsistencyChecks(
    analysisId: string,
    userId: string,
    filters: {
      checkType?: string;
      status?: string;
      severity?: string;
      isConfirmed?: boolean;
      search?: string;
    } = {},
  ) {
    // Verify access
    const analysis = await this.getConsistencyAnalysis(analysisId, userId);

    const where: any = {
      consistencyAnalysisId: analysisId,
    };

    if (filters.checkType) {
      where.checkType = filters.checkType;
    }

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.severity) {
      where.severity = filters.severity;
    }

    if (filters.isConfirmed !== undefined) {
      where.isConfirmed = filters.isConfirmed;
    }

    if (filters.search) {
      where.OR = [
        { sourceText: { contains: filters.search, mode: 'insensitive' } },
        { targetText: { contains: filters.search, mode: 'insensitive' } },
        { description: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const checks = await this.prisma.crossFileConsistencyCheck.findMany({
      where,
      include: {
        reviewedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: [
        { severity: 'asc' }, // error first, then warning, then info
        { createdAt: 'desc' },
      ],
    });

    return checks.map((c) => decryptConsistencyCheck(c, userId));
  }

  /**
   * Update check status
   */
  async updateCheckStatus(
    checkId: string,
    userId: string,
    dto: UpdateCheckStatusDto,
  ) {
    const check = await this.prisma.crossFileConsistencyCheck.findUnique({
      where: { id: checkId },
      include: {
        consistencyAnalysis: {
          include: {
            project: true,
          },
        },
      },
    });

    if (!check) {
      throw new NotFoundException('Check not found');
    }

    await assertProjectOwnership(
      this.prisma,
      check.consistencyAnalysis.project.id,
      userId,
    );

    const updateData: any = {
      updatedAt: new Date(),
    };

    if (dto.status) {
      updateData.status = dto.status;
      updateData.reviewedById = userId;
      updateData.reviewedAt = new Date();
    }

    if (dto.isConfirmed !== undefined) {
      updateData.isConfirmed = dto.isConfirmed;
      if (!check.reviewedById) {
        updateData.reviewedById = userId;
        updateData.reviewedAt = new Date();
      }
    }

    if (dto.comment) {
      const comments = (check.comments as any[]) || [];
      comments.push({
        id: Math.random().toString(36).substr(2, 9),
        userId,
        content: dto.comment,
        createdAt: new Date().toISOString(),
      });
      updateData.comments = comments;
    }

    const updated = await this.prisma.crossFileConsistencyCheck.update({
      where: { id: checkId },
      data: updateData,
      include: {
        reviewedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    return decryptConsistencyCheck(updated, userId);
  }

  /**
   * Confirm/unconfirm many checks at once.
   *
   * Mirrors the single-check isConfirmed path so a bulk-confirmed row is
   * indistinguishable from an individually confirmed one: only isConfirmed
   * and the reviewer stamp change, `status` is left alone. updateMany can't
   * apply per-row conditions, so the reviewer stamp is always set to whoever
   * performed this action (rather than preserving an earlier reviewer).
   */
  async bulkUpdateCheckConfirmation(
    checkIds: string[],
    userId: string,
    isConfirmed: boolean,
  ): Promise<{ count: number }> {
    // updateMany bypasses the per-row lookup the single-check path relies on
    // for authorisation, so ownership has to be asserted up front — otherwise
    // any caller could confirm another user's checks by posting their ids.
    const checks = await this.prisma.crossFileConsistencyCheck.findMany({
      where: { id: { in: checkIds } },
      select: {
        consistencyAnalysis: { select: { projectId: true } },
      },
    });
    const projectIds = [
      ...new Set(checks.map((c) => c.consistencyAnalysis.projectId)),
    ];
    for (const projectId of projectIds) {
      await assertProjectOwnership(this.prisma, projectId, userId);
    }

    const result = await this.prisma.crossFileConsistencyCheck.updateMany({
      where: { id: { in: checkIds } },
      data: {
        isConfirmed,
        reviewedById: userId,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      },
    });

    return { count: result.count };
  }

  /**
   * Get statistics for a consistency analysis
   */
  async getStatistics(analysisId: string, userId: string) {
    await this.getConsistencyAnalysis(analysisId, userId);

    const checks = await this.prisma.crossFileConsistencyCheck.findMany({
      where: { consistencyAnalysisId: analysisId },
    });

    const bySeverity = {
      error: checks.filter((c) => c.severity === 'error').length,
      warning: checks.filter((c) => c.severity === 'warning').length,
      info: checks.filter((c) => c.severity === 'info').length,
    };

    const byStatus = {
      pending: checks.filter((c) => c.status === 'pending').length,
      reviewed: checks.filter((c) => c.status === 'reviewed').length,
      ignored: checks.filter((c) => c.status === 'ignored').length,
      false_positive: checks.filter((c) => c.status === 'false_positive')
        .length,
    };

    const byCheckType = {
      cross_file_target_inconsistency: checks.filter(
        (c) =>
          c.checkType === CrossFileCheckType.CROSS_FILE_TARGET_INCONSISTENCY,
      ).length,
      terms_list_violation: checks.filter(
        (c) => c.checkType === CrossFileCheckType.TERMS_LIST_VIOLATION,
      ).length,
      cross_file_source_inconsistency: checks.filter(
        (c) =>
          c.checkType === CrossFileCheckType.CROSS_FILE_SOURCE_INCONSISTENCY,
      ).length,
    };

    return {
      total: checks.length,
      confirmed: checks.filter((c) => c.isConfirmed).length,
      unconfirmed: checks.filter((c) => !c.isConfirmed).length,
      bySeverity,
      byStatus,
      byCheckType,
    };
  }
}
