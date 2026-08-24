import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { SupabaseService } from '../supabase/supabase.service';
import { FileValidationService } from '../files/file-validation.service';
import { v4 as uuidv4 } from 'uuid';
import {
  CheckResult,
  SegmentData,
} from '../qa-checks/types/check-result.interface';
import { BaseChecker } from '../qa-checks/checkers/base-checker';
import { TagChecker } from '../qa-checks/checkers/tag-checker';
import { NumberChecker } from '../qa-checks/checkers/number-checker';
import { PunctuationChecker } from '../qa-checks/checkers/punctuation-checker';
import { ConsistencyChecker } from '../qa-checks/checkers/consistency-checker';
import { OtherChecker } from '../qa-checks/checkers/other-checker';
import { FormattingChecker } from '../qa-checks/checkers/formatting-checker';
import { TerminologyChecker } from '../qa-checks/checkers/terminology-checker';
import { TranslationMemoryChecker } from '../qa-checks/checkers/translation-memory-checker';
import {
  CreateFileBasedCheckRunDto,
  FileBasedCheckStatsDto,
  PaginatedFileBasedChecksDto,
} from './dto/file-based-check.dto';
import { assertProjectOwnership } from '../common/access/project-access.util';
import {
  encryptFileBasedCheck,
  decryptFileBasedCheck,
  encryptComment,
  decryptComment,
  decryptProject,
} from '../common/crypto/crypto-records';

/** Page size used when a caller does not ask for one. */
export const DEFAULT_CHECKS_PAGE_SIZE = 100;

/**
 * Upper bound on an explicitly requested page size.
 *
 * The Excel export asks for everything in one request, so this ceiling is what
 * decides whether a report is complete. It was 500, which silently truncated
 * every export of a run with more findings than that — the caller asked for
 * 10000 and got 500 back with no error.
 */
export const MAX_CHECKS_PAGE_SIZE = 5000;

