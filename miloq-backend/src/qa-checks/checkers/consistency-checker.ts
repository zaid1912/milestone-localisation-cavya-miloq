import { CheckCategory } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';
import { TextAnalyzer } from '../utils/text-analyzer';

export class ConsistencyChecker extends BaseChecker {
  protected checkCategory: CheckCategory = 'CONSISTENCY';
  protected checkName = 'ConsistencyChecker';

  async check(segments: SegmentData[]): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    // Check 1: Same source -> different targets (Inconsistency in Target)
    const sourceToTargets = new Map<
      string,
      Array<{ target: string; segments: SegmentData[] }>
    >();

    for (const segment of segments) {
      const sourceKey = segment.sourceText.trim().toLowerCase();
      if (!sourceKey) continue;

      if (!sourceToTargets.has(sourceKey)) {
        sourceToTargets.set(sourceKey, []);
      }

      const targets = sourceToTargets.get(sourceKey)!;
      const targetKey = segment.targetText.trim().toLowerCase();

      const existing = targets.find(
        (t) => t.target.toLowerCase() === targetKey,
      );
      if (existing) {
        existing.segments.push(segment);
      } else {
        targets.push({
          target: segment.targetText.trim(),
          segments: [segment],
        });
      }
    }

    // Report inconsistencies where same source has multiple different targets
    for (const [source, targets] of sourceToTargets.entries()) {
      if (targets.length > 1) {
        // Only report if there are at least 2 different translations
        const targetVariants = targets.map((t) => t.target).filter((t) => t);
        // Flattening groups the segments by variant, which reads as scrambled
        // ("#1, #3, #5 ... #2, #4, ...") in the reported segment list.
        const allAffectedSegments = targets
          .flatMap((t) => t.segments)
          .sort((a, b) => a.segmentOrder - b.segmentOrder);

        for (const targetInfo of targets) {
          for (const segment of targetInfo.segments) {
            const otherVariants = targetVariants.filter(
              (v) => v.toLowerCase() !== targetInfo.target.toLowerCase(),
            );

            if (otherVariants.length > 0) {
              // Get segment numbers for all affected segments
              const segmentNumbers = allAffectedSegments
                .map((s) => `#${s.segmentOrder}`)
                .join(', ');

              results.push(
                this.createCheckResult(
                  segment,
                  'inconsistency_in_target',
                  `Source text "${segment.sourceText}" has inconsistent translations. Current: "${targetInfo.target}", Other variants: ${otherVariants.map((v) => `"${v}"`).join(', ')}. Affected segments: ${segmentNumbers}`,
                  'warning',
                  {
                    expectedValue: targetInfo.target,
                    actualValue: otherVariants.join(' | '),
                    context: {
                      source: segment.sourceText,
                      allVariants: targetVariants,
                      affectedSegments: allAffectedSegments.map(
                        (s) => s.segmentId,
                      ),
                      affectedSegmentNumbers: allAffectedSegments.map(
                        (s) => s.segmentOrder,
                      ),
                    },
                  },
                ),
              );
            }
          }
        }
      }
    }

    // Check 2: Different sources -> same target (Inconsistency in Source)
    const targetToSources = new Map<
      string,
      Array<{ source: string; segments: SegmentData[] }>
    >();

    for (const segment of segments) {
      const targetKey = segment.targetText.trim().toLowerCase();
      if (!targetKey) continue;

      if (!targetToSources.has(targetKey)) {
        targetToSources.set(targetKey, []);
      }

      const sources = targetToSources.get(targetKey)!;
      const sourceKey = segment.sourceText.trim().toLowerCase();

      const existing = sources.find(
        (s) => s.source.toLowerCase() === sourceKey,
      );
      if (existing) {
        existing.segments.push(segment);
      } else {
        sources.push({
          source: segment.sourceText.trim(),
          segments: [segment],
        });
      }
    }

    // Report inconsistencies where same target has multiple different sources
    for (const [target, sources] of targetToSources.entries()) {
      if (sources.length > 1) {
        const sourceVariants = sources.map((s) => s.source).filter((s) => s);
        const allAffectedSegments = sources.flatMap((s) => s.segments);

        for (const sourceInfo of sources) {
          for (const segment of sourceInfo.segments) {
            const otherVariants = sourceVariants.filter(
              (v) => v.toLowerCase() !== sourceInfo.source.toLowerCase(),
            );

            if (otherVariants.length > 0) {
              // Get segment numbers for all affected segments
              const segmentNumbers = allAffectedSegments
                .map((s) => `#${s.segmentOrder}`)
                .join(', ');

              results.push(
                this.createCheckResult(
                  segment,
                  'inconsistency_in_source',
                  `Target text "${segment.targetText}" is used for different source texts. Current source: "${sourceInfo.source}", Other sources: ${otherVariants.map((v) => `"${v}"`).join(', ')}. Affected segments: ${segmentNumbers}`,
                  'info',
                  {
                    expectedValue: sourceInfo.source,
                    actualValue: otherVariants.join(' | '),
                    context: {
                      target: segment.targetText,
                      allSources: sourceVariants,
                      affectedSegments: allAffectedSegments.map(
                        (s) => s.segmentId,
                      ),
                      affectedSegmentNumbers: allAffectedSegments.map(
                        (s) => s.segmentOrder,
                      ),
                    },
                  },
                ),
              );
            }
          }
        }
      }
    }

    // Check 3: Source = Target (when they shouldn't be)
    for (const segment of segments) {
      const sourceNorm = segment.sourceText.trim();
      const targetNorm = segment.targetText.trim();

      if (sourceNorm && targetNorm && sourceNorm === targetNorm) {
        results.push(
          this.createCheckResult(
            segment,
            'source_equals_target',
            'Source and target are identical',
            'info',
            {
              actualValue: targetNorm,
              context: {
                text: sourceNorm,
              },
            },
          ),
        );
      }
    }

    // Check 4: Email mismatch
    for (const segment of segments) {
      const sourceEmails = TextAnalyzer.extractEmails(segment.sourceText);
      const targetEmails = TextAnalyzer.extractEmails(segment.targetText);

      if (sourceEmails.length !== targetEmails.length) {
        results.push(
          this.createCheckResult(
            segment,
            'email_mismatch',
            `Email count differs: source has ${sourceEmails.length}, target has ${targetEmails.length}`,
            'warning',
            {
              expectedValue: sourceEmails.map((e) => e.value).join(', '),
              actualValue: targetEmails.map((e) => e.value).join(', '),
              context: {
                sourceEmails: sourceEmails.map((e) => e.value),
                targetEmails: targetEmails.map((e) => e.value),
              },
            },
          ),
        );
      } else if (sourceEmails.length > 0) {
        const sourceEmailValues = sourceEmails.map((e) => e.value).sort();
        const targetEmailValues = targetEmails.map((e) => e.value).sort();

        if (
          JSON.stringify(sourceEmailValues) !==
          JSON.stringify(targetEmailValues)
        ) {
          results.push(
            this.createCheckResult(
              segment,
              'email_value_mismatch',
              'Email addresses in source and target do not match',
              'warning',
              {
                expectedValue: sourceEmailValues.join(', '),
                actualValue: targetEmailValues.join(', '),
                context: {
                  sourceEmails: sourceEmailValues,
                  targetEmails: targetEmailValues,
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
