import { Injectable, BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { parse as parseCSV } from 'csv-parse/sync';

// Header keywords used for auto-detecting an optional header row in
// bilingual CSV files.
const BILINGUAL_CSV_HEADER_KEYWORDS = new Set<string>([
  // Generic column labels
  'source',
  'target',
  'original',
  'translation',
  'translated',
  'from',
  'to',
  'src',
  'tgt',
  // Common language names (lowercase)
  'english',
  'spanish',
  'french',
  'german',
  'italian',
  'portuguese',
  'dutch',
  'polish',
  'russian',
  'ukrainian',
  'czech',
  'slovak',
  'hungarian',
  'romanian',
  'bulgarian',
  'greek',
  'turkish',
  'arabic',
  'hebrew',
  'persian',
  'urdu',
  'hindi',
  'bengali',
  'tamil',
  'telugu',
  'punjabi',
  'gujarati',
  'marathi',
  'nepali',
  'chinese',
  'japanese',
  'korean',
  'thai',
  'vietnamese',
  'indonesian',
  'malay',
  'tagalog',
  'swahili',
  'afrikaans',
  // ISO 639-1 language codes (commonly used in XLIFF and bilingual CSV headers)
  'en',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'nl',
  'pl',
  'ru',
  'uk',
  'cs',
  'sk',
  'hu',
  'ro',
  'bg',
  'el',
  'tr',
  'ar',
  'he',
  'fa',
  'ur',
  'hi',
  'bn',
  'ta',
  'te',
  'pa',
  'gu',
  'mr',
  'ne',
  'zh',
  'ja',
  'ko',
  'th',
  'vi',
  'id',
  'ms',
  'tl',
  'sw',
  'af',
  'da',
  'sv',
  'no',
  'fi',
  'et',
  'lv',
  'lt',
  'sl',
  'hr',
  'sr',
  'mk',
  'sq',
  'ka',
  'hy',
  'az',
  'kk',
  'uz',
  'mn',
  'my',
  'km',
  'lo',
]);

export interface XliffSegment {
  segmentId: string;
  sourceText: string;
  targetText: string;
}

export interface ParsedXliffData {
  segments: XliffSegment[];
  sourceLanguage: string;
  targetLanguage: string;
}

@Injectable()
export class FileValidationService {
  /**
   * Validates XLIFF file content
   */
  validateXLIFFContent(content: string): {
    isValid: boolean;
    errors: string[];
    sourceLanguage?: string;
    targetLanguage?: string;
  } {
    const errors: string[] = [];
    let sourceLanguage: string | undefined;
    let targetLanguage: string | undefined;

    try {
      // Check if content is not empty
      if (!content || content.trim().length === 0) {
        errors.push('XLIFF file content is empty');
        return { isValid: false, errors };
      }

      // Check if it's valid XML
      if (!this.isValidXML(content)) {
        errors.push('File is not valid XML format');
        return { isValid: false, errors };
      }

      // Check if it contains XLIFF structure
      if (!content.includes('<xliff') && !content.includes('</xliff>')) {
        errors.push(
          'File does not contain XLIFF structure (missing <xliff> tags)',
        );
      }

      // Extract source and target languages from XLIFF attributes
      const sourceLangMatch = content.match(
        /source-language=["']([^"']+)["']/i,
      );
      const targetLangMatch = content.match(
        /target-language=["']([^"']+)["']/i,
      );

      if (sourceLangMatch) {
        sourceLanguage = sourceLangMatch[1];
      }
      if (targetLangMatch) {
        targetLanguage = targetLangMatch[1];
      }

      // Check for translation units (more flexible)
      // XLIFF 1.x uses <trans-unit>, XLIFF 2.0 uses <unit>
      if (
        !content.includes('<trans-unit') &&
        !content.includes('<transunit') &&
        !content.includes('<unit')
      ) {
        errors.push(
          'XLIFF file must contain translation units (<trans-unit>, <transunit>, or <unit>)',
        );
      }

      // Check for file information - be more flexible about language detection
      if (!sourceLanguage && !targetLanguage) {
        // Try alternative patterns
        const altSourceMatch = content.match(/source-lang=["']([^"']+)["']/i);
        const altTargetMatch = content.match(/target-lang=["']([^"']+)["']/i);

        if (altSourceMatch) sourceLanguage = altSourceMatch[1];
        if (altTargetMatch) targetLanguage = altTargetMatch[1];
      }

      // If still no languages found, try to detect from content structure
      if (!sourceLanguage && !targetLanguage) {
        // Look for common language patterns in the content
        const langPatterns = [
          /<source[^>]*>([^<]+)<\/source>/gi,
          /<target[^>]*>([^<]+)<\/target>/gi,
          /<original[^>]*>([^<]+)<\/original>/gi,
          /<translation[^>]*>([^<]+)<\/translation>/gi,
        ];

        // Check if any of these patterns exist
        const hasSourceContent = langPatterns.some((pattern) =>
          pattern.test(content),
        );
        if (hasSourceContent) {
          // If we have content but no explicit language attributes, assume it's valid
          sourceLanguage = 'auto-detected';
          targetLanguage = 'auto-detected';
        }
      }

      // Check for basic XLIFF structure elements
      const hasFileElement =
        content.includes('<file') || content.includes('<file-group');
      const hasBodyElement =
        content.includes('<body') || content.includes('<group');

      if (!hasFileElement && !hasBodyElement) {
        errors.push(
          'XLIFF file must contain basic structure elements (<file> or <body>)',
        );
      }

      return {
        isValid: errors.length === 0,
        errors,
        sourceLanguage,
        targetLanguage,
      };
    } catch (error) {
      errors.push(`XLIFF validation error: ${error.message}`);
      return { isValid: false, errors, sourceLanguage, targetLanguage };
    }
  }

  /**
   * Validates XLSX/XLS term list content and extracts data as JSON
   * Uses sheet_to_json to preserve UTF-8 encoding for non-ASCII characters
   */
  validateXLSXContent(buffer: Buffer): {
    isValid: boolean;
    errors: string[];
    csvContent?: string;
    jsonData?: any[][];
  } {
    const errors: string[] = [];

    try {
      // Parse the XLSX file with explicit UTF-8 handling
      const workbook = XLSX.read(buffer, { type: 'buffer', codepage: 65001 });

      // Check if workbook has sheets
      if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
        errors.push('XLSX file contains no worksheets');
        return { isValid: false, errors };
      }

      // Get the first worksheet
      const worksheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[worksheetName];

      // Use sheet_to_json with header:1 to get raw array data (preserves UTF-8)
      const jsonData = XLSX.utils.sheet_to_json<any[]>(worksheet, {
        header: 1,
        defval: '',
        raw: false, // Convert all values to strings
      });

      if (!jsonData || jsonData.length === 0) {
        errors.push('XLSX worksheet is empty');
        return { isValid: false, errors };
      }

      if (jsonData.length < 2) {
        errors.push('XLSX file must have at least 2 rows (header + data)');
        return { isValid: false, errors };
      }

      // Also generate CSV for backward compatibility
      const csvContent = XLSX.utils.sheet_to_csv(worksheet);

      return {
        isValid: true,
        errors: [],
        csvContent,
        jsonData,
      };
    } catch (error) {
      errors.push(`XLSX parsing error: ${error.message}`);
      return { isValid: false, errors };
    }
  }

  /**
   * Validates CSV term list content
   */
  validateCSVContent(content: string): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];

    try {
      // Check if content is not empty
      if (!content || content.trim().length === 0) {
        errors.push('CSV file content is empty');
        return { isValid: false, errors };
      }

      // Split into lines
      const lines = content
        .split('\n')
        .filter((line) => line.trim().length > 0);

      if (lines.length < 2) {
        errors.push('CSV file must have at least 2 lines (header + data)');
        return { isValid: false, errors };
      }

      // Basic header structure check - just ensure we have at least one column
      const header = lines[0].split(',').map((col) => col.trim());

      if (header.length < 1) {
        errors.push('CSV must have at least one column in the header');
      }

      // Check if there's actual data
      const dataLines = lines.slice(1);
      if (dataLines.length === 0) {
        errors.push('CSV file must contain at least one data row');
      }

      // Column count validation removed - CSV can have varying column counts

      return {
        isValid: errors.length === 0,
        errors,
      };
    } catch (error) {
      errors.push(`CSV validation error: ${error.message}`);
      return { isValid: false, errors };
    }
  }

  /**
   * Basic XML validation
   */
  private isValidXML(content: string): boolean {
    try {
      // Simple XML structure check
      const trimmed = content.trim();

      // Must start with XML declaration or root element
      if (!trimmed.startsWith('<?xml') && !trimmed.startsWith('<')) {
        return false;
      }

      // Must have matching opening/closing tags
      const openTags = (content.match(/<[^/][^>]*>/g) || []).length;
      const closeTags = (content.match(/<\/[^>]*>/g) || []).length;

      // Rough check - in real implementation, you'd use a proper XML parser
      return openTags > 0 && closeTags > 0;
    } catch {
      return false;
    }
  }

  /**
   * Validates file based on its type
   */
  validateFileContent(
    type: string,
    content: string,
  ): { isValid: boolean; errors: string[] } {
    switch (type) {
      case 'xliff':
        return this.validateXLIFFContent(content);
      case 'termList':
        return this.validateCSVContent(content);
      case 'styleGuide':
        // Style guide is just text, minimal validation
        if (!content || content.trim().length < 10) {
          return {
            isValid: false,
            errors: ['Style guide must be at least 10 characters long'],
          };
        }
        return { isValid: true, errors: [] };
      default:
        return { isValid: true, errors: [] };
    }
  }

  /**
   * Parses XLIFF content and extracts segments data
   * Supports: Standard XLIFF 1.x, XLIFF 2.0, SDLXLIFF (SDL Trados), and MXLIFF (memoQ)
   */
  parseXLIFFContent(content: string): ParsedXliffData {
    const segments: XliffSegment[] = [];
    let sourceLanguage = '';
    let targetLanguage = '';

    // Extract source and target languages
    // XLIFF 1.x uses source-language/target-language
    // XLIFF 2.0 uses srcLang/trgLang
    const sourceLangMatch =
      content.match(/source-language=["']([^"']+)["']/i) ||
      content.match(/srcLang=["']([^"']+)["']/i);
    const targetLangMatch =
      content.match(/target-language=["']([^"']+)["']/i) ||
      content.match(/trgLang=["']([^"']+)["']/i);

    if (sourceLangMatch) sourceLanguage = sourceLangMatch[1];
    if (targetLangMatch) targetLanguage = targetLangMatch[1];

    // Detect mxliff format (memoQ XLIFF or Phrase/Memsource XLIFF)
    // These formats use standard <trans-unit>/<source>/<target> structure
    // and should NOT be routed through the SDLXLIFF parser
    const isMXLIFF =
      content.includes('xmlns:mq=') || // memoQ XLIFF
      content.includes('MQXliff') || // memoQ XLIFF alternative
      content.includes('memsource.com') || // Phrase/Memsource XLIFF
      content.includes('mxlf/2.0'); // Phrase/Memsource mxlf namespace URI

    // Detect SDLXLIFF format (SDL Trados) - only for genuine SDL files, not mxliff
    const isSDLXLIFF =
      !isMXLIFF &&
      (content.includes('xmlns:sdl="http://sdl.com/FileTypes/SdlXliff/1.0"') ||
        content.includes('<sdl:seg') ||
        content.includes('<mrk mtype="seg"'));

    if (isMXLIFF) {
      console.log(
        'MXLIFF (memoQ) format detected - using mxliff-specific parser',
      );
      return this.parseMXLIFFContent(content, sourceLanguage, targetLanguage);
    }

    if (isSDLXLIFF) {
      console.log('SDLXLIFF format detected - using SDL-specific parser');
      return this.parseSDLXLIFFContent(content, sourceLanguage, targetLanguage);
    }

    // Extract translation units using regex
    // XLIFF 1.x uses <trans-unit>, XLIFF 2.0 uses <unit>
    const transUnitRegex =
      /<trans-unit[^>]*?\bid=["']([^"']+)["'][^>]*>([\s\S]*?)<\/trans-unit>/gi;
    const unitRegex =
      /<unit[^>]*?\bid=["']([^"']+)["'][^>]*>([\s\S]*?)<\/unit>/gi;

    let transUnitMatch: RegExpExecArray | null;

    // Parse XLIFF 1.x <trans-unit> elements
    while ((transUnitMatch = transUnitRegex.exec(content)) !== null) {
      const segmentId = transUnitMatch[1];
      const unitContent = transUnitMatch[2];

      // Extract source text
      const sourceMatch = unitContent.match(
        /<source[^>]*>([\s\S]*?)<\/source>/i,
      );
      const targetMatch = unitContent.match(
        /<target[^>]*>([\s\S]*?)<\/target>/i,
      );

      if (sourceMatch) {
        const sourceText = this.cleanXMLText(sourceMatch[1]);
        const targetText = targetMatch ? this.cleanXMLText(targetMatch[1]) : '';

        segments.push({
          segmentId,
          sourceText,
          targetText,
        });
      }
    }

    // Parse XLIFF 2.0 <unit> elements
    while ((transUnitMatch = unitRegex.exec(content)) !== null) {
      const segmentId = transUnitMatch[1];
      const unitContent = transUnitMatch[2];

      // XLIFF 2.0 may have <segment> wrapper
      const segmentContent = unitContent.match(
        /<segment[^>]*>([\s\S]*?)<\/segment>/i,
      );
      const contentToSearch = segmentContent ? segmentContent[1] : unitContent;

      // Extract source and target text
      const sourceMatch = contentToSearch.match(
        /<source[^>]*>([\s\S]*?)<\/source>/i,
      );
      const targetMatch = contentToSearch.match(
        /<target[^>]*>([\s\S]*?)<\/target>/i,
      );

      if (sourceMatch) {
        const sourceText = this.cleanXMLText(sourceMatch[1]);
        const targetText = targetMatch ? this.cleanXMLText(targetMatch[1]) : '';

        segments.push({
          segmentId,
          sourceText,
          targetText,
        });
      }
    }

    return {
      segments,
      sourceLanguage,
      targetLanguage,
    };
  }

  /**
   * Parses MXLIFF (memoQ XLIFF) content
   * memoQ format uses <seg-source> with <mrk mtype="seg"> for source segmentation,
   * but <target> may be plain text OR also have <mrk> elements.
   * This parser processes per-trans-unit and handles both cases.
   */
  private parseMXLIFFContent(
    content: string,
    sourceLanguage: string,
    targetLanguage: string,
  ): ParsedXliffData {
    const segments: XliffSegment[] = [];
    let segmentCounter = 0;

    // Process each <trans-unit> individually
    const transUnitRegex = /<trans-unit[^>]*>([\s\S]*?)<\/trans-unit>/gi;
    let tuMatch: RegExpExecArray | null;

    while ((tuMatch = transUnitRegex.exec(content)) !== null) {
      const tuContent = tuMatch[1];

      // Get source text - prefer <seg-source> mrk elements, fall back to <source>
      const segSourceMatch = tuContent.match(
        /<seg-source[^>]*>([\s\S]*?)<\/seg-source>/i,
      );
      const plainSourceMatch = tuContent.match(
        /<source[^>]*>([\s\S]*?)<\/source>/i,
      );
      const targetMatch = tuContent.match(/<target[^>]*>([\s\S]*?)<\/target>/i);

      // Extract target text - clean all XML tags (handles both mrk-wrapped and plain text)
      const rawTargetContent = targetMatch ? targetMatch[1] : '';
      const targetText = this.cleanXMLText(rawTargetContent);

      if (segSourceMatch) {
        // memoQ with <seg-source>: extract individual <mrk mtype="seg"> segments
        const mrkRegex =
          /<mrk[^>]+mtype=["']seg["'][^>]*mid=["'](\d+)["'][^>]*>([\s\S]*?)<\/mrk>/gi;
        let mrkMatch: RegExpExecArray | null;
        const sourceMrks: Array<{ mid: string; text: string }> = [];

        while ((mrkMatch = mrkRegex.exec(segSourceMatch[1])) !== null) {
          sourceMrks.push({
            mid: mrkMatch[1],
            text: this.cleanXMLText(mrkMatch[2]),
          });
        }

        // Also try mtype before mid order
        if (sourceMrks.length === 0) {
          const mrkRegex2 =
            /<mrk[^>]+mid=["'](\d+)["'][^>]*mtype=["']seg["'][^>]*>([\s\S]*?)<\/mrk>/gi;
          let mrkMatch2: RegExpExecArray | null;
          while ((mrkMatch2 = mrkRegex2.exec(segSourceMatch[1])) !== null) {
            sourceMrks.push({
              mid: mrkMatch2[1],
              text: this.cleanXMLText(mrkMatch2[2]),
            });
          }
        }

        if (sourceMrks.length > 0) {
          // Try to find mrk-wrapped targets for each source mrk
          const targetMrks = new Map<string, string>();
          if (rawTargetContent) {
            const targetMrkRegex1 =
              /<mrk[^>]+mtype=["']seg["'][^>]*mid=["'](\d+)["'][^>]*>([\s\S]*?)<\/mrk>/gi;
            let tMrkMatch: RegExpExecArray | null;
            while (
              (tMrkMatch = targetMrkRegex1.exec(rawTargetContent)) !== null
            ) {
              targetMrks.set(tMrkMatch[1], this.cleanXMLText(tMrkMatch[2]));
            }
            if (targetMrks.size === 0) {
              const targetMrkRegex2 =
                /<mrk[^>]+mid=["'](\d+)["'][^>]*mtype=["']seg["'][^>]*>([\s\S]*?)<\/mrk>/gi;
              let tMrkMatch2: RegExpExecArray | null;
              while (
                (tMrkMatch2 = targetMrkRegex2.exec(rawTargetContent)) !== null
              ) {
                targetMrks.set(tMrkMatch2[1], this.cleanXMLText(tMrkMatch2[2]));
              }
            }
          }

          for (const sourceMrk of sourceMrks) {
            segmentCounter++;
            // Use mrk-specific target if found, otherwise use full plain target text
            const segTargetText =
              targetMrks.get(sourceMrk.mid) ||
              (sourceMrks.length === 1 ? targetText : '');
            segments.push({
              segmentId: sourceMrk.mid,
              sourceText: sourceMrk.text,
              targetText: segTargetText,
            });
          }
          continue;
        }
      }

      // Fallback: use plain <source> and <target> (standard XLIFF style)
      if (plainSourceMatch) {
        const sourceText = this.cleanXMLText(plainSourceMatch[1]);
        if (sourceText) {
          segmentCounter++;
          segments.push({
            segmentId: String(segmentCounter),
            sourceText,
            targetText,
          });
        }
      }
    }

    console.log(`MXLIFF parser extracted ${segments.length} segments`);

    return {
      segments,
      sourceLanguage,
      targetLanguage,
    };
  }

  /**
   * Parses SDLXLIFF (SDL Trados) content
   * SDLXLIFF stores multiple segments within a single <trans-unit> using <mrk> markers
   * Segments are contained in <seg-source> and <seg> (or <target>) tags
   *
   * Targets may contain nested <mrk> elements for tracked changes
   * (mtype="x-sdl-added" / "x-sdl-deleted"), so the segment marker must be
   * matched with depth-aware scanning rather than a non-greedy regex
   */
  private parseSDLXLIFFContent(
    content: string,
    sourceLanguage: string,
    targetLanguage: string,
  ): ParsedXliffData {
    const segments: XliffSegment[] = [];

    const segmentOpenRegex =
      /<mrk\s+mtype=["']seg["']\s+mid=["'](\d+)["'][^>]*?>/gi;

    let openMatch: RegExpExecArray | null;
    const segmentPairs = new Map<
      string,
      { source?: string; target?: string }
    >();

    while ((openMatch = segmentOpenRegex.exec(content)) !== null) {
      const segmentId = openMatch[1];
      const contentStart = openMatch.index + openMatch[0].length;
      const closeIdx = this.findMatchingMrkClose(content, contentStart);
      if (closeIdx === -1) continue;

      const segmentContent = content.substring(contentStart, closeIdx);

      segmentOpenRegex.lastIndex = closeIdx + '</mrk>'.length;

      // Determine if this is inside <seg-source> or <target>
      const beforeMatch = content.substring(0, openMatch.index);
      const lastSegSourceTag = beforeMatch.lastIndexOf('<seg-source');
      const lastSegSourceCloseTag = beforeMatch.lastIndexOf('</seg-source>');
      const lastSegTag = beforeMatch.lastIndexOf('<seg ');
      const lastSegCloseTag = beforeMatch.lastIndexOf('</seg>');
      const lastTargetTag = beforeMatch.lastIndexOf('<target');
      const lastTargetCloseTag = beforeMatch.lastIndexOf('</target>');

      const isInSegSource = lastSegSourceTag > lastSegSourceCloseTag;
      const isInSeg =
        lastSegTag > lastSegCloseTag || lastTargetTag > lastTargetCloseTag;

      if (!segmentPairs.has(segmentId)) {
        segmentPairs.set(segmentId, {});
      }
      const pair = segmentPairs.get(segmentId)!;

      const resolved = isInSeg
        ? this.applySdlTrackedChanges(segmentContent)
        : segmentContent;
      const cleanedText = this.cleanXMLText(resolved);

      if (isInSegSource) {
        pair.source = cleanedText;
      } else if (isInSeg) {
        pair.target = cleanedText;
      }
    }

    // Convert segment pairs to array
    for (const [segmentId, pair] of segmentPairs.entries()) {
      if (pair.source) {
        segments.push({
          segmentId,
          sourceText: pair.source,
          targetText: pair.target || '',
        });
      }
    }

    console.log(
      `SDLXLIFF parser extracted ${segments.length} segments from ${segmentPairs.size} segment pairs`,
    );

    return {
      segments,
      sourceLanguage,
      targetLanguage,
    };
  }

  private cleanXMLText(text: string): string {
    return text
      .replace(/<[^>]*>/g, '') // Remove all XML tags
      .replace(/&amp;/g, '&') // Decode HTML entities
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");
  }

  private findMatchingMrkClose(content: string, startIdx: number): number {
    let depth = 1;
    let i = startIdx;
    const openRe = /<mrk\b[^>]*>/gi;
    const close = '</mrk>';
    while (i < content.length) {
      openRe.lastIndex = i;
      const nextOpen = openRe.exec(content);
      const nextClose = content.indexOf(close, i);
      if (nextClose === -1) return -1;
      if (nextOpen && nextOpen.index < nextClose) {
        // Self-closing <mrk .../> doesn't open a new scope
        if (!nextOpen[0].endsWith('/>')) depth++;
        i = nextOpen.index + nextOpen[0].length;
      } else {
        depth--;
        if (depth === 0) return nextClose;
        i = nextClose + close.length;
      }
    }
    return -1;
  }

  private applySdlTrackedChanges(text: string): string {
    return text
      .replace(
        /<mrk\b[^>]*\bmtype=["']x-sdl-deleted["'][^>]*>[\s\S]*?<\/mrk>/gi,
        '',
      )
      .replace(
        /<mrk\b[^>]*\bmtype=["']x-sdl-added["'][^>]*>([\s\S]*?)<\/mrk>/gi,
        '$1',
      );
  }

  /**
   * Parses term list from JSON array data (from sheet_to_json)
   * This method preserves UTF-8 encoding for non-ASCII characters like Hindi
   */
  parseTermListFromJSON(
    jsonData: any[][],
  ): Array<{ source: string; target: string }> {
    if (!jsonData || jsonData.length < 2) {
      return [];
    }

    const headers = (jsonData[0] || []).map((h: any) =>
      String(h || '')
        .trim()
        .toLowerCase(),
    );
    const glossaryPairs: Array<{ source: string; target: string }> = [];

    // Find source and target column indices
    let sourceIndex = -1;
    let targetIndex = -1;

    // Look for common patterns
    headers.forEach((header, index) => {
      if (
        header.includes('source') ||
        header.includes('original') ||
        header.includes('from') ||
        header.includes('english')
      ) {
        sourceIndex = index;
      }
      if (
        header.includes('target') ||
        header.includes('translation') ||
        header.includes('to') ||
        header.includes('hindi') ||
        header.includes('translated')
      ) {
        targetIndex = index;
      }
    });

    // If no specific columns found, assume first two columns
    if (sourceIndex === -1 && targetIndex === -1 && headers.length >= 2) {
      sourceIndex = 0;
      targetIndex = 1;
    }

    // Parse data rows (skip header at index 0)
    for (let i = 1; i < jsonData.length; i++) {
      const row = jsonData[i] || [];
      const source = String(row[sourceIndex] || '').trim();
      const target = String(row[targetIndex] || '').trim();

      if (source && target) {
        glossaryPairs.push({
          source: source.replace(/^["']|["']$/g, ''), // Remove surrounding quotes
          target: target.replace(/^["']|["']$/g, ''), // Remove surrounding quotes
        });
      }
    }

    return glossaryPairs;
  }

  /**
   * Parses term list content into JSON format (CSV fallback)
   */
  parseTermListToJSON(
    csvContent: string,
  ): Array<{ source: string; target: string }> {
    const lines = csvContent
      .split('\n')
      .filter((line) => line.trim().length > 0);

    if (lines.length < 2) {
      return [];
    }

    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const glossaryPairs: Array<{ source: string; target: string }> = [];

    // Find source and target column indices
    let sourceIndex = -1;
    let targetIndex = -1;

    // Look for common patterns
    headers.forEach((header, index) => {
      if (
        header.includes('source') ||
        header.includes('original') ||
        header.includes('from') ||
        header.includes('english')
      ) {
        sourceIndex = index;
      }
      if (
        header.includes('target') ||
        header.includes('translation') ||
        header.includes('to') ||
        header.includes('hindi') ||
        header.includes('translated')
      ) {
        targetIndex = index;
      }
    });

    // The keyword lists above only name one target language ('hindi'), so a
    // term list headed "English | French" matches a source column and no
    // target column at all. Resolving only the both-missing case left
    // targetIndex at -1, every row failed the source-and-target test below,
    // and the whole list parsed to zero terms with no error — silently
    // disabling terminology checks for that file. Each side therefore falls
    // back independently: the neighbouring non-empty column, which is the
    // layout every real term list uses.
    const firstNonEmptyOther = (exclude: number, from: number): number => {
      for (let i = from; i < headers.length; i++) {
        if (i !== exclude && headers[i].length > 0) return i;
      }
      for (let i = 0; i < headers.length; i++) {
        if (i !== exclude && headers[i].length > 0) return i;
      }
      return -1;
    };

    if (sourceIndex === -1 && targetIndex === -1 && headers.length >= 2) {
      // Neither side named: assume the conventional source-then-target order.
      sourceIndex = 0;
      targetIndex = 1;
    } else if (targetIndex === -1 && sourceIndex !== -1) {
      targetIndex = firstNonEmptyOther(sourceIndex, sourceIndex + 1);
    } else if (sourceIndex === -1 && targetIndex !== -1) {
      sourceIndex = firstNonEmptyOther(targetIndex, 0);
    }

    // A single-column sheet has no pair to read. Bail out explicitly rather
    // than indexing with -1 and relying on the resulting undefined.
    if (sourceIndex === -1 || targetIndex === -1) {
      return [];
    }

    // Parse data rows
    for (let i = 1; i < lines.length; i++) {
      const columns = lines[i].split(',').map((col) => col.trim());

      if (columns.length > Math.max(sourceIndex, targetIndex)) {
        const source = columns[sourceIndex] || '';
        const target = columns[targetIndex] || '';

        if (source && target) {
          glossaryPairs.push({
            source: source.replace(/^["']|["']$/g, ''), // Remove surrounding quotes
            target: target.replace(/^["']|["']$/g, ''), // Remove surrounding quotes
          });
        }
      }
    }

    return glossaryPairs;
  }

  /**
   * Provides helpful XLIFF validation tips
   */
  getXLIFFValidationTips(): string {
    return `
XLIFF/SDLXLIFF File Validation Tips:

1. **Basic Structure**: File should contain <xliff> root element
2. **Language Attributes**: Include source-language and target-language attributes
3. **Translation Units**: Use <trans-unit> elements for each translatable segment
4. **File Elements**: Include <file> or <file-group> elements
5. **Body Content**: Use <body> or <group> elements for content organization

Supported Formats:
- Standard XLIFF (.xliff, .xlf)
- SDL Trados XLIFF (.sdlxliff) - includes SDL-specific metadata that is preserved
- .mxliff file


Example XLIFF Structure:
<?xml version="1.0" encoding="UTF-8"?>
<xliff version="2.0" srcLang="en" trgLang="es">
  <file id="1" source-language="en" target-language="es">
    <body>
      <trans-unit id="1">
        <source>Hello world</source>
        <target>Hola mundo</target>
      </trans-unit>
    </body>
  </file>
</xliff>

Common Issues:
- Missing source-language or target-language attributes
- Incorrect XML structure
- Missing translation units
- Invalid file encoding
    `;
  }

  /**
   * Lightweight validation of a bilingual CSV file (source/target columns).
   * This is a different format from term-list CSVs - it represents the source
   * file for QA analysis and must have exactly 2 columns of segment data.
   *
   * Used for CavyaQA CSV uploads as an alternative to XLIFF.
   */
  validateBilingualCSVContent(content: string): {
    isValid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];

    if (!content || content.trim().length === 0) {
      errors.push('CSV file is empty');
      return { isValid: false, errors };
    }

    // Try a parse to surface any structural errors early
    try {
      const rows: string[][] = parseCSV(content, {
        skip_empty_lines: true,
        relax_column_count: true,
        bom: true,
        // Tolerate malformed quoting (e.g. a stray ";" after a closing quote). Without this the parser hard-fails
        // with CSV_INVALID_CLOSING_QUOTE. The residual junk is cleaned at
        // parse time in parseCSVForBilingual via cleanBilingualCell().
        relax_quotes: true,
      });

      if (!rows || rows.length === 0) {
        errors.push('CSV file contains no rows');
        return { isValid: false, errors };
      }

      // We need at least 1 data row. If there's exactly 1 row and it looks
      // like a header, that's also an error (header but no data).
      if (rows.length === 1 && this.looksLikeBilingualHeader(rows[0])) {
        errors.push('CSV file contains only a header row, no data');
        return { isValid: false, errors };
      }

      // Check at least one row has 2+ non-empty cells
      const hasValidRow = rows.some(
        (row) =>
          row &&
          row.length >= 2 &&
          (row[0] || '').trim().length > 0 &&
          (row[1] || '').trim().length > 0,
      );

      if (!hasValidRow) {
        errors.push(
          'CSV file must contain at least one row with both source and target text',
        );
        return { isValid: false, errors };
      }
    } catch (error) {
      errors.push(`CSV parsing error: ${(error as Error).message}`);
      return { isValid: false, errors };
    }

    return { isValid: true, errors: [] };
  }

  /**
   * Parses a bilingual CSV file (source/target columns) into the same
   * ParsedXliffData shape that XLIFF parsing produces.
   *
   * Format expectations:
   * - Column 1: source text
   * - Column 2: target text
   * - Header row optional (auto-detected and skipped)
   * - segmentId is assigned by data-row order, starting from 1
   *
   * Languages are NOT detected from the file. The caller must provide them
   * (typically from dropdowns the user selected at upload time).
   */
  parseCSVForBilingual(
    content: string,
    sourceLanguage: string,
    targetLanguage: string,
  ): ParsedXliffData {
    const rows: string[][] = parseCSV(content, {
      skip_empty_lines: true,
      relax_column_count: true,
      bom: true,
      // See validateBilingualCSVContent: tolerate malformed quoting instead
      // of throwing. cleanBilingualCell() below removes any residual quotes
      relax_quotes: true,
    });

    if (!rows || rows.length === 0) {
      throw new BadRequestException('CSV file is empty');
    }

    // Auto-detect optional header row
    const startIndex = this.looksLikeBilingualHeader(rows[0]) ? 1 : 0;

    const segments: XliffSegment[] = [];
    for (let i = startIndex; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length < 2) continue;

      const sourceText = this.cleanBilingualCell(row[0]);
      const targetText = this.cleanBilingualCell(row[1]);

      // Skip rows with no source text (no segment to QA)
      if (!sourceText) continue;

      segments.push({
        segmentId: String(segments.length + 1),
        sourceText,
        targetText,
      });
    }

    if (segments.length === 0) {
      throw new BadRequestException(
        'CSV contains no valid data rows (need at least one row with non-empty source text)',
      );
    }

    return {
      segments,
      sourceLanguage,
      targetLanguage,
    };
  }

  /**
   * Normalises a single CSV cell coming out of the (lenient) bilingual parser.
   *
   * With `relax_quotes: true`, a malformed field such as `"Política";` is
   * returned verbatim (leading quote, closing quote, and the stray trailing
   * `;` all preserved) rather than throwing.
   */
  private cleanBilingualCell(value: string | undefined | null): string {
    let v = (value || '').trim();

    if (v.startsWith('"')) {
      const closingIdx = v.indexOf('"', 1);
      v = closingIdx !== -1 ? v.slice(1, closingIdx) : v.slice(1);
    }

    return v.trim();
  }

  /**
   * Heuristic: does row 1 look like a header rather than data?
   *
   * A row is considered a header if both cells are short (<50 chars) and
   * at least one cell matches a known header keyword (case-insensitive).
   */
  private looksLikeBilingualHeader(row: string[]): boolean {
    if (!row || row.length < 2) return false;

    const cell1 = (row[0] || '').trim();
    const cell2 = (row[1] || '').trim();

    // Long cells are unlikely to be headers
    if (cell1.length > 50 || cell2.length > 50) return false;
    if (cell1.length === 0 && cell2.length === 0) return false;

    const cell1Lower = cell1.toLowerCase();
    const cell2Lower = cell2.toLowerCase();

    return (
      BILINGUAL_CSV_HEADER_KEYWORDS.has(cell1Lower) ||
      BILINGUAL_CSV_HEADER_KEYWORDS.has(cell2Lower)
    );
  }
}