@Injectable()
export class FileBasedChecksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supabaseService: SupabaseService,
    private readonly fileValidationService: FileValidationService,
  ) {}

  /**
   * Create and run a new file-based check run
   */
  async createCheckRun(
    projectId: string,
    userId: string,
    dto: CreateFileBasedCheckRunDto,
  ) {
    await assertProjectOwnership(this.prisma, projectId, userId);

    console.log(`[FileBasedChecks] Starting check run: ${dto.runName}`);

    const files = await this.prisma.file.findMany({
      where: {
        id: { in: dto.selectedFileIds },
        projectId,
        type: { in: ['xliff', 'csv'] },
      },
    });

    if (files.length !== dto.selectedFileIds.length) {
      throw new NotFoundException(
        'One or more selected files not found or are not source files (XLIFF or CSV)',
      );
    }

    // Create check run record
    const checkRun = await this.prisma.file_based_check_runs.create({
      data: {
        id: uuidv4(),
        project_id: projectId,
        user_id: userId,
        run_name: dto.runName,
        selected_file_ids: dto.selectedFileIds,
        term_list_file_id: dto.termListFileId || null,
        selected_categories: dto.selectedCategories || [],
        selected_check_types: dto.selectedCheckTypes,
        status: 'processing',
      },
    });

    // Run checks asynchronously
    this.runChecksAsync(
      checkRun.id,
      userId,
      files,
      dto.selectedCheckTypes,
      dto.termListFileId,
      dto.selectedCategories,
    ).catch((error) => {
      console.error(
        `[FileBasedChecks] Error running checks for ${checkRun.id}:`,
        error,
      );
      this.prisma.file_based_check_runs.update({
        where: { id: checkRun.id },
        data: { status: 'failed' },
      });
    });

    return checkRun;
  }

  /**
   * Run checks on files asynchronously
   */
  private async runChecksAsync(
    checkRunId: string,
    userId: string,
    files: any[],
    selectedCheckTypes: string[],
    termListFileId?: string,
    selectedCategories?: string[],
  ) {
    console.log(
      `[FileBasedChecks] Running checks for run ${checkRunId} on ${files.length} files`,
    );

    try {
      // All files in a check run belong to the same project. Fetch the project
      // once so we can read its source/target language for any CSV files
      // encountered below (CSV parser needs languages passed in — they're set
      // on the Project row at upload time).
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

      let termList: Array<{ source: string; target: string }> | null = null;

      // Load term list if provided
      if (termListFileId) {
        const termListFile = await this.prisma.file.findUnique({
          where: { id: termListFileId },
        });

        if (termListFile) {
          try {
            console.log(
              `[FileBasedChecks] Loading term list: ${termListFile.fileName}`,
            );
            const termListBuffer =
              await this.supabaseService.downloadFileAsBuffer(
                termListFile.fileUrl,
              );
            const xlsxValidation =
              this.fileValidationService.validateXLSXContent(termListBuffer);

            if (xlsxValidation.isValid) {
              // Prefer JSON data for better UTF-8 support (non-ASCII characters like Hindi)
              if (xlsxValidation.jsonData) {
                termList = this.fileValidationService.parseTermListFromJSON(
                  xlsxValidation.jsonData,
                );
                console.log(
                  `[FileBasedChecks] Loaded ${termList.length} terms from term list (JSON method)`,
                );
              } else if (xlsxValidation.csvContent) {
                // Fallback to CSV parsing
                termList = this.fileValidationService.parseTermListToJSON(
                  xlsxValidation.csvContent,
                );
                console.log(
                  `[FileBasedChecks] Loaded ${termList.length} terms from term list (CSV fallback)`,
                );
              }

              // Debug: Log first few terms to verify encoding
              if (termList && termList.length > 0) {
                console.log(
                  `[FileBasedChecks] Sample terms:`,
                  termList.slice(0, 3).map((t) => `${t.source} -> ${t.target}`),
                );
              }
            }
          } catch (error) {
            console.error('[FileBasedChecks] Error loading term list:', error);
          }
        }
      }

      const allCheckResults: Array<CheckResult & { fileId: string }> = [];

      // Process each file
      for (const file of files) {
        console.log(`[FileBasedChecks] Processing file: ${file.fileName}`);

        // Download source file and parse into ParsedXliffData.

        const sourceContent = await this.supabaseService.downloadFileAsString(
          file.fileUrl,
        );

        let parsedData: ReturnType<
          typeof this.fileValidationService.parseXLIFFContent
        >;
        if (file.type === 'csv') {
          const csvSourceLang = projectForLanguages?.sourceLanguage;
          const csvTargetLang = projectForLanguages?.targetLanguage;
          if (!csvSourceLang || !csvTargetLang) {
            console.warn(
              `[FileBasedChecks] CSV file ${file.fileName} requires sourceLanguage and targetLanguage on the project. Skipping.`,
            );
            continue;
          }
          parsedData = this.fileValidationService.parseCSVForBilingual(
            sourceContent,
            csvSourceLang,
            csvTargetLang,
          );
        } else {
          parsedData =
            this.fileValidationService.parseXLIFFContent(sourceContent);
        }

        if (!parsedData.segments || parsedData.segments.length === 0) {
          console.warn(
            `[FileBasedChecks] No segments found in file: ${file.fileName}`,
          );
          continue;
        }

        console.log(
          `[FileBasedChecks] Found ${parsedData.segments.length} segments in ${file.fileName}`,
        );

        // Convert to SegmentData format with sequential order
        const segments: SegmentData[] = parsedData.segments.map(
          (seg, index) => ({
            segmentId: seg.segmentId,
            segmentOrder: index + 1,
            sourceText: seg.sourceText,
            targetText: seg.targetText,
            targetLanguage: parsedData.targetLanguage || undefined,
          }),
        );

        // Build checkers based on selected categories
        const checkers = this.buildCheckers(selectedCategories, termList);

        // Run all checkers
        for (const checker of checkers) {
          console.log(
            `[FileBasedChecks] Running ${checker.constructor.name} on ${file.fileName}`,
          );
          const results = await checker.check(segments);

          // Filter by selected check types (now required, at least one must be selected)
          const filteredResults = results.filter((r) =>
            selectedCheckTypes.includes(r.checkType),
          );

          // Add fileId to each result
          filteredResults.forEach((result) => {
            allCheckResults.push({
              ...result,
              fileId: file.id,
            });
          });

          console.log(
            `[FileBasedChecks] ${checker.constructor.name} found ${filteredResults.length} issues in ${file.fileName}`,
          );
        }
      }

      console.log(
        `[FileBasedChecks] Total checks found: ${allCheckResults.length}`,
      );

      // Save all checks to database
      if (allCheckResults.length > 0) {
        const checksToInsert = allCheckResults.map((result) => ({
          id: uuidv4(),
          check_run_id: checkRunId,
          file_id: result.fileId,
          segment_id: result.segmentId,
          segment_order: result.segmentOrder,
          check_category: result.checkCategory,
          check_type: result.checkType,
          severity: result.severity,
          description: result.description,
          source_text: result.sourceText,
          target_text: result.targetText,
          expected_value: result.expectedValue,
          actual_value: result.actualValue,
          position: result.position,
          context: result.context as any,
          status: 'pending',
        }));

        await this.prisma.file_based_qa_checks.createMany({
          data: checksToInsert.map((c) => encryptFileBasedCheck(c, userId)),
        });
      }

      // Update check run status
      await this.prisma.file_based_check_runs.update({
        where: { id: checkRunId },
        data: {
          status: 'completed',
          total_checks_found: allCheckResults.length,
        },
      });

      console.log(
        `[FileBasedChecks] Check run ${checkRunId} completed successfully`,
      );
    } catch (error) {
      console.error(`[FileBasedChecks] Error in runChecksAsync:`, error);
      throw error;
    }
  }

  /**
   * Build checkers based on selected categories
   */
  private buildCheckers(
    selectedCategories: string[] | undefined,
    termList: Array<{ source: string; target: string }> | null,
  ): BaseChecker[] {
    const checkers: BaseChecker[] = [];

    const shouldRunCategory = (category: string): boolean => {
      return (
        !selectedCategories ||
        selectedCategories.length === 0 ||
        selectedCategories.includes(category)
      );
    };

    if (shouldRunCategory('TAGS')) {
      checkers.push(new TagChecker());
    }

    if (shouldRunCategory('DATES_NUMBERS')) {
      checkers.push(new NumberChecker());
    }

    if (shouldRunCategory('PUNCTUATION')) {
      checkers.push(new PunctuationChecker());
    }

    if (shouldRunCategory('CONSISTENCY')) {
      checkers.push(new ConsistencyChecker());
    }

    if (shouldRunCategory('TRANSLATION_MEMORY')) {
      checkers.push(new TranslationMemoryChecker());
    }

    if (shouldRunCategory('OTHER')) {
      checkers.push(new OtherChecker());
    }

    if (shouldRunCategory('FORMATTING')) {
      checkers.push(new FormattingChecker());
    }

    if (shouldRunCategory('TERMINOLOGY') && termList && termList.length > 0) {
      checkers.push(new TerminologyChecker(termList));
    }

    return checkers;
  }

  /**
   * Transform snake_case to camelCase for check runs
   */
  private transformCheckRun(run: any) {
    return {
      id: run.id,
      projectId: run.project_id,
      userId: run.user_id,
      runName: run.run_name,
      selectedFileIds: run.selected_file_ids,
      termListFileId: run.term_list_file_id,
      selectedCategories: run.selected_categories,
      selectedCheckTypes: run.selected_check_types,
      status: run.status,
      totalChecksFound: run.total_checks_found,
      createdAt: run.created_at,
      updatedAt: run.updated_at,
    };
  }

  private transformComment(comment: any) {
    return {
      id: comment.id,
      checkId: comment.check_id,
      userId: comment.user_id,
      content: comment.content,
      createdAt: comment.created_at,
      updatedAt: comment.updated_at,
    };
  }

  /**
   * Transform snake_case to camelCase for checks
   */
  private transformCheck(check: any) {
    return {
      id: check.id,
      checkRunId: check.check_run_id,
      fileId: check.file_id,
      segmentId: check.segment_id,
      segmentOrder: check.segment_order,
      checkCategory: check.check_category,
      checkType: check.check_type,
      severity: check.severity,
      description: check.description,
      sourceText: check.source_text,
      targetText: check.target_text,
      expectedValue: check.expected_value,
      actualValue: check.actual_value,
      position: check.position,
      context: check.context,
      status: check.status,
      isConfirmed: check.is_confirmed,
      reviewedBy: check.reviewed_by,
      reviewedAt: check.reviewed_at,
      createdAt: check.created_at,
      updatedAt: check.updated_at,
      file_based_check_comments: check.file_based_check_comments
        ? check.file_based_check_comments.map((c: any) =>
            this.transformComment(c),
          )
        : check.file_based_check_comments,
      files: check.files,
    };
  }

  /**
   * Get all check runs for a project
   */
  async getCheckRunsByProject(projectId: string, userId: string) {
    await assertProjectOwnership(this.prisma, projectId, userId);

    const runs = await this.prisma.file_based_check_runs.findMany({
      where: { project_id: projectId },
      orderBy: { created_at: 'desc' },
    });

    // Get unconfirmed counts for each run
    const runsWithUnconfirmedCount = await Promise.all(
      runs.map(async (run) => {
        const unconfirmedCount = await this.prisma.file_based_qa_checks.count({
          where: {
            check_run_id: run.id,
            is_confirmed: false,
          },
        });
        return {
          ...this.transformCheckRun(run),
          unconfirmedCount,
        };
      }),
    );

    return runsWithUnconfirmedCount;
  }

  /**
   * Get a specific check run by ID
   */
  async getCheckRunById(checkRunId: string, userId: string) {
    const checkRun = await this.prisma.file_based_check_runs.findFirst({
      where: { id: checkRunId },
      select: { project_id: true },
    });

    if (!checkRun) {
      throw new NotFoundException('Check run not found');
    }
    await assertProjectOwnership(this.prisma, checkRun.project_id, userId);

    const run = await this.prisma.file_based_check_runs.findUnique({
      where: { id: checkRunId },
    });

    return this.transformCheckRun(run!);
  }

  /**
   * Get all checks for a check run
   */
  async getChecksByRunId(
    checkRunId: string,
    userId: string,
    filters?: {
      category?: string;
      checkType?: string;
      severity?: string;
      status?: string;
      fileId?: string;
      search?: string;
      isConfirmed?: boolean;
      grouped?: boolean;
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedFileBasedChecksDto> {
    const run = await this.prisma.file_based_check_runs.findFirst({
      where: { id: checkRunId },
      select: { project_id: true, user_id: true },
    });
    if (!run) throw new NotFoundException('Check run not found');
    await assertProjectOwnership(this.prisma, run.project_id, userId);

    const ownerId = run.user_id;

    const page = filters?.page && filters.page > 0 ? filters.page : 1;
    const limit =
      filters?.limit && filters.limit > 0
        ? Math.min(filters.limit, MAX_CHECKS_PAGE_SIZE)
        : DEFAULT_CHECKS_PAGE_SIZE;
    const skip = (page - 1) * limit;

    const where: any = { check_run_id: checkRunId };

    if (filters?.category) {
      where.check_category = filters.category;
    }
    if (filters?.checkType) {
      where.check_type = filters.checkType;
    }
    if (filters?.severity) {
      where.severity = filters.severity;
    }
    if (filters?.status) {
      where.status = filters.status;
    }
    if (filters?.fileId) {
      where.file_id = filters.fileId;
    }
    if (filters?.isConfirmed !== undefined) {
      where.is_confirmed = filters.isConfirmed;
    }
    if (filters?.search) {
      const term = filters.search;
      where.OR = [
        { description: { contains: term, mode: 'insensitive' } },
        { source_text: { contains: term, mode: 'insensitive' } },
        { target_text: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [checks, total] = await Promise.all([
      this.prisma.file_based_qa_checks.findMany({
        where,
        include: {
          file_based_check_comments: {
            orderBy: { created_at: 'desc' },
          },
          files: {
            select: {
              id: true,
              fileName: true,
            },
          },
        },
        // Grouping is assembled client-side from consecutive rows, and this
        // list is paginated, so every member of a group has to land together
        // inside one page. Ordering by the group key components first
        // guarantees contiguity; without it a group would be split across
        // page boundaries and could not be reassembled.
        orderBy: filters?.grouped
          ? [
              { check_type: 'asc' },
              { expected_value: 'asc' },
              { description: 'asc' },
              { files: { fileName: 'asc' } },
              { segment_order: 'asc' },
            ]
          : [{ files: { fileName: 'asc' } }, { segment_order: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.file_based_qa_checks.count({ where }),
    ]);

    const decryptedChecks = checks.map((check) => {
      const decrypted = decryptFileBasedCheck(check, ownerId);
      if (decrypted.file_based_check_comments) {
        decrypted.file_based_check_comments =
          decrypted.file_based_check_comments.map((c: any) =>
            decryptComment(c, ownerId),
          );
      }
      return this.transformCheck(decrypted);
    });

    return {
      data: decryptedChecks,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get check statistics for a check run
   */
  async getCheckStats(
    checkRunId: string,
    userId: string,
  ): Promise<FileBasedCheckStatsDto> {
    const run = await this.prisma.file_based_check_runs.findFirst({
      where: { id: checkRunId },
      select: { project_id: true },
    });
    if (!run) throw new NotFoundException('Check run not found');
    await assertProjectOwnership(this.prisma, run.project_id, userId);

    const checks = await this.prisma.file_based_qa_checks.findMany({
      where: { check_run_id: checkRunId },
      include: {
        files: {
          select: {
            id: true,
            fileName: true,
          },
        },
      },
    });

    const byCategory: Record<string, number> = {};
    const bySeverity: Record<string, number> = {
      error: 0,
      warning: 0,
      info: 0,
    };
    const byStatus: Record<string, number> = {
      pending: 0,
      reviewed: 0,
      ignored: 0,
      false_positive: 0,
    };
    const byFileMap: Map<string, { fileName: string; count: number }> =
      new Map();

    for (const check of checks) {
      // By category
      byCategory[check.check_category] =
        (byCategory[check.check_category] || 0) + 1;

      // By severity
      bySeverity[check.severity] = (bySeverity[check.severity] || 0) + 1;

      // By status
      byStatus[check.status] = (byStatus[check.status] || 0) + 1;

      // By file
      const fileId = check.file_id;
      if (byFileMap.has(fileId)) {
        byFileMap.get(fileId)!.count++;
      } else {
        byFileMap.set(fileId, {
          fileName: check.files?.fileName || 'Unknown',
          count: 1,
        });
      }
    }

    const byFile = Array.from(byFileMap.entries()).map(([fileId, data]) => ({
      fileId,
      fileName: data.fileName,
      count: data.count,
    }));

    return {
      total: checks.length,
      byCategory,
      bySeverity,
      byStatus,
      byFile,
    };
  }

  /**
   * Get a single check by ID
   */
  async getCheckById(checkId: string, userId: string) {
    const checkMeta = await this.prisma.file_based_qa_checks.findFirst({
      where: { id: checkId },
      select: {
        file_based_check_runs: { select: { project_id: true, user_id: true } },
      },
    });
    if (!checkMeta) throw new NotFoundException('Check not found');
    await assertProjectOwnership(
      this.prisma,
      checkMeta.file_based_check_runs.project_id,
      userId,
    );
    const ownerId = checkMeta.file_based_check_runs.user_id;

    const check = await this.prisma.file_based_qa_checks.findUnique({
      where: { id: checkId },
      include: {
        file_based_check_comments: {
          orderBy: { created_at: 'desc' },
        },
        files: {
          select: {
            id: true,
            fileName: true,
          },
        },
      },
    });

    if (!check) {
      throw new NotFoundException('Check not found');
    }

    const decrypted = decryptFileBasedCheck(check, ownerId);
    if (decrypted.file_based_check_comments) {
      decrypted.file_based_check_comments =
        decrypted.file_based_check_comments.map((c: any) =>
          decryptComment(c, ownerId),
        );
    }

    return this.transformCheck(decrypted);
  }

  /**
   * Update check confirmation status
   */
  async updateCheckConfirmation(
    checkId: string,
    isConfirmed: boolean,
    userId: string,
  ) {
    const checkMeta = await this.prisma.file_based_qa_checks.findFirst({
      where: { id: checkId },
      select: { file_based_check_runs: { select: { project_id: true } } },
    });
    if (!checkMeta) throw new NotFoundException('Check not found');
    await assertProjectOwnership(
      this.prisma,
      checkMeta.file_based_check_runs.project_id,
      userId,
    );

    const check = await this.prisma.file_based_qa_checks.findUnique({
      where: { id: checkId },
    });

    if (!check) {
      throw new NotFoundException('Check not found');
    }

    const updated = await this.prisma.file_based_qa_checks.update({
      where: { id: checkId },
      data: {
        is_confirmed: isConfirmed,
        status: isConfirmed ? 'reviewed' : check.status,
        reviewed_by: isConfirmed ? userId : null,
        reviewed_at: isConfirmed ? new Date() : null,
      },
    });
    return this.transformCheck(updated);
  }

  /**
   * Bulk update check confirmation status
   */
  async bulkUpdateCheckConfirmation(
    checkIds: string[],
    isConfirmed: boolean,
    userId: string,
  ) {
    // Verify all checks belong to projects owned by the caller
    for (const checkId of checkIds) {
      const checkMeta = await this.prisma.file_based_qa_checks.findFirst({
        where: { id: checkId },
        select: { file_based_check_runs: { select: { project_id: true } } },
      });
      if (!checkMeta) throw new NotFoundException('Check not found');
      await assertProjectOwnership(
        this.prisma,
        checkMeta.file_based_check_runs.project_id,
        userId,
      );
    }

    return this.prisma.file_based_qa_checks.updateMany({
      where: {
        id: { in: checkIds },
      },
      data: {
        is_confirmed: isConfirmed,
        status: isConfirmed ? 'reviewed' : 'pending',
        reviewed_by: isConfirmed ? userId : null,
        reviewed_at: isConfirmed ? new Date() : null,
      },
    });
  }

  /**
   * Update check status
   */
  async updateCheckStatus(checkId: string, status: string, userId: string) {
    const checkMeta = await this.prisma.file_based_qa_checks.findFirst({
      where: { id: checkId },
      select: { file_based_check_runs: { select: { project_id: true } } },
    });
    if (!checkMeta) throw new NotFoundException('Check not found');
    await assertProjectOwnership(
      this.prisma,
      checkMeta.file_based_check_runs.project_id,
      userId,
    );

    const check = await this.prisma.file_based_qa_checks.findUnique({
      where: { id: checkId },
    });

    if (!check) {
      throw new NotFoundException('Check not found');
    }

    const updated = await this.prisma.file_based_qa_checks.update({
      where: { id: checkId },
      data: { status },
    });
    return this.transformCheck(updated);
  }

  /**
   * Add a comment to a check
   */
  async addCheckComment(checkId: string, userId: string, content: string) {
    const checkMeta = await this.prisma.file_based_qa_checks.findFirst({
      where: { id: checkId },
      select: {
        file_based_check_runs: { select: { project_id: true, user_id: true } },
      },
    });
    if (!checkMeta) throw new NotFoundException('Check not found');
    await assertProjectOwnership(
      this.prisma,
      checkMeta.file_based_check_runs.project_id,
      userId,
    );

    // Both read paths decrypt with the run owner's id, so the write has to use
    // the same key. Encrypting with the commenter's id instead meant a comment
    // left by anyone other than the owner could never be read back.
    const ownerId = checkMeta.file_based_check_runs.user_id;

    const created = await this.prisma.file_based_check_comments.create({
      data: encryptComment(
        {
          id: uuidv4(),
          check_id: checkId,
          user_id: userId,
          content,
        },
        ownerId,
      ),
    });

    // create() echoes back what was written — i.e. the ciphertext — so the
    // caller has to be handed the readable version.
    return this.transformComment(decryptComment(created, ownerId));
  }

  /**
   * Get comments for a check
   */
  async getCheckComments(checkId: string, userId: string) {
    const checkMeta = await this.prisma.file_based_qa_checks.findFirst({
      where: { id: checkId },
      select: {
        file_based_check_runs: { select: { project_id: true, user_id: true } },
      },
    });
    if (!checkMeta) throw new NotFoundException('Check not found');
    await assertProjectOwnership(
      this.prisma,
      checkMeta.file_based_check_runs.project_id,
      userId,
    );
    const ownerId = checkMeta.file_based_check_runs.user_id;

    const comments = await this.prisma.file_based_check_comments.findMany({
      where: { check_id: checkId },
      orderBy: { created_at: 'desc' },
    });

    return comments.map((c) =>
      this.transformComment(decryptComment(c, ownerId)),
    );
  }

  /**
   * Delete a check comment
   */
  async deleteCheckComment(commentId: string, userId: string) {
    const comment = await this.prisma.file_based_check_comments.findFirst({
      where: { id: commentId },
      select: {
        user_id: true,
        file_based_qa_checks: {
          select: { file_based_check_runs: { select: { project_id: true } } },
        },
      },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    await assertProjectOwnership(
      this.prisma,
      comment.file_based_qa_checks.file_based_check_runs.project_id,
      userId,
    );

    // Only the comment author can delete their comment
    if (comment.user_id !== userId) {
      throw new ForbiddenException('You can only delete your own comments');
    }

    return this.prisma.file_based_check_comments.delete({
      where: { id: commentId },
    });
  }

  /**
   * Delete a check run and all its checks
   */
  async deleteCheckRun(checkRunId: string, userId: string) {
    const run = await this.prisma.file_based_check_runs.findFirst({
      where: { id: checkRunId },
      select: { project_id: true, user_id: true },
    });

    if (!run) {
      throw new NotFoundException('Check run not found');
    }

    await assertProjectOwnership(this.prisma, run.project_id, userId);

    // Only the creator can delete the check run
    if (run.user_id !== userId) {
      throw new ForbiddenException('You can only delete your own check runs');
    }

    return this.prisma.file_based_check_runs.delete({
      where: { id: checkRunId },
    });
  }
}
