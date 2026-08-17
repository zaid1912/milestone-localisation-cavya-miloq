import type { TokenUsage } from './pricing';

/**
 * Per-analysis token totals.
 *
 * This replaces the `currentAnalysisTokens` field that used to live on the
 * AIService instance. AIService is a singleton and analyses are dispatched
 * fire-and-forget with no queue, so two concurrent runs shared one counter:
 * whichever started last reset it, and both then accumulated into the same
 * object. An accumulator created per analysis and threaded through the call
 * chain cannot be corrupted by a concurrent run.
 */

export interface ProviderTotals extends TokenUsage {
  costUSD: number;
  modelName: string | null;
}

export interface TokenAccumulator {
  claude: ProviderTotals;
  gemini: ProviderTotals;
  anyUnpriced: boolean;
}

const empty = (): ProviderTotals => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadInputTokens: 0,
  cacheCreationInputTokens: 0,
  costUSD: 0,
  modelName: null,
});

export function createTokenAccumulator(): TokenAccumulator {
  return { claude: empty(), gemini: empty(), anyUnpriced: false };
}

/**
 * `costUSD === null` means no pricing row covered the model at the time of the
 * call. The analysis still completes — a missing price must never fail a job
 * the user is waiting on — but the whole run is marked unpriced so the cost is
 * reported as unknown rather than as a wrong number.
 */
export function addUsage(
  acc: TokenAccumulator,
  provider: 'claude' | 'gemini',
  usage: TokenUsage,
  modelName: string,
  costUSD: number | null,
): void {
  const t = acc[provider];
  t.inputTokens += usage.inputTokens;
  t.outputTokens += usage.outputTokens;
  t.cacheReadInputTokens += usage.cacheReadInputTokens;
  t.cacheCreationInputTokens += usage.cacheCreationInputTokens;
  t.modelName = modelName;
  if (costUSD === null) acc.anyUnpriced = true;
  else t.costUSD += costUSD;
}

export function summarize(acc: TokenAccumulator) {
  const used = (t: ProviderTotals) => t.inputTokens > 0 || t.outputTokens > 0;
  return {
    claude: used(acc.claude) ? acc.claude : undefined,
    gemini: used(acc.gemini) ? acc.gemini : undefined,
    totalCostUSD: acc.anyUnpriced
      ? null
      : acc.claude.costUSD + acc.gemini.costUSD,
    pricingSource: acc.anyUnpriced ? ('missing' as const) : ('table' as const),
  };
}
