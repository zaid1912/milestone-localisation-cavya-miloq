import { computeCostUSD, type ModelRate, type TokenUsage } from './pricing';
import {
  resolveBatchSize,
  resolveScriptCap,
  DEFAULT_OUTPUT_TOKENS_PER_SEGMENT,
  type ScriptClass,
} from './batch-sizing';

/**
 * Pre-flight cost estimate for a QA analysis.
 *
 * Calibrated against 410 historical analyses. The key finding is that the
 * decision is dominated by INPUT tokens, which are near-deterministic: batch
 * count is computed with the same functions the runner uses, and segment text
 * is measured from the file. Output tokens vary ~40x with how many segments
 * actually have issues, but that uncertainty rarely changes the verdict --
 * 7 of the 9 historical runs above $2.50 exceeded it on input alone.
 */

export interface EstimatorConfig {
  /** Fixed prompt sent once per batch (measured: 948 prefix + 65 trailer). */
  promptPrefixTokens: number;
  /** "ID:/Source:/Target:" labels and the segment separator. */
  scaffoldTokensPerSegment: number;
  /** Characters per token, by script. Latin tokenises more efficiently. */
  charsPerTokenLatin: number;
  charsPerTokenOther: number;
  /** Median output tokens per segment across historical runs. */
  outputTokensPerSegment: number;
  /** Range shown to the user: p5 and p95 of the historical distribution. */
  outputTokensPerSegmentLow: number;
  outputTokensPerSegmentHigh: number;
}

export const DEFAULT_ESTIMATOR_CONFIG: EstimatorConfig = {
  promptPrefixTokens: 1013,
  scaffoldTokensPerSegment: 25,
  charsPerTokenLatin: 4,
  charsPerTokenOther: 2.5,
  outputTokensPerSegment: 11.3,
  outputTokensPerSegmentLow: 2.3,
  outputTokensPerSegmentHigh: 60.7,
};

export interface EstimateInputs {
  /** Rows in the file, before the prefilter. */
  totalSegments: number;
  /** Segments that actually reach the model, after dedupe and auto-flagging. */
  aiSegments: number;
  /** Combined source+target characters across the AI segments. */
  segmentChars: number;
  /** ISO code (XLIFF) or display name (CSV picker). */
  targetLanguage: string;
  glossaryTermCount: number;
  /** The selected provider's configured max_tokens. */
  maxTokens: number;
  rate: ModelRate;
  config: EstimatorConfig;
}

export interface CostEstimate {
  totalSegments: number;
  aiSegments: number;
  scriptClass: ScriptClass;
  batchSize: number;
  batches: number;
  inputTokens: number;
  outputTokens: number;
  costUSD: number;
  lowUSD: number;
  highUSD: number;
}

/** Segment text plus the per-segment scaffolding the prompt wraps it in. */
export function estimateSegmentTokens(
  chars: number,
  segments: number,
  scriptClass: ScriptClass,
  config: EstimatorConfig,
): number {
  const perToken =
    scriptClass === 'roman' || scriptClass === 'unclassified'
      ? config.charsPerTokenLatin
      : config.charsPerTokenOther;
  return Math.ceil(
    chars / perToken + segments * config.scaffoldTokensPerSegment,
  );
}

export function estimateAnalysisCost(i: EstimateInputs): CostEstimate {
  const { cap, scriptClass } = resolveScriptCap(i.targetLanguage);

  // Same sizing path the runner takes, so the two cannot disagree.
  let batchSize = resolveBatchSize({
    scriptCap: cap,
    inputCap: 651,
    maxTokens: i.maxTokens,
    estOutputTokensPerSegment: DEFAULT_OUTPUT_TOKENS_PER_SEGMENT,
  });
  if (i.glossaryTermCount > 0) {
    batchSize = Math.max(Math.floor(batchSize * 0.6), 1);
  }

  const batches = i.aiSegments > 0 ? Math.ceil(i.aiSegments / batchSize) : 0;

  const segmentTokens = estimateSegmentTokens(
    i.segmentChars,
    i.aiSegments,
    scriptClass,
    i.config,
  );
  const inputTokens = batches * i.config.promptPrefixTokens + segmentTokens;

  const price = (outPerSegment: number) => {
    const usage: TokenUsage = {
      inputTokens,
      outputTokens: Math.round(i.aiSegments * outPerSegment),
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
    };
    return computeCostUSD(usage, i.rate);
  };

  return {
    totalSegments: i.totalSegments,
    aiSegments: i.aiSegments,
    scriptClass,
    batchSize,
    batches,
    inputTokens,
    outputTokens: Math.round(i.aiSegments * i.config.outputTokensPerSegment),
    costUSD: price(i.config.outputTokensPerSegment),
    lowUSD: price(i.config.outputTokensPerSegmentLow),
    highUSD: price(i.config.outputTokensPerSegmentHigh),
  };
}
