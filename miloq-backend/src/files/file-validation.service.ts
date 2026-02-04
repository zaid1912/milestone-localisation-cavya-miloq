import { Injectable, BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { parse } from 'csv-parse/sync';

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
      if (!content.includes('<trans-unit') && !content.includes('<transunit')) {
        errors.push(
          'XLIFF file must contain translation units (<trans-unit> or <transunit>)',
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
   * Validates XLSX/XLS term list content by converting to CSV format first
   * with proper UTF-8 encoding preservation
   */
  validateXLSXContent(buffer: Buffer): {
    isValid: boolean;
    errors: string[];
    csvContent?: string;
  } {
    const errors: string[] = [];

    try {
      // Parse the XLSX file with UTF-8 encoding
      const workbook = XLSX.read(buffer, {
        type: 'buffer',
        codepage: 65001, // UTF-8
      });

      // Check if workbook has sheets
      if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
        errors.push('XLSX file contains no worksheets');
        return { isValid: false, errors };
      }

      // Get the first worksheet
      const worksheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[worksheetName];

      // Convert to CSV with UTF-8 preservation
      const csvContent = XLSX.utils.sheet_to_csv(worksheet, {
        FS: ',',
        RS: '\n',
        blankrows: false,
      });

      if (!csvContent || csvContent.trim().length === 0) {
        errors.push('XLSX worksheet is empty');
        return { isValid: false, errors };
      }

      // Validate the resulting CSV content
      const csvValidation = this.validateCSVContent(csvContent);

      if (!csvValidation.isValid) {
        errors.push(
          ...csvValidation.errors.map((err) => `XLSX validation: ${err}`),
        );
        return { isValid: false, errors };
      }

      return {
        isValid: true,
        errors: [],
        csvContent,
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
   */
  parseXLIFFContent(content: string): ParsedXliffData {
    const segments: XliffSegment[] = [];
    let sourceLanguage = '';
    let targetLanguage = '';

    // Extract source and target languages
    const sourceLangMatch = content.match(/source-language=["']([^"']+)["']/i);
    const targetLangMatch = content.match(/target-language=["']([^"']+)["']/i);

    if (sourceLangMatch) sourceLanguage = sourceLangMatch[1];
    if (targetLangMatch) targetLanguage = targetLangMatch[1];

    // Extract translation units using regex

    const transUnitRegex =
      /<trans-unit[^>]*?\bid=["']([^"']+)["'][^>]*>([\s\S]*?)<\/trans-unit>/gi;
    let transUnitMatch: RegExpExecArray | null;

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

    return {
      segments,
      sourceLanguage,
      targetLanguage,
    };
  }

  /**
   * Cleans XML text by removing tags and normalizing whitespace
   */
  private cleanXMLText(text: string): string {
    return text
      .replace(/<[^>]*>/g, '') // Remove all XML tags
      .replace(/\s+/g, ' ') // Normalize whitespace
      .trim();
  }

  /**
   * Parses term list content into JSON format using proper CSV parsing
   */
  parseTermListToJSON(
    csvContent: string,
  ): Array<{ source: string; target: string }> {
    console.log(
      '[parseTermListToJSON] Starting CSV parsing, content length:',
      csvContent.length,
    );
    console.log(
      '[parseTermListToJSON] CSV content preview (first 200 chars):',
      csvContent.substring(0, 200),
    );

    try {
      // Parse CSV with proper handling of quotes and commas
      const records = parse(csvContent, {
        columns: false, // Don't use first row as keys, we'll process it manually
        skip_empty_lines: true,
        trim: true,
        relax_quotes: true, // Be lenient with quote handling
        relax_column_count: true, // Allow varying column counts
      });

      console.log(
        '[parseTermListToJSON] Parsed CSV into',
        records.length,
        'rows',
      );

      if (records.length < 2) {
        console.warn(
          '[parseTermListToJSON] CSV has less than 2 rows (header + data)',
        );
        return [];
      }

      // Process header row
      const headers = records[0].map((h) =>
        String(h || '')
          .trim()
          .toLowerCase(),
      );
      console.log('[parseTermListToJSON] Headers:', headers);

      // Find source and target column indices
      let sourceIndex = -1;
      let targetIndex = -1;

      // Look for common patterns
      headers.forEach((header, index) => {
        if (
          header.includes('source') ||
          header.includes('original') ||
          header.includes('from')
        ) {
          sourceIndex = index;
        }
        if (
          header.includes('target') ||
          header.includes('translation') ||
          header.includes('to')
        ) {
          targetIndex = index;
        }
      });

      // If no specific columns found, assume first two columns
      if (sourceIndex === -1 && targetIndex === -1 && headers.length >= 2) {
        console.log(
          '[parseTermListToJSON] No specific column headers found, using first two columns',
        );
        sourceIndex = 0;
        targetIndex = 1;
      }

      console.log(
        `[parseTermListToJSON] Using columns - Source: ${sourceIndex} ("${headers[sourceIndex] || 'N/A'}"), Target: ${targetIndex} ("${headers[targetIndex] || 'N/A'}")`,
      );

      const glossaryPairs: Array<{ source: string; target: string }> = [];

      // Parse data rows (skip header)
      for (let i = 1; i < records.length; i++) {
        const row = records[i];

        if (row.length > Math.max(sourceIndex, targetIndex)) {
          const source = String(row[sourceIndex] || '').trim();
          const target = String(row[targetIndex] || '').trim();

          if (source && target) {
            glossaryPairs.push({ source, target });
            console.log(
              `[parseTermListToJSON] Row ${i}: "${source}" -> "${target}"`,
            );
          } else {
            console.warn(
              `[parseTermListToJSON] Row ${i} skipped - empty source or target`,
            );
          }
        } else {
          console.warn(
            `[parseTermListToJSON] Row ${i} skipped - insufficient columns (has ${row.length}, needs ${Math.max(sourceIndex, targetIndex) + 1})`,
          );
        }
      }

      console.log(
        `[parseTermListToJSON] Successfully parsed ${glossaryPairs.length} term pairs`,
      );
      return glossaryPairs;
    } catch (error) {
      console.error('[parseTermListToJSON] Error parsing CSV:', error);
      console.error(
        '[parseTermListToJSON] CSV content preview:',
        csvContent.substring(0, 500),
      );
      return [];
    }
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
}
