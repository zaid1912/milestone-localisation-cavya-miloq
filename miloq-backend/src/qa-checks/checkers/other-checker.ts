import { CheckCategory } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';
import { TextAnalyzer } from '../utils/text-analyzer';

/**
 * Checker for URLs and other miscellaneous checks
 */
export class OtherChecker extends BaseChecker {
  protected checkCategory: CheckCategory = 'OTHER';
  protected checkName = 'OtherChecker';

  async check(segments: SegmentData[]): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    for (const segment of segments) {
      // Check 1: URL mismatch
      const sourceUrls = TextAnalyzer.extractURLs(segment.sourceText);
      const targetUrls = TextAnalyzer.extractURLs(segment.targetText);

      if (sourceUrls.length !== targetUrls.length) {
        results.push(
          this.createCheckResult(
            segment,
            'url_count_mismatch',
            `URL count differs: source has ${sourceUrls.length} URL(s), target has ${targetUrls.length} URL(s)`,
            'warning',
            {
              expectedValue: sourceUrls.map((u) => u.value).join(', '),
              actualValue: targetUrls.map((u) => u.value).join(', '),
              context: {
                sourceUrls: sourceUrls.map((u) => u.value),
                targetUrls: targetUrls.map((u) => u.value),
              },
            },
          ),
        );
      } else if (sourceUrls.length > 0) {
        // Check if URLs match
        const sourceUrlValues = sourceUrls.map((u) => u.value).sort();
        const targetUrlValues = targetUrls.map((u) => u.value).sort();

        if (
          JSON.stringify(sourceUrlValues) !== JSON.stringify(targetUrlValues)
        ) {
          results.push(
            this.createCheckResult(
              segment,
              'url_value_mismatch',
              'URLs in source and target do not match',
              'warning',
              {
                expectedValue: sourceUrlValues.join(', '),
                actualValue: targetUrlValues.join(', '),
                context: {
                  sourceUrls: sourceUrlValues,
                  targetUrls: targetUrlValues,
                },
              },
            ),
          );
        }
      }
    }

    return results;
  }
}
