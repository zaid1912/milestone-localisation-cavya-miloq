import { CheckCategory } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';
import { TextAnalyzer } from '../utils/text-analyzer';

/**
 * Checker for formatting issues (tabs, line breaks, non-breaking spaces)
 */
export class FormattingChecker extends BaseChecker {
  protected checkCategory: CheckCategory = 'FORMATTING';
  protected checkName = 'FormattingChecker';

  async check(segments: SegmentData[]): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    for (const segment of segments) {
      const { targetText } = segment;

      // Check 1: Excessive line breaks
      const lineBreaks = TextAnalyzer.findLineBreaks(targetText);
      for (const lineBreak of lineBreaks) {
        if (lineBreak.count > 2) {
          results.push(
            this.createCheckResult(
              segment,
              'excessive_line_breaks',
              `${lineBreak.count} consecutive line breaks found`,
              'info',
              {
                position: lineBreak.position,
                actualValue: `${lineBreak.count} line breaks`,
                expectedValue: '1-2 line breaks',
              },
            ),
          );
        }
      }

      // Check 2: Tabs in text
      const tabs = TextAnalyzer.findTabs(targetText);
      if (tabs.length > 0) {
        results.push(
          this.createCheckResult(
            segment,
            'tab_character_found',
            `Tab character(s) found in target text (${tabs.length} occurrence${tabs.length > 1 ? 's' : ''})`,
            'info',
            {
              position: tabs[0].position,
              actualValue: `${tabs.length} tab(s)`,
              context: {
                positions: tabs.map((t) => t.position),
              },
            },
          ),
        );
      }

      // Check 3: Non-breaking spaces
      const nbSpaces = TextAnalyzer.findNonBreakingSpaces(
        targetText,
        segment.targetLanguage,
      );
      if (nbSpaces.length > 0) {
        results.push(
          this.createCheckResult(
            segment,
            'non_breaking_space',
            `Non-breaking space(s) found in target text (${nbSpaces.length} occurrence${nbSpaces.length > 1 ? 's' : ''})`,
            'info',
            {
              position: nbSpaces[0].position,
              actualValue: `${nbSpaces.length} non-breaking space(s)`,
              context: {
                positions: nbSpaces.map((n) => n.position),
              },
            },
          ),
        );
      }

      // Check 4: Double spaces (multiple consecutive spaces)
      const extraSpaces = TextAnalyzer.findExtraSpaces(targetText);
      for (const space of extraSpaces) {
        results.push(
          this.createCheckResult(
            segment,
            'double_space',
            `Multiple consecutive spaces found (${space.count} spaces)`,
            'warning',
            {
              position: space.position,
              expectedValue: 'Single space',
              actualValue: `${space.count} consecutive spaces`,
              context: {
                spaceCount: space.count,
              },
            },
          ),
        );
      }

      // Check 5: Leading or trailing spaces
      if (TextAnalyzer.hasLeadingSpace(targetText)) {
        results.push(
          this.createCheckResult(
            segment,
            'leading_space',
            'Target text starts with a space',
            'warning',
            {
              position: 0,
              actualValue: 'Leading space',
            },
          ),
        );
      }

      if (TextAnalyzer.hasTrailingSpace(targetText)) {
        results.push(
          this.createCheckResult(
            segment,
            'trailing_space',
            'Target text ends with a space',
            'warning',
            {
              position: targetText.length - 1,
              actualValue: 'Trailing space',
            },
          ),
        );
      }

      // Check 6: Consecutive dashes
      const consecutiveDashes = TextAnalyzer.findConsecutiveDashes(targetText);
      for (const dash of consecutiveDashes) {
        results.push(
          this.createCheckResult(
            segment,
            'consecutive_dashes',
            `Multiple consecutive dashes found (${dash.count} dashes)`,
            'warning',
            {
              position: dash.position,
              expectedValue: 'Single dash',
              actualValue: `${dash.count} consecutive dashes`,
              context: {
                dashCount: dash.count,
              },
            },
          ),
        );
      }

      // Check 7: Special dashes (en-dash and em-dash)
      // const specialDashes = TextAnalyzer.findSpecialDashes(targetText);
      // for (const dash of specialDashes) {
      //   results.push(
      //     this.createCheckResult(
      //       segment,
      //       'special_dash',
      //       `Em-dash found: "${dash.character}"`,
      //       'warning',
      //       {
      //         position: dash.position,
      //         expectedValue: 'Regular hyphen (-) or double dash (--)',
      //         actualValue: `${dash.dashType} (${dash.character})`,
      //         context: {
      //           dashType: dash.dashType,
      //           unicodeChar: `U+${dash.character.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`,
      //         },
      //       }
      //     )
      //   );
      // }
    }

    return results;
  }
}
