import { runWithSplitRetry } from './split-retry';

class Trunc extends Error {}
const isTrunc = (e: unknown) => e instanceof Trunc;

/** Segments 1..n; a run "succeeds" only when the batch is <= `fits`. */
function makeRunner(fits: number) {
  const calls: number[][] = [];
  const runOnce = async (segs: any[]) => {
    calls.push(segs.map((s) => Number(s.segmentId)));
    if (segs.length > fits) throw new Trunc();
    return new Map(segs.map((s) => [s.segmentId, `ok:${s.segmentId}`]));
  };
  return { calls, runOnce };
}

const segs = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ segmentId: String(i + 1) }));

describe('runWithSplitRetry', () => {
  it('passes results straight through when nothing truncates', async () => {
    const { calls, runOnce } = makeRunner(100);
    const out = await runWithSplitRetry(segs(10), { runOnce, isTruncation: isTrunc });

    expect(out.size).toBe(10);
    expect(calls).toHaveLength(1);
    expect(out.get('7')).toBe('ok:7');
  });

  it('halves once and recovers every segment', async () => {
    // 10 segments, only 5 fit -> split into 5 + 5, both succeed.
    const { calls, runOnce } = makeRunner(5);
    const out = await runWithSplitRetry(segs(10), { runOnce, isTruncation: isTrunc });

    expect(out.size).toBe(10);
    expect(calls[0]).toHaveLength(10); // the failed attempt
    expect(calls.slice(1).map((c) => c.length)).toEqual([5, 5]);
    for (let i = 1; i <= 10; i++) expect(out.get(String(i))).toBe(`ok:${i}`);
  });

  it('recurses until the batches fit and loses nothing', async () => {
    // 16 segments, only 2 fit -> 16 -> 8+8 -> 4+4... -> 2s.
    const { runOnce } = makeRunner(2);
    const out = await runWithSplitRetry(segs(16), { runOnce, isTruncation: isTrunc });

    expect(out.size).toBe(16);
    for (let i = 1; i <= 16; i++) expect(out.get(String(i))).toBe(`ok:${i}`);
  });

  it('gives up on a single segment that cannot fit, without looping forever', async () => {
    const { calls, runOnce } = makeRunner(0); // nothing ever fits
    const onGiveUp = jest.fn();
    const out = await runWithSplitRetry(segs(4), {
      runOnce,
      isTruncation: isTrunc,
      onGiveUp,
    });

    expect(out.size).toBe(0);
    expect(onGiveUp).toHaveBeenCalled();
    // Bounded: 4 -> 2+2 -> 1+1+1+1 = 7 attempts, then stop.
    expect(calls.length).toBeLessThanOrEqual(8);
  });

  it('stops at the depth cap even with many segments', async () => {
    const { runOnce } = makeRunner(0);
    const onGiveUp = jest.fn();
    await runWithSplitRetry(segs(64), {
      runOnce,
      isTruncation: isTrunc,
      onGiveUp,
      maxDepth: 2,
    });
    expect(onGiveUp).toHaveBeenCalled();
  });

  it('rethrows errors that are not truncation', async () => {
    const runOnce = async () => {
      throw new Error('rate limited');
    };
    await expect(
      runWithSplitRetry(segs(4), { runOnce, isTruncation: isTrunc }),
    ).rejects.toThrow('rate limited');
  });

  it('reports each split so truncation is visible in logs', async () => {
    const { runOnce } = makeRunner(5);
    const onSplit = jest.fn();
    await runWithSplitRetry(segs(10), { runOnce, isTruncation: isTrunc, onSplit });

    expect(onSplit).toHaveBeenCalledWith(10, 5, 5, 1);
  });

  it('splits an odd batch without dropping the remainder', async () => {
    const { runOnce } = makeRunner(3);
    const out = await runWithSplitRetry(segs(7), { runOnce, isTruncation: isTrunc });
    expect(out.size).toBe(7);
  });
});
