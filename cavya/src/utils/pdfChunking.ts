/**
 * PDF and Text Chunking Utilities
 *
 * This module provides utilities for splitting large PDF documents and text files into
 * smaller chunks to process within Claude's 1M token context window. Most documents
 * will fit in a single chunk; this chunker only triggers for documents that exceed
 * ~450k tokens, leaving headroom for prompts and output.
 */

import {
  estimateTokensFromFileSize,
  estimateTokensFromText,
} from "./tokenEstimation";

/**
 * Configuration for PDF chunking
 */
export const CHUNKING_CONFIG = {
  // Target token limit per chunk.
  // Lower threshold ensures each chunk completes in ~2-5 min instead of 15-25 min.
  // A 50K token chunk is still large enough for Claude to extract meaningful terms/content,
  // but small enough to avoid very long API call times.
  TARGET_TOKENS_PER_CHUNK: 50000, // 50k tokens per chunk

  // Claude's absolute maximum (1M context window) - but for Sonnet 4 and 4.5 max is 200k
  CLAUDE_MAX_TOKENS: 200000,

  // Minimum chunk size (don't split if smaller)
  MIN_CHUNK_SIZE_BYTES: 50 * 1024, // 50KB

  // Maximum chunks per request
  MAX_CHUNKS: 10,

  CHUNK_CONCURRENCY: 4,
} as const;

/**
 * Calculate optimal chunk configuration for a PDF
 */
export interface ChunkPlan {
  shouldChunk: boolean;
  totalChunks: number;
  estimatedTokensPerChunk: number;
  chunkSizeBytes: number;
  reason: string;
}

/**
 * Determine if a PDF needs chunking and create a plan
 *
 * @param fileSizeBytes - Size of the PDF file in bytes
 * @param sourceLanguage - Language of the document (affects tokenization)
 * @returns Chunking plan
 */
export function createChunkPlan(
  fileSizeBytes: number,
  sourceLanguage: string = "English",
): ChunkPlan {
  // Estimate total tokens for the PDF
  const estimatedTotalTokens = estimateTokensFromFileSize(
    fileSizeBytes,
    sourceLanguage,
  );

  // Check if chunking is needed
  if (estimatedTotalTokens <= CHUNKING_CONFIG.TARGET_TOKENS_PER_CHUNK) {
    return {
      shouldChunk: false,
      totalChunks: 1,
      estimatedTokensPerChunk: estimatedTotalTokens,
      chunkSizeBytes: fileSizeBytes,
      reason: `PDF is small enough (${estimatedTotalTokens.toLocaleString()} tokens) to process in one request`,
    };
  }

  // Calculate number of chunks needed
  const chunksNeeded = Math.ceil(
    estimatedTotalTokens / CHUNKING_CONFIG.TARGET_TOKENS_PER_CHUNK,
  );

  // Cap at maximum chunks
  const totalChunks = Math.min(chunksNeeded, CHUNKING_CONFIG.MAX_CHUNKS);

  // Calculate chunk size in bytes
  const chunkSizeBytes = Math.ceil(fileSizeBytes / totalChunks);

  // Recalculate tokens per chunk
  const tokensPerChunk = estimateTokensFromFileSize(
    chunkSizeBytes,
    sourceLanguage,
  );

  return {
    shouldChunk: true,
    totalChunks,
    estimatedTokensPerChunk: tokensPerChunk,
    chunkSizeBytes,
    reason: `PDF is too large (${estimatedTotalTokens.toLocaleString()} tokens). Splitting into ${totalChunks} chunks of ~${tokensPerChunk.toLocaleString()} tokens each`,
  };
}

/**
 * Calculate chunk plans for multiple PDF files
 */
export interface MultiFileChunkPlan {
  files: Array<{
    index: number;
    fileName: string;
    fileSizeBytes: number;
    plan: ChunkPlan;
  }>;
  totalChunks: number;
  requiresChunking: boolean;
  summary: string;
}

/**
 * Create chunk plans for multiple files
 *
 * @param files - Array of file metadata
 * @param sourceLanguage - Source language
 * @returns Multi-file chunk plan
 */
