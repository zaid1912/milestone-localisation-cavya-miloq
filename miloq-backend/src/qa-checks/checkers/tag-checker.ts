import { CheckCategory } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';
import { TextAnalyzer } from '../utils/text-analyzer';

export class TagChecker extends BaseChecker {
  protected checkCategory: CheckCategory = 'TAGS';
  protected checkName = 'TagChecker';

  async check(segments: SegmentData[]): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    for (const segment of segments) {
      const sourceTags = TextAnalyzer.extractTags(segment.sourceText);
      const targetTags = TextAnalyzer.extractTags(segment.targetText);

      // Check 1: Tag count mismatch
      if (sourceTags.length !== targetTags.length) {
        results.push(
          this.createCheckResult(
            segment,
            'tag_count_mismatch',
            `Tag count differs: source has ${sourceTags.length} tag(s), target has ${targetTags.length} tag(s)`,
            'error',
            {
              expectedValue: `${sourceTags.length} tags`,
              actualValue: `${targetTags.length} tags`,
              context: {
                sourceTags: sourceTags.map(t => t.tag),
                targetTags: targetTags.map(t => t.tag),
              },
            }
          )
        );
      }

      // Check 2: Tag type mismatch
      const sourceTagNames = sourceTags.map(t => t.tag).sort();
      const targetTagNames = targetTags.map(t => t.tag).sort();

      if (JSON.stringify(sourceTagNames) !== JSON.stringify(targetTagNames)) {
        const missingInTarget = sourceTagNames.filter(tag => !targetTagNames.includes(tag));
        const extraInTarget = targetTagNames.filter(tag => !sourceTagNames.includes(tag));

        if (missingInTarget.length > 0 || extraInTarget.length > 0) {
          let description = 'Tag types differ between source and target';
          if (missingInTarget.length > 0) {
            description += `. Missing in target: ${missingInTarget.join(', ')}`;
          }
          if (extraInTarget.length > 0) {
            description += `. Extra in target: ${extraInTarget.join(', ')}`;
          }

          results.push(
            this.createCheckResult(
              segment,
              'tag_type_mismatch',
              description,
              'error',
              {
                expectedValue: sourceTagNames.join(', '),
                actualValue: targetTagNames.join(', '),
                context: {
                  missingInTarget,
                  extraInTarget,
                },
              }
            )
          );
        }
      }

      // Check 3: Unclosed tags in target
      const unclosedTags = this.findUnclosedTags(targetTags);
      if (unclosedTags.length > 0) {
        results.push(
          this.createCheckResult(
            segment,
            'unclosed_tags',
            `Unclosed tags found in target: ${unclosedTags.join(', ')}`,
            'error',
            {
              actualValue: unclosedTags.join(', '),
              context: { unclosedTags },
            }
          )
        );
      }

      // Check 4: Tag order mismatch
      if (sourceTagNames.length > 0 && sourceTagNames.length === targetTagNames.length) {
        const sourceOrder = sourceTags.map(t => t.tag).join(',');
        const targetOrder = targetTags.map(t => t.tag).join(',');

        if (sourceOrder !== targetOrder && sourceTagNames.join(',') === targetTagNames.join(',')) {
          results.push(
            this.createCheckResult(
              segment,
              'tag_order_mismatch',
              'Tag order differs between source and target',
              'warning',
              {
                expectedValue: sourceOrder,
                actualValue: targetOrder,
              }
            )
          );
        }
      }
    }

    return results;
  }

  private findUnclosedTags(tags: Array<{ tag: string; position: number; isClosing: boolean; isSelfClosing: boolean }>): string[] {
    const stack: string[] = [];
    const unclosed: string[] = [];

    for (const tagInfo of tags) {
      if (tagInfo.isSelfClosing) {
        continue; // Self-closing tags don't need matching close tags
      }

      if (!tagInfo.isClosing) {
        // Opening tag
        stack.push(tagInfo.tag);
      } else {
        // Closing tag
        if (stack.length === 0) {
          unclosed.push(`</${tagInfo.tag}>`);
        } else {
          const lastOpened = stack[stack.length - 1];
          if (lastOpened === tagInfo.tag) {
            stack.pop();
          } else {
            unclosed.push(`</${tagInfo.tag}> (expected </${lastOpened}>)`);
          }
        }
      }
    }

    // Any remaining in stack are unclosed opening tags
    for (const tag of stack) {
      unclosed.push(`<${tag}>`);
    }

    return unclosed;
  }
}
