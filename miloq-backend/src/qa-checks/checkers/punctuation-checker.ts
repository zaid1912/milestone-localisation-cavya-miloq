import { CheckCategory } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';
import { TextAnalyzer } from '../utils/text-analyzer';

export class PunctuationChecker extends BaseChecker {
  protected checkCategory: CheckCategory = 'PUNCTUATION';
  protected checkName = 'PunctuationChecker';

  async check(segments: SegmentData[]): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    for (const segment of segments) {
      const { sourceText, targetText } = segment;

      // Check 1: Missing or mismatched brackets/quotes
      const sourceBrackets = TextAnalyzer.extractBracketsAndQuotes(sourceText);
      const targetBrackets = TextAnalyzer.extractBracketsAndQuotes(targetText);

      const sourceUnmatched = this.findUnmatchedBrackets(sourceBrackets);
      const targetUnmatched = this.findUnmatchedBrackets(targetBrackets);

      if (targetUnmatched.length > 0) {
        results.push(
          this.createCheckResult(
            segment,
            'unmatched_brackets_quotes',
            `Unmatched brackets or quotes in target: ${targetUnmatched.join(', ')}`,
            'warning',
            {
              actualValue: targetUnmatched.join(', '),
              context: { unmatchedItems: targetUnmatched },
            }
          )
        );
      }

      // Check 2: Different ending punctuation
      const sourceEnding = TextAnalyzer.getEndingPunctuation(sourceText);
      const targetEnding = TextAnalyzer.getEndingPunctuation(targetText);

      if (sourceEnding && targetEnding && sourceEnding !== targetEnding) {
        results.push(
          this.createCheckResult(
            segment,
            'different_ending_punctuation',
            `Source ends with "${sourceEnding}" but target ends with "${targetEnding}"`,
            'warning',
            {
              expectedValue: sourceEnding,
              actualValue: targetEnding,
            }
          )
        );
      } else if (sourceEnding && !targetEnding) {
        results.push(
          this.createCheckResult(
            segment,
            'missing_ending_punctuation',
            `Source ends with "${sourceEnding}" but target has no ending punctuation`,
            'warning',
            {
              expectedValue: sourceEnding,
              actualValue: 'none',
            }
          )
        );
      }

      // Check 3: Extra spaces before punctuation
      const spacesBeforePunct = TextAnalyzer.findSpacesBeforePunctuation(targetText);
      if (spacesBeforePunct.length > 0) {
        for (const issue of spacesBeforePunct) {
          results.push(
            this.createCheckResult(
              segment,
              'space_before_punctuation',
              `Extra space before "${issue.punctuation}"`,
              'warning',
              {
                position: issue.position,
                actualValue: ` ${issue.punctuation}`,
                expectedValue: issue.punctuation,
              }
            )
          );
        }
      }

      // Check 4: Trailing space at end of segment
      if (TextAnalyzer.hasTrailingSpace(targetText)) {
        results.push(
          this.createCheckResult(
            segment,
            'trailing_space',
            'Extra space at the end of segment',
            'info',
            {
              position: targetText.length - 1,
            }
          )
        );
      }

      // Check 5: Leading space at start of segment
      if (TextAnalyzer.hasLeadingSpace(targetText)) {
        results.push(
          this.createCheckResult(
            segment,
            'leading_space',
            'Extra space at the beginning of segment',
            'info',
            {
              position: 0,
            }
          )
        );
      }

      // Check 6: Capitalization mismatch at beginning
      // Only check if BOTH source and target use case-sensitive scripts
      const sourceUsesCaseSensitiveScript = TextAnalyzer.usesCaseSensitiveScript(sourceText);
      const targetUsesCaseSensitiveScript = TextAnalyzer.usesCaseSensitiveScript(targetText);

      if (sourceUsesCaseSensitiveScript && targetUsesCaseSensitiveScript) {
        const sourceStartsCapital = TextAnalyzer.startsWithCapital(sourceText);
        const targetStartsCapital = TextAnalyzer.startsWithCapital(targetText);

        if (sourceStartsCapital && !targetStartsCapital) {
          results.push(
            this.createCheckResult(
              segment,
              'capitalization_mismatch',
              'Source starts with capital letter but target does not',
              'warning',
              {
                expectedValue: 'Capital letter',
                actualValue: 'Lowercase letter',
              }
            )
          );
        }
      }

      // Check 7: Duplicate punctuation
      const duplicatePunct = TextAnalyzer.findDuplicatePunctuation(targetText);
      if (duplicatePunct.length > 0) {
        for (const dup of duplicatePunct) {
          results.push(
            this.createCheckResult(
              segment,
              'duplicate_punctuation',
              `Duplicate punctuation found: "${dup.punctuation}"`,
              'warning',
              {
                position: dup.position,
                actualValue: dup.punctuation,
                expectedValue: dup.punctuation[0],
              }
            )
          );
        }
      }

      // Check 8: Multiple consecutive spaces
      const extraSpaces = TextAnalyzer.findExtraSpaces(targetText);
      if (extraSpaces.length > 0) {
        for (const space of extraSpaces) {
          results.push(
            this.createCheckResult(
              segment,
              'multiple_spaces',
              `Multiple consecutive spaces (${space.count} spaces)`,
              'info',
              {
                position: space.position,
                actualValue: `${space.count} spaces`,
                expectedValue: '1 space',
              }
            )
          );
        }
      }
    }

    return results;
  }

  /**
   * Find unmatched brackets and quotes
   */
  private findUnmatchedBrackets(
    items: Array<{ char: string; position: number; type: 'opening' | 'closing' }>
  ): string[] {
    const bracketPairs: Record<string, string> = {
      '(': ')',
      '[': ']',
      '{': '}',
      '«': '»',
      '‹': '›',
      '"': '"',
      '\u2018': '\u2019', // Smart single quotes
    };

    const stack: string[] = [];
    const unmatched: string[] = [];

    for (const item of items) {
      if (item.type === 'opening') {
        stack.push(item.char);
      } else {
        // closing
        if (stack.length === 0) {
          unmatched.push(item.char);
        } else {
          const lastOpened = stack[stack.length - 1];
          const expectedClosing = bracketPairs[lastOpened];

          if (expectedClosing === item.char || lastOpened === item.char) {
            stack.pop();
          } else {
            unmatched.push(item.char);
          }
        }
      }
    }

    // Any remaining in stack are unmatched opening brackets
    for (const bracket of stack) {
      unmatched.push(bracket);
    }

    return unmatched;
  }
}
