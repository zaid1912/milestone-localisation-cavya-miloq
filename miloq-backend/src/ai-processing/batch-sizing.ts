export interface BatchSizeInputs {
  /** Upper bound from the target language's script (Arabic 10, non-Roman 15, Roman 80). */
  scriptCap: number;
  /** Upper bound from the prompt's input-token budget. */
  inputCap: number;
  /** The provider's configured max_tokens — the hard ceiling on response length. */
  maxTokens: number;
  estOutputTokensPerSegment: number;
  outputSafetyFactor?: number;
}

export const DEFAULT_OUTPUT_SAFETY_FACTOR = 0.8;
export const DEFAULT_OUTPUT_TOKENS_PER_SEGMENT = 170;

/**
 * Batch size bounded by output as well as input.
 *
 * The original sizing budgeted only input against the context window and
 * ignored `max_tokens` entirely. A Roman-script batch of 80 segments needs
 * roughly 80 x 170 = 13,600 output tokens; against a configured max_tokens of
 * 8,000 that truncates. `stop_reason` was never checked, so the truncated
 * response was parsed as a partial and every segment past the cut silently
 * became SKIPPED — the reason large batches "often" failed on Roman files.
 *
 * The output cap can only ever lower the batch size, so introducing it cannot
 * increase truncation risk anywhere it applies.
 */
export function resolveBatchSize(i: BatchSizeInputs): number {
  const factor = i.outputSafetyFactor ?? DEFAULT_OUTPUT_SAFETY_FACTOR;
  const outputCap = Math.floor(
    (i.maxTokens * factor) / i.estOutputTokensPerSegment,
  );
  return Math.max(1, Math.min(i.scriptCap, i.inputCap, outputCap));
}