export function createMultiFileChunkPlan(
  files: Array<{
    index: number;
    fileName: string;
    fileType: string;
    fileSizeBytes: number;
  }>,
  sourceLanguage: string = "English",
): MultiFileChunkPlan {
  const filePlans = files.map((file) => {
    // Only chunk PDF files
    const plan =
      file.fileType === "application/pdf"
        ? createChunkPlan(file.fileSizeBytes, sourceLanguage)
        : {
            shouldChunk: false,
            totalChunks: 1,
            estimatedTokensPerChunk: 0,
            chunkSizeBytes: file.fileSizeBytes,
            reason: "Text file - no chunking needed",
          };

    return {
      index: file.index,
      fileName: file.fileName,
      fileSizeBytes: file.fileSizeBytes,
      plan,
    };
  });

  const totalChunks = filePlans.reduce(
    (sum, fp) => sum + fp.plan.totalChunks,
    0,
  );
  const requiresChunking = filePlans.some((fp) => fp.plan.shouldChunk);

  const summary = requiresChunking
    ? `Processing ${files.length} file(s) in ${totalChunks} chunk(s) due to size constraints`
    : `Processing ${files.length} file(s) without chunking`;

  return {
    files: filePlans,
    totalChunks,
    requiresChunking,
    summary,
  };
}

/**
 * Chunk metadata for tracking
 */
export interface ChunkMetadata {
  fileIndex: number;
  fileName: string;
  chunkIndex: number;
  totalChunks: number;
  startByte: number;
  endByte: number;
  chunkSizeBytes: number;
  isLastChunk: boolean;
}

/**
 * Generate chunk metadata for a file
 *
 * @param fileIndex - Index of the file in the files array
 * @param fileName - Name of the file
 * @param fileSizeBytes - Total size of the file
 * @param totalChunks - Number of chunks to create
 * @returns Array of chunk metadata
 */
export function generateChunkMetadata(
  fileIndex: number,
  fileName: string,
  fileSizeBytes: number,
  totalChunks: number,
): ChunkMetadata[] {
  const chunks: ChunkMetadata[] = [];
  const chunkSizeBytes = Math.ceil(fileSizeBytes / totalChunks);

  for (let i = 0; i < totalChunks; i++) {
    const startByte = i * chunkSizeBytes;
    const endByte = Math.min((i + 1) * chunkSizeBytes, fileSizeBytes);

    chunks.push({
      fileIndex,
      fileName,
      chunkIndex: i,
      totalChunks,
      startByte,
      endByte,
      chunkSizeBytes: endByte - startByte,
      isLastChunk: i === totalChunks - 1,
    });
  }

  return chunks;
}

/**
 * Merge multiple glossary results into one
 *
 * @param glossaries - Array of glossary strings from different chunks
 * @param _sourceLanguage - Source language (reserved for future use)
 * @param _targetLanguages - Target languages (reserved for future use)
 * @returns Merged and deduplicated glossary
 */
