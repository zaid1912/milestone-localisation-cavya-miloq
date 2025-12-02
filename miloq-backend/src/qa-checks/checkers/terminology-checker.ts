import { CheckCategory } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';

export interface TermEntry {
  source: string;
  target: string;
}

export class TerminologyChecker extends BaseChecker {
  protected checkCategory: CheckCategory = 'TERMINOLOGY';
  protected checkName = 'TerminologyChecker';

  private termList: TermEntry[];

  constructor(termList: TermEntry[]) {
    super();
    // Deduplicate term list to prevent duplicate checks
    const originalCount = termList.length;
    this.termList = this.deduplicateTermList(termList);
    const deduplicatedCount = this.termList.length;

    if (originalCount !== deduplicatedCount) {
      console.log(
        `TerminologyChecker: Removed ${originalCount - deduplicatedCount} duplicate term entries (${originalCount} → ${deduplicatedCount})`,
      );
    }
  }

  /**
   * Deduplicate term list entries
   * If the same source->target pair appears multiple times, keep only one
   */
  private deduplicateTermList(termList: TermEntry[]): TermEntry[] {
    const seen = new Map<string, TermEntry>();

    for (const term of termList) {
      const key = `${term.source.trim().toLowerCase()}|||${term.target.trim().toLowerCase()}`;
      if (!seen.has(key)) {
        seen.set(key, term);
      }
    }

    return Array.from(seen.values());
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async check(segments: SegmentData[]): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    // Skip if no term list provided
    if (!this.termList || this.termList.length === 0) {
      return results;
    }

    // Track checks already created for each segment to prevent duplicates
    const checksCreated = new Map<string, Set<string>>();

    // Check each segment
    for (const segment of segments) {
      const sourceText = segment.sourceText;
      const targetText = segment.targetText;

      // Initialize set for this segment if not exists
      if (!checksCreated.has(segment.segmentId)) {
        checksCreated.set(segment.segmentId, new Set<string>());
      }
      const segmentChecks = checksCreated.get(segment.segmentId)!;

      // Find all source terms that appear in the segment's source text
      for (const term of this.termList) {
        const sourceTerm = term.source.trim();
        const targetTerm = term.target.trim();

        // Skip empty terms
        if (!sourceTerm || !targetTerm) {
          continue;
        }

        // Create unique key for this check
        const checkKey = `${sourceTerm}|||${targetTerm}`;

        // Skip if we've already created a check for this term in this segment
        if (segmentChecks.has(checkKey)) {
          continue;
        }

        // Check if source term exists in source text (case-insensitive)
        if (this.containsTermCaseInsensitive(sourceText, sourceTerm)) {
          // Check if target term exists (case-insensitive)
          const targetTermFound = this.containsTermCaseInsensitive(
            targetText,
            targetTerm,
          );

          if (!targetTermFound) {
            // Term is completely missing
            const position = this.findTermPosition(sourceText, sourceTerm);

            results.push(
              this.createCheckResult(
                segment,
                'terminology_mismatch',
                `Source term "${sourceTerm}" found, but expected target term "${targetTerm}" is missing in translation`,
                'warning',
                {
                  expectedValue: targetTerm,
                  actualValue: targetText,
                  position: position >= 0 ? position : undefined,
                  context: {
                    sourceTerm,
                    targetTerm,
                    sourceTermFound: true,
                    targetTermFound: false,
                    issueType: 'missing',
                  },
                },
              ),
            );

            // Mark this check as created
            segmentChecks.add(checkKey);
          }
          // If target term is found (regardless of capitalization), no error is reported
        }
      }
    }

    return results;
  }

  /**
   * Check if text contains the term with case-insensitive matching
   * Returns true if term exists regardless of capitalization
   */
  private containsTermCaseInsensitive(text: string, term: string): boolean {
    // Escape special regex characters in the term
    const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // Use word boundaries with unicode support and case-insensitive flag
    const regex = new RegExp(
      `(^|\\s|[^\\w])${escapedTerm}($|\\s|[^\\w])`,
      'ui',
    );

    return regex.test(text);
  }

  /**
   * Find the position of a term in text (case-insensitive)
   * Returns the character position where the term starts
   */
  private findTermPosition(text: string, term: string): number {
    // Escape special regex characters in the term
    const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // Use word boundaries with unicode support and case-insensitive flag
    const regex = new RegExp(
      `(^|\\s|[^\\w])(${escapedTerm})($|\\s|[^\\w])`,
      'ui',
    );
    const match = regex.exec(text);

    if (!match) {
      return -1;
    }

    // Return position of the actual term (after the boundary character)
    return match.index + match[1].length;
  }
}
