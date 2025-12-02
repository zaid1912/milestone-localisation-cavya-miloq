import { CheckCategory } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';

/**
 * Learnt translation entry
 */
interface LearntTranslation {
  sourceText: string; // Original source text
  targetText: string; // Original target text
  normalizedSource: string; // Normalized (lowercase, trimmed) source
  normalizedTarget: string; // Normalized (lowercase, trimmed) target
  segmentId: string;
  segmentOrder: number;
}

/**
 * Translation Memory Checker
 *
 * This checker implements key term consistency checking based on "learnt translations".
 *
 * How it works:
 * 1. All complete segments (source + target) are stored as "learnt translations"
 * 2. For each segment, we check if any learnt source text appears within it (as a complete word sequence)
 * 3. If a learnt source is found, we verify the corresponding target translation is also present
 * 4. If the target translation is missing, we flag it as an inconsistency
 *
 * Key principles (from client requirements):
 * - ONLY full segments go into learnt translation (never partial segments or n-grams)
 * - We do NOT try to align parts of segments - we don't know which part of source maps to which part of target
 * - Matching is case-insensitive
 * - All words must appear in the same order for a match
 * - "click on complete" ≠ "click complete" (must be exact word sequence)
 */
export class TranslationMemoryChecker extends BaseChecker {
  protected checkCategory: CheckCategory = 'TRANSLATION_MEMORY';
  protected checkName = 'TranslationMemoryChecker';

  private learntTranslations: LearntTranslation[] = [];

  async check(segments: SegmentData[]): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    if (segments.length === 0) {
      return results;
    }

    console.log(
      `TranslationMemoryChecker: Processing ${segments.length} segments`,
    );

    // Phase 1: Build learnt translation memory from ALL complete segments
    this.buildLearntTranslations(segments);

    console.log(
      `TranslationMemoryChecker: Built learnt translations with ${this.learntTranslations.length} entries`,
    );

    // Phase 2: Check each segment for consistency
    for (const segment of segments) {
      const issues = this.checkSegmentConsistency(segment);
      results.push(...issues);
    }

    console.log(`TranslationMemoryChecker: Found ${results.length} issues`);

    return results;
  }

  /**
   * Build learnt translation memory from all segments
   * Each complete segment (source + target) becomes a learnt translation
   *
   * IMPORTANT: We deduplicate entries to avoid reporting the same issue multiple times.
   * If segments 1, 31, and 39 all have identical source+target, we only keep segment 1.
   */
  private buildLearntTranslations(segments: SegmentData[]): void {
    this.learntTranslations = [];

    // Use a Map to deduplicate: key = normalized source + target, value = first occurrence
    const translationMap = new Map<string, LearntTranslation>();

    for (const segment of segments) {
      const sourceText = segment.sourceText?.trim();
      const targetText = segment.targetText?.trim();

      // Skip empty segments
      if (!sourceText || !targetText) {
        continue;
      }

      const normalizedSource = this.normalize(sourceText);
      const normalizedTarget = this.normalize(targetText);

      // Create a unique key from normalized source + target
      const key = `${normalizedSource}|||${normalizedTarget}`;

      // Only keep the FIRST occurrence (lowest segment order)
      if (!translationMap.has(key)) {
        translationMap.set(key, {
          sourceText,
          targetText,
          normalizedSource,
          normalizedTarget,
          segmentId: segment.segmentId,
          segmentOrder: segment.segmentOrder,
        });
      }
    }

    // Convert Map values to array
    this.learntTranslations = Array.from(translationMap.values());
  }

  /**
   * Check a segment against all learnt translations
   */
  private checkSegmentConsistency(segment: SegmentData): CheckResult[] {
    const results: CheckResult[] = [];
    const currentSource = segment.sourceText?.trim() || '';
    const currentTarget = segment.targetText?.trim() || '';

    if (!currentSource || !currentTarget) {
      return results;
    }

    const normalizedCurrentSource = this.normalize(currentSource);
    const normalizedCurrentTarget = this.normalize(currentTarget);

    // Check against each learnt translation
    for (const learnt of this.learntTranslations) {
      // Skip checking against itself (same segment)
      if (learnt.segmentId === segment.segmentId) {
        continue;
      }

      // Check if the learnt source appears in the current segment's source
      // Must be a complete word sequence match (case-insensitive)
      if (this.containsWordSequence(normalizedCurrentSource, learnt.normalizedSource)) {
        // The learnt source is found in current source
        // Now check if the corresponding target translation is in the current target
        if (!this.containsWordSequence(normalizedCurrentTarget, learnt.normalizedTarget)) {
          // Target translation is missing - FLAG IT
          results.push(
            this.createCheckResult(
              segment,
              'translation_memory_inconsistency',
              `'${learnt.targetText}' is expected in the target as the translation for '${learnt.sourceText}' as learnt from segment #${learnt.segmentOrder}.`,
              'warning',
              {
                expectedValue: learnt.targetText,
                actualValue: currentTarget,
                context: {
                  sourcePhrase: learnt.sourceText,
                  missingPhrase: learnt.targetText,
                  learnedFromSegment: learnt.segmentOrder,
                  learnedSourceText: learnt.sourceText,
                  learnedTargetText: learnt.targetText,
                },
              },
            ),
          );
        }
      }
    }

    return results;
  }

  /**
   * Normalize text for comparison (case-insensitive)
   */
  private normalize(text: string): string {
    if (!text) {
      return '';
    }
    return text.trim().toLowerCase();
  }

  /**
   * Check if text contains a word sequence
   *
   * This checks if all words from 'sequence' appear in 'text' in the same order
   * as a complete word sequence (not just substring).
   *
   * Examples:
   * - containsWordSequence("after you answer, click on complete", "click on complete") → true
   * - containsWordSequence("please click complete", "click on complete") → false (missing "on")
   * - containsWordSequence("click on complete", "click on complete") → true (exact match)
   *
   * @param text The text to search in (already normalized)
   * @param sequence The word sequence to find (already normalized)
   * @returns true if the complete word sequence is found
   */
  private containsWordSequence(text: string, sequence: string): boolean {
    if (!text || !sequence) {
      return false;
    }

    // Escape special regex characters in the sequence
    const escapedSequence = sequence.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // Create a regex that matches the sequence with word boundaries
    // The sequence must be:
    // 1. Preceded by start of string, whitespace, or punctuation
    // 2. Followed by end of string, whitespace, or punctuation
    // This ensures we match complete word sequences, not partial matches
    const regex = new RegExp(
      `(^|\\s|[^\\w])${escapedSequence}($|\\s|[^\\w])`,
      'i', // Case insensitive (though we've already normalized)
    );

    return regex.test(text);
  }
}