export function mergeGlossaries(
  glossaries: string[],
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _sourceLanguage: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _targetLanguages: string[],
): string {
  if (glossaries.length === 0) return "";
  if (glossaries.length === 1) return glossaries[0];

  console.log(
    "Merging glossaries - input lengths:",
    glossaries.map((g) => g.length),
  );

  // For Markdown tables, extract table rows and merge
  const allTableRows: string[] = [];
  const seenTerms = new Set<string>();
  let commonHeader = "";
  let preambleText = "";
  let footerText = "";

  for (let i = 0; i < glossaries.length; i++) {
    const glossary = glossaries[i];
    console.log(
      `Processing glossary ${i + 1}, length: ${glossary.length} chars`,
    );

    // Extract preamble (text before the table)
    const tableStart = glossary.indexOf("|");
    if (tableStart > 0 && i === 0) {
      preambleText = glossary.substring(0, tableStart).trim();
      console.log(`Extracted preamble: ${preambleText.substring(0, 100)}...`);
    }

    // Extract table content
    const lines = glossary.split("\n");
    let inTable = false;
    let headerLine = "";
    let headerFound = false;
    let rowCount = 0;

    for (const line of lines) {
      const trimmedLine = line.trim();

      // Detect table rows (any line starting and ending with |)
      if (trimmedLine.startsWith("|") && trimmedLine.endsWith("|")) {
        if (!headerFound) {
          // First table line is the header
          headerLine = trimmedLine;
          headerFound = true;
          inTable = true;
          continue;
        }

        // Check if it's a separator line (contains dashes)
        if (trimmedLine.includes("---") || trimmedLine.includes("-|-")) {
          if (i === 0 && !commonHeader) {
            commonHeader = headerLine;
            console.log(`Using header: ${commonHeader}`);
          }
          continue;
        }

        // This is a data row
        const columns = trimmedLine
          .split("|")
          .map((c) => c.trim())
          .filter((c) => c);

        // Skip if not enough columns
        if (columns.length < 2) continue;

        // Get term from second column (index 1) as first column is often "Type"
        // But if there are only 2-3 columns, use first column
        const termIndex = columns.length >= 3 ? 1 : 0;
        const term = columns[termIndex]?.toLowerCase().trim();

        // Skip header-like rows, empty terms, and bold markers
        if (
          !term ||
          term === "term" ||
          term === "type of term" ||
          term.includes("**") ||
          term.length < 2
        ) {
          continue;
        }

        // Only add if not seen before (deduplication)
        if (!seenTerms.has(term)) {
          seenTerms.add(term);
          allTableRows.push(trimmedLine);
          rowCount++;
        }
      } else if (inTable && trimmedLine && !trimmedLine.startsWith("|")) {
        // End of table - capture footer
        if (
          trimmedLine.includes("This glossary was generated") ||
          trimmedLine.includes("Cavya.ai")
        ) {
          footerText = trimmedLine;
        }
      }
    }

    console.log(`Extracted ${rowCount} rows from glossary ${i + 1}`);
  }

  console.log(
    `Merged ${allTableRows.length} unique table rows from ${glossaries.length} glossaries`,
  );

  // Reconstruct the merged glossary
  if (allTableRows.length === 0) {
    console.warn(
      "No table rows found in any glossary - returning first glossary as-is",
    );
    return glossaries[0];
  }

  // Generate separator line dynamically based on header column count
  const headerToUse =
    commonHeader || "| Type of Term | Term | Meaning/Context |";
  const columnCount = (headerToUse.match(/\|/g) || []).length - 1;
  const separatorLine =
    "|" +
    Array(columnCount)
      .fill("---")
      .map(() => "--------------|")
      .join("");

  console.log(`Using header: ${headerToUse}`);
  console.log(
    `Generated separator for ${columnCount} columns: ${separatorLine}`,
  );

  const mergedGlossary = [
    preambleText,
    "",
    headerToUse,
    separatorLine,
    ...allTableRows,
    "",
    footerText || "1. This glossary was generated by Cavya.ai",
  ]
    .filter((line) => line !== undefined && line !== null)
    .join("\n");

  console.log("Merged glossary length:", mergedGlossary.length);
  return mergedGlossary;
}

/**
 * Generate a user-friendly progress message
 *
 * @param currentChunk - Current chunk being processed (1-indexed)
 * @param totalChunks - Total number of chunks
 * @param fileName - Name of the file
 * @returns Progress message
 */
export function getChunkingProgressMessage(
  currentChunk: number,
  totalChunks: number,
  fileName?: string,
): string {
  const percentage = Math.round((currentChunk / totalChunks) * 100);
  const fileMsg = fileName ? ` (${fileName})` : "";

  if (currentChunk === 1) {
    return `Processing large document${fileMsg} in ${totalChunks} parts. Starting part 1/${totalChunks}...`;
  } else if (currentChunk === totalChunks) {
    return `Finalizing part ${totalChunks}/${totalChunks}${fileMsg}. Merging results...`;
  } else {
    return `Processing part ${currentChunk}/${totalChunks}${fileMsg} (${percentage}% complete)...`;
  }
}

/**
 * Estimate total processing time for chunked request
 *
 * @param totalChunks - Number of chunks
 * @param avgSecondsPerChunk - Average processing time per chunk
 * @returns Estimated time in seconds
 */
export function estimateChunkingTime(
  totalChunks: number,
  avgSecondsPerChunk: number = 30,
): number {
  // Add overhead for merging and deduplication
  const processingTime = totalChunks * avgSecondsPerChunk;
  const mergingOverhead = Math.min(totalChunks * 2, 10); // Max 10 seconds overhead

  return processingTime + mergingOverhead;
}

/**
 * Run an async mapper over items with a bounded number of concurrent tasks.
 *
 * Results are returned in the SAME order as `items` (regardless of which
 * task finishes first), so chunk ordering is preserved for merging. If any
 * task rejects, the returned promise rejects (matching the previous
 * sequential behavior where one failed chunk failed the whole request).
 *
 * @param items - Items to process
 * @param limit - Maximum number of in-flight tasks at any time
 * @param fn - Async mapper receiving (item, index)
 * @returns Results in input order
 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  const effectiveLimit = Math.max(1, Math.min(limit, items.length));
  let nextIndex = 0;

  const worker = async (): Promise<void> => {
    for (;;) {
      const current = nextIndex++;
      if (current >= items.length) return;
      results[current] = await fn(items[current], current);
    }
  };

  await Promise.all(Array.from({ length: effectiveLimit }, () => worker()));
  return results;
}

/**
 * Check if text content needs chunking based on token count
 *
 * @param content - The text content to check
 * @param sourceLanguage - Language of the content
 * @returns Object with shouldChunk flag and estimated tokens
 */
