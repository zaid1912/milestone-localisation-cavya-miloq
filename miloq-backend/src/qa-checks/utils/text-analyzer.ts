/**
 * Text analysis utilities for QA checks
 */

export class TextAnalyzer {
  /**
   * Extract all tags from text (XLIFF tags, HTML tags, etc.)
   * Matches patterns like <tag>, </tag>, <tag attr="value"/>
   */
  static extractTags(text: string): Array<{
    tag: string;
    position: number;
    isClosing: boolean;
    isSelfClosing: boolean;
  }> {
    const tagRegex = /<\/?([a-zA-Z0-9_-]+)([^>]*)>/g;
    const tags: Array<{
      tag: string;
      position: number;
      isClosing: boolean;
      isSelfClosing: boolean;
    }> = [];
    let match;

    while ((match = tagRegex.exec(text)) !== null) {
      const fullTag = match[0];
      const tagName = match[1];
      const attributes = match[2];

      tags.push({
        tag: tagName,
        position: match.index,
        isClosing: fullTag.startsWith('</'),
        isSelfClosing: fullTag.endsWith('/>'),
      });
    }

    return tags;
  }

  /**
   * Extract numbers from text (integers and decimals)
   */
  static extractNumbers(
    text: string,
  ): Array<{ value: string; position: number }> {
    // Match numbers including decimals, thousands separators, and negative numbers
    // Use negative lookbehind (?<!\d) to prevent matching hyphen as negative sign
    // when preceded by a digit (e.g., "1-2" should extract 1 and 2, not 1 and -2)
    const numberRegex = /(?<!\d)-?\d+(?:[.,]\d+)*/g;
    const numbers: Array<{ value: string; position: number }> = [];
    let match;

    while ((match = numberRegex.exec(text)) !== null) {
      numbers.push({
        value: match[0],
        position: match.index,
      });
    }

    return numbers;
  }

  /**
   * Extract dates from text (various formats)
   */
  static extractDates(
    text: string,
  ): Array<{ value: string; position: number }> {
    const datePatterns = [
      // ISO format: 2024-01-15
      /\b\d{4}-\d{2}-\d{2}\b/g,
      // US format: 01/15/2024 or 1/15/2024
      /\b\d{1,2}\/\d{1,2}\/\d{4}\b/g,
      // European format: 15.01.2024 or 15-01-2024
      /\b\d{1,2}[.-]\d{1,2}[.-]\d{4}\b/g,
      // Month name format: January 15, 2024
      /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}\b/gi,
    ];

    const dates: Array<{ value: string; position: number }> = [];

