export interface SplitRetryDeps<T> {
  /** Runs one batch. Throws a truncation error if the response was cut off. */
  runOnce: (segments: any[]) => Promise<Map<string, T>>;
  isTruncation: (e: unknown) => boolean;
  onSplit?: (total: number, first: number, second: number, depth: number) => void;
  onGiveUp?: (total: number, depth: number) => void;
  /** Backstop against pathological recursion. */
  maxDepth?: number;
}

export const DEFAULT_MAX_SPLIT_DEPTH = 4;

/**
 * Runs a batch, halving and retrying when the response was truncated.
 *
 * Truncation used to be invisible: `stop_reason` was never checked, so a
 * cut-off response was handed to the line-based parser, which silently dropped
 * every segment after the cut and marked them SKIPPED. Splitting turns that
 * silent data loss into a recoverable retry.
 *
 * Recursion stops at a single segment — one segment that cannot fit inside
 * max_tokens is a genuine outlier, not a sizing problem, and is reported rather
 * than split forever.
 */
export async function runWithSplitRetry<T>(
  segments: any[],
  deps: SplitRetryDeps<T>,
  depth = 0,
): Promise<Map<string, T>> {
  const maxDepth = deps.maxDepth ?? DEFAULT_MAX_SPLIT_DEPTH;

  try {
    return await deps.runOnce(segments);
  } catch (error) {
    if (!deps.isTruncation(error)) throw error;

    if (segments.length <= 1 || depth >= maxDepth) {
      deps.onGiveUp?.(segments.length, depth);
      return new Map<string, T>();
    }

    const mid = Math.ceil(segments.length / 2);
    const first = segments.slice(0, mid);
    const second = segments.slice(mid);
    deps.onSplit?.(segments.length, first.length, second.length, depth + 1);

    const a = await runWithSplitRetry(first, deps, depth + 1);
    const b = await runWithSplitRetry(second, deps, depth + 1);
    return new Map<string, T>([...a, ...b]);
  }
}
