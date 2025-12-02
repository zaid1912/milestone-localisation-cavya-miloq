import { CheckCategory } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';
import { TextAnalyzer } from '../utils/text-analyzer';

/**
 * Checker for URLs, phone numbers, and other miscellaneous checks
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
              expectedValue: sourceUrls.map(u => u.value).join(', '),
              actualValue: targetUrls.map(u => u.value).join(', '),
              context: {
                sourceUrls: sourceUrls.map(u => u.value),
                targetUrls: targetUrls.map(u => u.value),
              },
            }
          )
        );
      } else if (sourceUrls.length > 0) {
        // Check if URLs match
        const sourceUrlValues = sourceUrls.map(u => u.value).sort();
        const targetUrlValues = targetUrls.map(u => u.value).sort();

        if (JSON.stringify(sourceUrlValues) !== JSON.stringify(targetUrlValues)) {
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
              }
            )
          );
        }
      }

      // Check 2: Phone number mismatch
      // Extract all phone-like number sequences from both texts
      const sourcePhoneNumbers = this.extractAllPhoneNumbers(segment.sourceText);
      const targetPhoneNumbers = this.extractAllPhoneNumbers(segment.targetText);

      // Normalize phone numbers (keep only digits)
      const normalizePhone = (phone: string) => phone.replace(/\D/g, '');
      const sourceNormalized = sourcePhoneNumbers.map(normalizePhone).sort();
      const targetNormalized = targetPhoneNumbers.map(normalizePhone).sort();

      // Only flag if there are phone numbers and they don't match after normalization
      if (sourceNormalized.length > 0 && targetNormalized.length > 0) {
        if (JSON.stringify(sourceNormalized) !== JSON.stringify(targetNormalized)) {
          results.push(
            this.createCheckResult(
              segment,
              'phone_value_mismatch',
              'Phone numbers in source and target do not match',
              'warning',
              {
                expectedValue: sourcePhoneNumbers.join(', '),
                actualValue: targetPhoneNumbers.join(', '),
                context: {
                  sourcePhones: sourceNormalized,
                  targetPhones: targetNormalized,
                },
              }
            )
          );
        }
      } else if (sourceNormalized.length !== targetNormalized.length) {
        results.push(
          this.createCheckResult(
            segment,
            'phone_count_mismatch',
            `Phone number count differs: source has ${sourceNormalized.length}, target has ${targetNormalized.length}`,
            'warning',
            {
              expectedValue: sourcePhoneNumbers.join(', '),
              actualValue: targetPhoneNumbers.join(', '),
              context: {
                sourcePhones: sourceNormalized,
                targetPhones: targetNormalized,
              },
            }
          )
        );
      }
    }

    return results;
  }

  /**
   * Extract phone numbers using a simpler, more reliable pattern
   * Looks for sequences like: +XX XXX XXXXXXX or similar phone-like patterns
   */
  private extractAllPhoneNumbers(text: string): string[] {
    const phoneNumbers: string[] = [];

    // Pattern 1: International format starting with + (e.g., +49 211 90981888)
    const internationalPattern = /\+\d+(?:[\s.-]\d+)+/g;
    let match;

    while ((match = internationalPattern.exec(text)) !== null) {
      phoneNumbers.push(match[0]);
    }

    // Reset regex
    internationalPattern.lastIndex = 0;

    // Pattern 2: Local formats (e.g., 0211 90981888, (123) 456-7890)
    // Only match if not already part of an international number
    const localPattern = /(?:^|[^\d+])(\(?\d{3,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{4,})(?:[^\d]|$)/g;

    while ((match = localPattern.exec(text)) !== null) {
      const phone = match[1];
      // Check if this overlaps with any international number we already found
      const alreadyFound = phoneNumbers.some(existing =>
        text.indexOf(existing) <= match.index &&
        match.index < text.indexOf(existing) + existing.length
      );

      if (!alreadyFound) {
        phoneNumbers.push(phone);
      }
    }

    return phoneNumbers;
  }
}
