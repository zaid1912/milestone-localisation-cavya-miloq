import { CheckCategory, Severity } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';
import { TextAnalyzer } from '../utils/text-analyzer';

export interface CustomRule {
  id: string;
  name: string;
  description: string;
  ruleType: 'prohibited_term' | 'required_term' | 'regex_pattern';
  pattern?: string; // For regex patterns
  terms?: string[]; // For prohibited/required terms
  caseSensitive: boolean;
  severity: Severity;
  targetOnly: boolean; // Apply to target only or both source and target
  isActive: boolean;
}

/**
 * Checker for custom user-defined rules
 */
export class CustomRulesChecker extends BaseChecker {
  protected checkCategory: CheckCategory = 'OTHER';
  protected checkName = 'CustomRulesChecker';

  private customRules: CustomRule[];

  constructor(customRules: CustomRule[] = []) {
    super();
    this.customRules = customRules.filter(rule => rule.isActive);
  }

  async check(segments: SegmentData[]): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    if (this.customRules.length === 0) {
      return results;
    }

    for (const segment of segments) {
      for (const rule of this.customRules) {
        const textToCheck = rule.targetOnly ? segment.targetText : `${segment.sourceText} ${segment.targetText}`;

        switch (rule.ruleType) {
          case 'prohibited_term':
            if (rule.terms && rule.terms.length > 0) {
              const found = TextAnalyzer.findProhibitedTerms(
                rule.targetOnly ? segment.targetText : segment.targetText,
                rule.terms,
                rule.caseSensitive
              );

              for (const match of found) {
                results.push(
                  this.createCheckResult(
                    segment,
                    `custom_prohibited_${rule.id}`,
                    `${rule.description}: Prohibited term "${match.term}" found`,
                    rule.severity,
                    {
                      position: match.position,
                      actualValue: match.term,
                      context: {
                        ruleName: rule.name,
                        ruleId: rule.id,
                      },
                    }
                  )
                );
              }
            }
            break;

          case 'required_term':
            if (rule.terms && rule.terms.length > 0) {
              const textToSearch = rule.targetOnly ? segment.targetText : segment.targetText;
              const missingTerms: string[] = [];

              for (const term of rule.terms) {
                const found = TextAnalyzer.findProhibitedTerms(
                  textToSearch,
                  [term],
                  rule.caseSensitive
                );

                if (found.length === 0) {
                  missingTerms.push(term);
                }
              }

              if (missingTerms.length > 0) {
                results.push(
                  this.createCheckResult(
                    segment,
                    `custom_required_${rule.id}`,
                    `${rule.description}: Required term(s) missing: ${missingTerms.join(', ')}`,
                    rule.severity,
                    {
                      expectedValue: missingTerms.join(', '),
                      context: {
                        ruleName: rule.name,
                        ruleId: rule.id,
                        missingTerms,
                      },
                    }
                  )
                );
              }
            }
            break;

          case 'regex_pattern':
            if (rule.pattern) {
              const matches = TextAnalyzer.extractCustomPattern(
                rule.targetOnly ? segment.targetText : segment.targetText,
                rule.pattern,
                rule.caseSensitive ? 'g' : 'gi'
              );

              for (const match of matches) {
                results.push(
                  this.createCheckResult(
                    segment,
                    `custom_regex_${rule.id}`,
                    `${rule.description}: Pattern match found: "${match.value}"`,
                    rule.severity,
                    {
                      position: match.position,
                      actualValue: match.value,
                      context: {
                        ruleName: rule.name,
                        ruleId: rule.id,
                        pattern: rule.pattern,
                      },
                    }
                  )
                );
              }
            }
            break;
        }
      }
    }

    return results;
  }

  /**
   * Update the custom rules for this checker
   */
  setCustomRules(rules: CustomRule[]): void {
    this.customRules = rules.filter(rule => rule.isActive);
  }
}
