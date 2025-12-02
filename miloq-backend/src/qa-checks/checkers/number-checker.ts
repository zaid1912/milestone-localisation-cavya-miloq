import { CheckCategory } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';
import { TextAnalyzer } from '../utils/text-analyzer';

export class NumberChecker extends BaseChecker {
  protected checkCategory: CheckCategory = 'DATES_NUMBERS';
  protected checkName = 'NumberChecker';

  async check(segments: SegmentData[]): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    for (const segment of segments) {
      // First, identify phone number regions to exclude from general number checks
      const sourcePhoneRegions = this.getPhoneNumberRegions(segment.sourceText);
      const targetPhoneRegions = this.getPhoneNumberRegions(segment.targetText);

      // Check 1: Number mismatch (excluding phone numbers)
      const allSourceNumbers = TextAnalyzer.extractNumbers(segment.sourceText);
      const allTargetNumbers = TextAnalyzer.extractNumbers(segment.targetText);

      // Filter out numbers that are part of phone numbers
      const sourceNumbers = this.filterOutPhoneNumbers(allSourceNumbers, sourcePhoneRegions);
      const targetNumbers = this.filterOutPhoneNumbers(allTargetNumbers, targetPhoneRegions);

      if (sourceNumbers.length !== targetNumbers.length) {
        results.push(
          this.createCheckResult(
            segment,
            'number_count_mismatch',
            `Number count differs: source has ${sourceNumbers.length} number(s), target has ${targetNumbers.length} number(s)`,
            'warning',
            {
              expectedValue: sourceNumbers.map(n => n.value).join(', '),
              actualValue: targetNumbers.map(n => n.value).join(', '),
              context: {
                sourceNumbers: sourceNumbers.map(n => n.value),
                targetNumbers: targetNumbers.map(n => n.value),
              },
            }
          )
        );
      } else if (sourceNumbers.length > 0) {
        // Check if numbers are the same (normalized)
        const sourceNums = sourceNumbers.map(n => this.normalizeNumber(n.value)).sort();
        const targetNums = targetNumbers.map(n => this.normalizeNumber(n.value)).sort();

        if (JSON.stringify(sourceNums) !== JSON.stringify(targetNums)) {
          results.push(
            this.createCheckResult(
              segment,
              'number_value_mismatch',
              'Numbers in source and target do not match',
              'warning',
              {
                expectedValue: sourceNumbers.map(n => n.value).join(', '),
                actualValue: targetNumbers.map(n => n.value).join(', '),
                context: {
                  sourceNumbers: sourceNumbers.map(n => n.value),
                  targetNumbers: targetNumbers.map(n => n.value),
                },
              }
            )
          );
        }
      }

      // Check 2: Date mismatch
      const sourceDates = TextAnalyzer.extractDates(segment.sourceText);
      const targetDates = TextAnalyzer.extractDates(segment.targetText);

      if (sourceDates.length !== targetDates.length) {
        results.push(
          this.createCheckResult(
            segment,
            'date_count_mismatch',
            `Date count differs: source has ${sourceDates.length} date(s), target has ${targetDates.length} date(s)`,
            'warning',
            {
              expectedValue: sourceDates.map(d => d.value).join(', '),
              actualValue: targetDates.map(d => d.value).join(', '),
              context: {
                sourceDates: sourceDates.map(d => d.value),
                targetDates: targetDates.map(d => d.value),
              },
            }
          )
        );
      }

      // Check 3: Alphanumeric code mismatch
      const sourceCodes = TextAnalyzer.extractAlphanumericCodes(segment.sourceText);
      const targetCodes = TextAnalyzer.extractAlphanumericCodes(segment.targetText);

      if (sourceCodes.length !== targetCodes.length) {
        results.push(
          this.createCheckResult(
            segment,
            'alphanumeric_mismatch',
            `Alphanumeric code count differs: source has ${sourceCodes.length} code(s), target has ${targetCodes.length} code(s)`,
            'warning',
            {
              expectedValue: sourceCodes.map(c => c.value).join(', '),
              actualValue: targetCodes.map(c => c.value).join(', '),
              context: {
                sourceCodes: sourceCodes.map(c => c.value),
                targetCodes: targetCodes.map(c => c.value),
              },
            }
          )
        );
      } else if (sourceCodes.length > 0) {
        // Check if codes match
        const sourceCodeValues = sourceCodes.map(c => c.value).sort();
        const targetCodeValues = targetCodes.map(c => c.value).sort();

        if (JSON.stringify(sourceCodeValues) !== JSON.stringify(targetCodeValues)) {
          results.push(
            this.createCheckResult(
              segment,
              'alphanumeric_value_mismatch',
              'Alphanumeric codes in source and target do not match',
              'warning',
              {
                expectedValue: sourceCodeValues.join(', '),
                actualValue: targetCodeValues.join(', '),
                context: {
                  sourceCodes: sourceCodeValues,
                  targetCodes: targetCodeValues,
                },
              }
            )
          );
        }
      }
    }

    return results;
  }

  /**
   * Normalize number for comparison (remove separators)
   */
  private normalizeNumber(num: string): string {
    // Remove thousand separators and normalize decimal separator
    return num.replace(/[,\s]/g, '').replace(/\./g, '.');
  }

  /**
   * Get phone number regions (start and end positions) in text
   */
  private getPhoneNumberRegions(text: string): Array<{ start: number; end: number }> {
    const regions: Array<{ start: number; end: number }> = [];

    // Pattern 1: International format starting with + (e.g., +49 211 90981888)
    const internationalPattern = /\+\d+(?:[\s.-]\d+)+/g;
    let match;

    while ((match = internationalPattern.exec(text)) !== null) {
      regions.push({
        start: match.index,
        end: match.index + match[0].length,
      });
    }

    return regions;
  }

  /**
   * Filter out numbers that are part of phone numbers
   */
  private filterOutPhoneNumbers(
    numbers: Array<{ value: string; position: number }>,
    phoneRegions: Array<{ start: number; end: number }>
  ): Array<{ value: string; position: number }> {
    return numbers.filter((num) => {
      // Check if this number is within any phone number region
      const isPartOfPhone = phoneRegions.some((region) => {
        const numStart = num.position;
        const numEnd = num.position + num.value.length;

        // Check if the number overlaps with the phone number region
        return numStart >= region.start && numEnd <= region.end;
      });

      return !isPartOfPhone;
    });
  }
}