    for (const pattern of datePatterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        dates.push({
          value: match[0],
          position: match.index,
        });
      }
    }

    return dates;
  }

  /**
   * Extract alphanumeric codes (e.g., ABC-123, REF123456, R4013, 4013R)
   * Matches any combination of letters and numbers that contains BOTH letters and numbers
   */
  static extractAlphanumericCodes(
    text: string,
  ): Array<{ value: string; position: number }> {
    // Match alphanumeric patterns that contain both letters and numbers
    // Examples: R4013, ABC-123, REF123, A1B2C3, 4013R, Model123, SKU-456
    // Patterns matched:
    // 1. Letters followed by numbers: R4013, ABC123, SKU456
    // 2. Numbers followed by letters: 4013R, 123ABC
    // 3. Mixed: A1B2C3, Model-123
    // Using word boundaries to avoid matching parts of words
    const codeRegex =
      /\b[A-Za-z]+[-_]?[0-9]+[A-Za-z0-9]*\b|\b[0-9]+[-_]?[A-Za-z]+[A-Za-z0-9]*\b|\b[A-Za-z0-9]*[A-Za-z][0-9][A-Za-z0-9]*\b/g;
    const codes: Array<{ value: string; position: number }> = [];
    let match;

    // Exclude descriptive patterns: numbers followed by hyphen and a word
    // Examples: "4-digit", "2-factor", "6-character", "3-bedroom", "5-star"
    // Pattern: one or more digits + hyphen + letters (only letters, no numbers)
    const descriptivePattern = /^\d+-[a-z]+$/i;

    while ((match = codeRegex.exec(text)) !== null) {
      const code = match[0];

      // Verify that the code contains both letters and numbers
      // (to avoid matching pure numbers or pure letters)
      const hasLetters = /[A-Za-z]/.test(code);
      const hasNumbers = /[0-9]/.test(code);

      if (hasLetters && hasNumbers) {
        // Skip if this is a descriptive pattern (e.g., "4-digit")
        // Only exclude if it's: digits-word (not word-digits or mixed patterns)
        const isDescriptive = descriptivePattern.test(code);

        if (!isDescriptive) {
          codes.push({
            value: code,
            position: match.index,
          });
        }
      }
    }

    return codes;
  }

  /**
   * Extract email addresses
   */
  static extractEmails(
    text: string,
  ): Array<{ value: string; position: number }> {
    const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
    const emails: Array<{ value: string; position: number }> = [];
    let match;

    while ((match = emailRegex.exec(text)) !== null) {
      emails.push({
        value: match[0],
        position: match.index,
      });
    }

    return emails;
  }

  /**
   * Extract URLs from text
   */
  static extractURLs(text: string): Array<{ value: string; position: number }> {
    // Match http://, https://, www., and common domain patterns
    const urlRegex = /(?:https?:\/\/|www\.)[^\s<>"{}|\\^`[\]]+/gi;
    const urls: Array<{ value: string; position: number }> = [];
    let match;

    while ((match = urlRegex.exec(text)) !== null) {
      urls.push({
        value: match[0],
        position: match.index,
      });
    }

    return urls;
  }

  /**
   * Extract phone numbers (various formats)
   */
  static extractPhoneNumbers(
    text: string,
  ): Array<{ value: string; position: number }> {
    const phonePatterns = [
      // International format: +1-234-567-8900, +1 (234) 567-8900
      /\+\d{1,3}[-.\s]?\(?\d{1,4}\)?[-.\s]?\d{1,4}[-.\s]?\d{1,9}/g,
      // US format: (123) 456-7890, 123-456-7890, 123.456.7890
      /\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g,
      // European format: 0123 456 789
      /\b0\d{1,4}[-.\s]?\d{3,4}[-.\s]?\d{3,4}\b/g,
    ];

    const phones: Array<{
      value: string;
      position: number;
      endPosition: number;
    }> = [];

    for (const pattern of phonePatterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const startPos = match.index;
        const endPos = match.index + match[0].length;

        // Check if this match overlaps with any existing match
        const overlaps = phones.some(
          (existing) =>
            (startPos >= existing.position &&
              startPos < existing.endPosition) ||
            (endPos > existing.position && endPos <= existing.endPosition) ||
            (startPos <= existing.position && endPos >= existing.endPosition),
        );

        if (!overlaps) {
          phones.push({
            value: match[0],
            position: startPos,
            endPosition: endPos,
          });
        }
      }
    }

    // Remove endPosition before returning
    return phones
      .sort((a, b) => a.position - b.position)
      .map(({ value, position }) => ({ value, position }));
  }

  /**
   * Find line breaks and excessive line breaks
   */
  static findLineBreaks(
    text: string,
  ): Array<{ position: number; count: number }> {
    const lineBreaks: Array<{ position: number; count: number }> = [];
    const lineBreakRegex = /\n{2,}/g;
    let match;

    while ((match = lineBreakRegex.exec(text)) !== null) {
      lineBreaks.push({
        position: match.index,
        count: match[0].length,
      });
    }

    return lineBreaks;
  }

  /**
   * Find tabs in text
   */
  static findTabs(text: string): Array<{ position: number }> {
    const tabs: Array<{ position: number }> = [];

    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\t') {
        tabs.push({ position: i });
      }
    }

    return tabs;
  }

  /**
   * Check if text contains non-breaking spaces
   */
  static findNonBreakingSpaces(
    text: string,
    targetLanguage?: string,
  ): Array<{ position: number }> {
    const nbspaces: Array<{ position: number }> = [];
    // A non-breaking space is mandatory typography in several positions, so
    // reporting those is noise rather than a finding — a French deliverable
    // legitimately carries one in almost every segment.
    const isFrench = targetLanguage?.toLowerCase().startsWith('fr');

    // French requires a space before these, and it should be non-breaking so
    // the mark cannot wrap onto its own line. Also inside guillemets.
    const frenchRequiresSpaceBefore = [':', ';', '!', '?', '»'];

    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) !== 160) {
        continue;
      }

      const before = text[i - 1] ?? '';
      const after = text[i + 1] ?? '';

      if (isFrench) {
        if (frenchRequiresSpaceBefore.includes(after)) {
          continue;
        }
        if (before === '«') {
          continue;
        }
      }

      // Separating a value from its unit, and grouping thousands, is the SI
      // recommendation and is correct in every target language.
      const followsDigit = /[0-9]/.test(before);
      const precedesUnitOrDigit = /[0-9\p{L}%°º˚′″]/u.test(after);
      if (followsDigit && precedesUnitOrDigit) {
        continue;
      }
      // "n° 1", "N° 1" — the ordinal indicator keeps its number attached.
      if ((before === '°' || before === 'º') && /[0-9]/.test(after)) {
        continue;
      }

      nbspaces.push({ position: i });
    }

    return nbspaces;
  }

  /**
   * Extract custom pattern matches
   */
  static extractCustomPattern(
    text: string,
    pattern: string,
    flags: string = 'g',
  ): Array<{ value: string; position: number }> {
    try {
      const regex = new RegExp(pattern, flags);
      const matches: Array<{ value: string; position: number }> = [];
      let match;

      while ((match = regex.exec(text)) !== null) {
        matches.push({
          value: match[0],
          position: match.index,
        });
      }

      return matches;
    } catch (error) {
      // Invalid regex pattern
      console.error('Invalid regex pattern:', pattern, error);
      return [];
    }
  }

  /**
   * Find prohibited terms/phrases
   */
  static findProhibitedTerms(
    text: string,
    prohibitedTerms: string[],
    caseSensitive: boolean = false,
  ): Array<{ term: string; position: number }> {
    const found: Array<{ term: string; position: number }> = [];

    for (const term of prohibitedTerms) {
      const flags = caseSensitive ? 'g' : 'gi';
      const regex = new RegExp(
        term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        flags,
      );
      let match;

      while ((match = regex.exec(text)) !== null) {
        found.push({
          term: match[0],
          position: match.index,
        });
      }
    }

    return found.sort((a, b) => a.position - b.position);
  }

  /**
   * Check if an apostrophe-like character at the given position is part of a contraction
   * (e.g., "l'université", "don't", "it's") rather than being used as a quotation mark.
   *
   * Returns true if the apostrophe is surrounded by word characters (letters/digits),
   * indicating it's part of a contraction and should not be treated as a quote.
   */
  private static isApostropheInContraction(
    text: string,
    position: number,
  ): boolean {
    // Check if we have characters before and after the apostrophe
    const hasCharBefore = position > 0;
    const hasCharAfter = position < text.length - 1;

    if (!hasCharBefore || !hasCharAfter) {
      // At start or end of text, likely a quote
      return false;
    }

    const charBefore = text[position - 1];
    const charAfter = text[position + 1];

    // Check if both surrounding characters are word characters (letters or digits)
    // Using Unicode property escapes to handle international characters
    const isWordCharBefore = /\p{L}|\p{N}/u.test(charBefore);
    const isWordCharAfter = /\p{L}|\p{N}/u.test(charAfter);

    // If surrounded by word characters on both sides, it's a contraction
    return isWordCharBefore && isWordCharAfter;
  }

  /**
   * Find brackets and quotes
   */
  static extractBracketsAndQuotes(
    text: string,
  ): Array<{ char: string; position: number; type: 'opening' | 'closing' }> {
    const brackets = [
      { open: '(', close: ')' },
      { open: '[', close: ']' },
      { open: '{', close: '}' },
      { open: '"', close: '"' },
      { open: "'", close: "'" },
      { open: '«', close: '»' },
      { open: '‹', close: '›' },
      { open: '"', close: '"' },
      { open: '\u2018', close: '\u2019' }, // Smart single quotes
    ];

    // Define apostrophe-like characters that can appear in contractions
    const apostropheLikeChars = new Set([
      "'", // U+0027 - Straight apostrophe
      '\u2019', // U+2019 - Right single quotation mark (commonly used as apostrophe)
      '\u02BC', // U+02BC - Modifier letter apostrophe
      '\u2032', // U+2032 - Prime (sometimes used as apostrophe)
    ]);

    const items: Array<{
      char: string;
      position: number;
      type: 'opening' | 'closing';
    }> = [];

    for (const bracket of brackets) {
      // Handle symmetric quotes (same opening and closing)
      if (bracket.open === bracket.close) {
        let count = 0;
        for (let i = 0; i < text.length; i++) {
          if (text[i] === bracket.open) {
            // Check if this is an apostrophe-like character in a contraction
            const isApostrophe = apostropheLikeChars.has(text[i]);
            const isContraction =
              isApostrophe && this.isApostropheInContraction(text, i);

            // Skip apostrophes that are part of contractions
            if (isContraction) {
              continue;
            }

            items.push({
              char: bracket.open,
              position: i,
              type: count % 2 === 0 ? 'opening' : 'closing',
            });
            count++;
          }
        }
      } else {
        // Handle asymmetric brackets
        for (let i = 0; i < text.length; i++) {
          if (text[i] === bracket.open) {
            items.push({ char: bracket.open, position: i, type: 'opening' });
          } else if (text[i] === bracket.close) {
            // Special handling for right single quote (U+2019) which can be an apostrophe
            if (
              text[i] === '\u2019' &&
              this.isApostropheInContraction(text, i)
            ) {
              continue; // Skip if it's part of a contraction
            }
            items.push({ char: bracket.close, position: i, type: 'closing' });
          }
        }
      }
    }

    return items.sort((a, b) => a.position - b.position);
  }

  /**
   * Check for repeated words
   */
  static findRepeatedWords(
    text: string,
  ): Array<{ word: string; position: number }> {
    const words = text.split(/\s+/);
    const repeated: Array<{ word: string; position: number }> = [];
    let currentPos = 0;

    for (let i = 0; i < words.length - 1; i++) {
      const currentWord = words[i].toLowerCase().replace(/[.,!?;:]$/, '');
      const nextWord = words[i + 1].toLowerCase().replace(/[.,!?;:]$/, '');

      if (currentWord && currentWord === nextWord) {
        repeated.push({
          word: words[i],
          position: currentPos,
        });
      }

      currentPos += words[i].length + 1; // +1 for space
    }

    return repeated;
  }

  /**
   * Get punctuation at end of text
   */
  static getEndingPunctuation(text: string): string | null {
    const trimmed = text.trim();
    if (!trimmed) return null;

    const lastChar = trimmed[trimmed.length - 1];
    if (/[.!?;:,)]/.test(lastChar)) {
      return lastChar;
    }

    return null;
  }

  /**
   * Check if text uses a script that has uppercase/lowercase distinction
   * Returns true for Latin, Cyrillic, Greek, Armenian scripts
   * Returns false for scripts without case: CJK, Indic, Arabic, Hebrew, etc.
   */
  static usesCaseSensitiveScript(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed) return false;

    // Remove tags and get first actual character
    const withoutTags = trimmed.replace(/<[^>]+>/g, '');
    if (!withoutTags) return false;

    const firstChar = withoutTags[0];
    const code = firstChar.charCodeAt(0);

    // Check if character belongs to a case-sensitive script
    // Latin (including extended): 0x0041-0x024F
    // Cyrillic: 0x0400-0x04FF
    // Greek: 0x0370-0x03FF
    // Armenian: 0x0530-0x058F
    if (
      (code >= 0x0041 && code <= 0x024f) || // Latin
      (code >= 0x0400 && code <= 0x04ff) || // Cyrillic
      (code >= 0x0370 && code <= 0x03ff) || // Greek
      (code >= 0x0530 && code <= 0x058f) // Armenian
    ) {
      return true;
    }

    return false;
  }

  /**
   * Check if text starts with capital letter
   * Note: This should only be used after confirming the text uses a case-sensitive script
   */
  static startsWithCapital(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed) return false;

    // Skip leading tags
    const withoutLeadingTags = trimmed.replace(/^<[^>]+>/, '');
    if (!withoutLeadingTags) return false;

    // Use Unicode property escapes to match any uppercase letter including diacritics
    // \p{Lu} matches any Unicode uppercase letter (A-Z, Ü, É, À, Ñ, etc.)
    return /^\p{Lu}/u.test(withoutLeadingTags);
  }

  /**
   * Find extra spaces (multiple consecutive spaces)
   */
  static findExtraSpaces(
    text: string,
  ): Array<{ position: number; count: number }> {
    const extraSpaces: Array<{ position: number; count: number }> = [];
    const spaceRegex = /\s{2,}/g;
    let match;

    while ((match = spaceRegex.exec(text)) !== null) {
      extraSpaces.push({
        position: match.index,
        count: match[0].length,
      });
    }

    return extraSpaces;
  }

  /**
   * Find spaces before punctuation (language-aware for French and other languages)
   */
  static findSpacesBeforePunctuation(
    text: string,
    targetLanguage?: string,
  ): Array<{ punctuation: string; position: number }> {
    const issues: Array<{ punctuation: string; position: number }> = [];

    // French and some other languages require a space before certain punctuation
    const isFrench = targetLanguage?.toLowerCase().startsWith('fr');

    // In French, space is REQUIRED before: ? ! : ;
    // Space is NOT allowed before: . ,
    const frenchRequiredSpacePunct = ['?', '!', ':', ';'];

    // Pattern to find spaces before punctuation
    const pattern = /\s+([.,!?;:])/g;
    let match: RegExpExecArray | null;

    while ((match = pattern.exec(text)) !== null) {
      const punctuation = match[1];

      // Skip if French and this punctuation requires a space
      if (isFrench && frenchRequiredSpacePunct.includes(punctuation)) {
        continue;
      }

      issues.push({
        punctuation: match[1],
        position: match.index,
      });
    }

    return issues;
  }

  /**
   * Check if text ends with extra space
   */
  static hasTrailingSpace(text: string): boolean {
    return text.length > 0 && text[text.length - 1] === ' ';
  }

  /**
   * Check if text starts with extra space
   */
  static hasLeadingSpace(text: string): boolean {
    return text.length > 0 && text[0] === ' ';
  }

  /**
   * Find duplicate punctuation (e.g., "..", "!!")
   */
  static findDuplicatePunctuation(
    text: string,
  ): Array<{ punctuation: string; position: number }> {
    const issues: Array<{ punctuation: string; position: number }> = [];
    const pattern = /([.,!?;:])\1+/g;
    let match;

    while ((match = pattern.exec(text)) !== null) {
      issues.push({
        punctuation: match[0],
        position: match.index,
      });
    }

    return issues;
  }

  /**
   * Find consecutive dashes (e.g., "--", "---")
   */
  static findConsecutiveDashes(
    text: string,
  ): Array<{ position: number; count: number }> {
    const consecutiveDashes: Array<{ position: number; count: number }> = [];
    const dashRegex = /-{2,}/g;
    let match: RegExpExecArray | null;

    while ((match = dashRegex.exec(text)) !== null) {
      consecutiveDashes.push({
        position: match.index,
        count: match[0].length,
      });
    }

    return consecutiveDashes;
  }

  /**
   * Find en-dashes and em-dashes (special Unicode dash characters)
   * En-dash: – (U+2013)
   * Em-dash: — (U+2014)
   */
  // static findSpecialDashes(text: string): Array<{ position: number; dashType: string; character: string }> {
  //   const specialDashes: Array<{ position: number; dashType: string; character: string }> = [];

  //   for (let i = 0; i < text.length; i++) {
  //     const char = text[i];
  //     const charCode = text.charCodeAt(i);

  //     if (charCode === 0x2013) {
  //       // En-dash (–)
  //       specialDashes.push({
  //         position: i,
  //         dashType: 'en-dash',
  //         character: char,
  //       });
  //     } else if (charCode === 0x2014) {
  //       // Em-dash (—)
  //       specialDashes.push({
  //         position: i,
  //         dashType: 'em-dash',
  //         character: char,
  //       });
  //     }
  //   }

  //   return specialDashes;
  // }
}
