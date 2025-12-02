/**
 * Token Estimation Utilities
 *
 * Simple utilities for estimating token counts based on file size and language
 */

/**
 * Estimate token count based on file size and language
 *
 * @param fileSizeBytes - File size in bytes
 * @param language - The language of the document (affects tokenization ratio)
 * @returns Estimated token count
 */
export function estimateTokensFromFileSize(
  fileSizeBytes: number,
  language: string = "English"
): number {
  // Token-to-character ratios vary by language
  // These are approximate ratios based on empirical data
  const languageRatios: Record<string, number> = {
    English: 0.25, // ~4 characters per token
    Russian: 0.4, // ~2.5 characters per token (Cyrillic is less efficient)
    Chinese: 0.5, // ~2 characters per token
    Japanese: 0.5,
    Korean: 0.45,
    Arabic: 0.4,
    French: 0.28,
    German: 0.28,
    Spanish: 0.28,
    Portuguese: 0.28,
    Italian: 0.28,
  };

  const ratio = languageRatios[language] || 0.25; // Default to English ratio

  // Rough estimation: PDF files contain ~60% text content
  // Average character per byte ratio for PDFs is ~0.6
  const estimatedCharacters = fileSizeBytes * 0.6;

  return Math.ceil(estimatedCharacters * ratio);
}

/**
 * Estimate token count from text content
 *
 * @param text - The text content to estimate tokens for
 * @param language - The language of the text (affects tokenization ratio)
 * @returns Estimated token count
 */
export function estimateTokensFromText(
  text: string,
  language: string = "English"
): number {
  // Token-to-character ratios vary by language
  const languageRatios: Record<string, number> = {
    English: 0.25, // ~4 characters per token
    Russian: 0.4, // ~2.5 characters per token (Cyrillic is less efficient)
    Chinese: 0.5, // ~2 characters per token
    Japanese: 0.5,
    Korean: 0.45,
    Arabic: 0.4,
    French: 0.28,
    German: 0.28,
    Spanish: 0.28,
    Portuguese: 0.28,
    Italian: 0.28,
  };

  const ratio = languageRatios[language] || 0.25; // Default to English ratio
  const characterCount = text.length;

  return Math.ceil(characterCount * ratio);
}
