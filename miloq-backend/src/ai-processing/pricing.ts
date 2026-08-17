/**
 * Pricing is looked up from the `model_pricing` table rather than hardcoded,
 * so a new model or an introductory-pricing window does not require a deploy,
 * and an unpriced model is visible rather than silently billed at some other
 * model's rate.
 */

export interface ModelRate {
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number | null;
  cacheWrite5mPerMTok: number | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
}

/**
 * Most recently started rate whose window covers `at`; null when none applies.
 *
 * Date-bounded so introductory pricing (e.g. Sonnet 5 at $2/$10 through
 * 2026-08-31) is applied only while it was actually in force, and a run is
 * priced at the rate that was live when it happened.
 */
export function selectRate(rows: ModelRate[], at: Date): ModelRate | null {
  const applicable = rows.filter(
    (r) =>
      r.effectiveFrom.getTime() <= at.getTime() &&
      (r.effectiveTo === null || r.effectiveTo.getTime() > at.getTime()),
  );
  if (applicable.length === 0) return null;
  return applicable.reduce((best, r) =>
    r.effectiveFrom.getTime() > best.effectiveFrom.getTime() ? r : best,
  );
}

/**
 * Prices each token class at its own rate. Cache reads and writes are billed
 * differently from uncached input, so they cannot be folded together — a null
 * cache rate means the model has no cache pricing and contributes nothing.
 */
export function computeCostUSD(usage: TokenUsage, rate: ModelRate): number {
  const perM = (tokens: number, price: number | null) =>
    (tokens / 1_000_000) * (price ?? 0);
  const total =
    perM(usage.inputTokens, rate.inputPerMTok) +
    perM(usage.outputTokens, rate.outputPerMTok) +
    perM(usage.cacheReadInputTokens, rate.cacheReadPerMTok) +
    perM(usage.cacheCreationInputTokens, rate.cacheWrite5mPerMTok);
  return parseFloat(total.toFixed(6));
}
