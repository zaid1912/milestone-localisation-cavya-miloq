import { CheckCategory } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';
import { TextAnalyzer } from '../utils/text-analyzer';
import { HunspellService } from '../services/hunspell.service';

export class SpellingChecker extends BaseChecker {
  protected checkCategory: CheckCategory = 'SPELLING';
  protected checkName = 'SpellingChecker';

  private hunspellService: HunspellService;
  private sourceLanguage: string | null;
  private targetLanguage: string | null;

  constructor(
    hunspellService: HunspellService,
    sourceLanguage: string | null,
    targetLanguage: string | null,
  ) {
    super();
    this.hunspellService = hunspellService;
    this.sourceLanguage = sourceLanguage;
    this.targetLanguage = targetLanguage;
  }

  async check(segments: SegmentData[]): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    for (const segment of segments) {
      // 1. Check for repeated words in target text
      const repeatedWords = TextAnalyzer.findRepeatedWords(segment.targetText);

      for (const repeated of repeatedWords) {
        results.push(
          this.createCheckResult(
            segment,
            'repeated_word',
            `Word repeated: "${repeated.word}"`,
            'warning',
            {
              position: repeated.position,
              actualValue: `${repeated.word} ${repeated.word}`,
              expectedValue: repeated.word,
              context: {
                checkSubtype: 'repeated_word',
              },
            },
          ),
        );
      }

      // 2. Check spelling in target text (if target language is available)
      if (this.targetLanguage) {
        const targetErrors = await this.hunspellService.checkSpelling(
          segment.targetText,
          this.targetLanguage,
        );

        // Extract words from source text for comparison (to skip technical terms)
        const sourceWords = this.extractWordsFromText(segment.sourceText);

        for (const error of targetErrors) {
          // Skip words that appear in the source text (likely technical terms that should be preserved)
          if (this.wordExistsInSource(error.word, sourceWords)) {
            continue;
          }

          // Skip PascalCase/CamelCase words (likely brand names like "Profilm", "iPhone")
          if (this.isPascalOrCamelCase(error.word)) {
            continue;
          }

          // Skip long words with no suggestions (likely valid technical terms)
          if (error.word.length >= 6 && error.suggestions.length === 0) {
            continue;
          }

          results.push(
            this.createCheckResult(
              segment,
              'spelling_target',
              `Possible spelling error in target text: "${error.word}"`,
              'warning', // Target errors are more critical
              {
                position: error.position,
                actualValue: error.word,
                expectedValue: error.suggestions[0] || '', // Primary suggestion
                context: {
                  checkSubtype: 'spelling',
                  textType: 'target',
                  language: this.targetLanguage,
                  suggestions: error.suggestions,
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
   * Extract all words from text for comparison
   */
  private extractWordsFromText(text: string): Set<string> {
    const words = new Set<string>();
    const wordRegex = /[\p{L}\p{M}']+/gu;
    let match: RegExpExecArray | null;

    while ((match = wordRegex.exec(text)) !== null) {
      const word = match[0].replace(/^'+|'+$/g, ''); // Remove leading/trailing apostrophes
      if (word.length > 2) {
        words.add(word.toLowerCase());
      }
    }

    return words;
  }

  /**
   * Check if a word exists in the source text (case-insensitive)
   */
  private wordExistsInSource(word: string, sourceWords: Set<string>): boolean {
    return sourceWords.has(word.toLowerCase());
  }

  /**
   * Check if a word is PascalCase or CamelCase (likely a brand name)
   * Examples: Profilm, iPhone, MacBook, BioTech
   */
  private isPascalOrCamelCase(word: string): boolean {
    // PascalCase: starts with uppercase, has at least one lowercase after
    // CamelCase: has uppercase letter in the middle
    if (word.length < 2) return false;

    // Check for mixed case (has both upper and lower case letters)
    const hasUpper = /[A-Z]/.test(word);
    const hasLower = /[a-z]/.test(word);

    if (!hasUpper || !hasLower) return false;

    // PascalCase: Starts with uppercase followed by lowercase (e.g., Profilm, BioTech)
    if (/^[A-Z][a-z]/.test(word)) {
      return true;
    }

    // CamelCase: Has uppercase in the middle (e.g., iPhone, eBay)
    if (/[a-z][A-Z]/.test(word)) {
      return true;
    }

    return false;
  }
}