export function shouldChunkTextContent(
  content: string,
  sourceLanguage: string = "English",
): {
  shouldChunk: boolean;
  estimatedTokens: number;
  totalChunks: number;
} {
  const estimatedTokens = estimateTokensFromText(content, sourceLanguage);

  // Use the same threshold as PDFs - 150k tokens with safety buffer
  if (estimatedTokens <= CHUNKING_CONFIG.TARGET_TOKENS_PER_CHUNK) {
    return {
      shouldChunk: false,
      estimatedTokens,
      totalChunks: 1,
    };
  }

  // Calculate number of chunks needed
  const totalChunks = Math.ceil(
    estimatedTokens / CHUNKING_CONFIG.TARGET_TOKENS_PER_CHUNK,
  );

  return {
    shouldChunk: true,
    estimatedTokens,
    totalChunks: Math.min(totalChunks, CHUNKING_CONFIG.MAX_CHUNKS),
  };
}

/**
 * Split text content into chunks based on token limits
 * Tries to split at natural boundaries (paragraphs, sentences)
 *
 * @param content - The text content to split
 * @param sourceLanguage - Language of the content
 * @param targetChunks - Desired number of chunks
 * @returns Array of text chunks
 */
export function splitTextIntoChunks(
  content: string,
  sourceLanguage: string = "English",
  targetChunks: number,
): string[] {
  if (targetChunks === 1) {
    return [content];
  }

  const chunks: string[] = [];

  // Split by paragraphs first
  const paragraphs = content.split(/\n\n+/);

  let currentChunk = "";
  let currentChunkTokens = 0;

  for (const paragraph of paragraphs) {
    const paragraphWithNewline = paragraph + "\n\n";
    const paragraphTokens = estimateTokensFromText(
      paragraphWithNewline,
      sourceLanguage,
    );

    // If adding this paragraph would exceed the target, start a new chunk
    if (
      currentChunkTokens > 0 &&
      currentChunkTokens + paragraphTokens >
        CHUNKING_CONFIG.TARGET_TOKENS_PER_CHUNK
    ) {
      chunks.push(currentChunk.trim());
      currentChunk = paragraphWithNewline;
      currentChunkTokens = paragraphTokens;
    } else {
      currentChunk += paragraphWithNewline;
      currentChunkTokens += paragraphTokens;
    }
  }

  // Add the last chunk
  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }

  // If we ended up with too few chunks, split the largest chunk
  while (chunks.length < targetChunks && chunks.length > 0) {
    // Find the largest chunk
    let maxIndex = 0;
    let maxLength = chunks[0].length;

    for (let i = 1; i < chunks.length; i++) {
      if (chunks[i].length > maxLength) {
        maxLength = chunks[i].length;
        maxIndex = i;
      }
    }

    // Split the largest chunk in half
    const largeChunk = chunks[maxIndex];
    const midpoint = Math.floor(largeChunk.length / 2);

    // Try to split at a paragraph or sentence boundary near the midpoint
    let splitPoint = midpoint;

    // Look for paragraph break near midpoint
    const beforeMidpoint = largeChunk.substring(
      Math.max(0, midpoint - 500),
      midpoint,
    );
    const afterMidpoint = largeChunk.substring(
      midpoint,
      Math.min(largeChunk.length, midpoint + 500),
    );

    const paragraphBreakBefore = beforeMidpoint.lastIndexOf("\n\n");
    const paragraphBreakAfter = afterMidpoint.indexOf("\n\n");

    if (paragraphBreakAfter !== -1 && paragraphBreakAfter < 500) {
      splitPoint = midpoint + paragraphBreakAfter + 2;
    } else if (paragraphBreakBefore !== -1) {
      splitPoint = midpoint - (beforeMidpoint.length - paragraphBreakBefore);
    }

    const firstHalf = largeChunk.substring(0, splitPoint).trim();
    const secondHalf = largeChunk.substring(splitPoint).trim();

    chunks[maxIndex] = firstHalf;
    chunks.splice(maxIndex + 1, 0, secondHalf);
  }

  console.log(
    `Split text into ${chunks.length} chunks with sizes:`,
    chunks.map((c) => c.length),
  );

  return chunks;
}
