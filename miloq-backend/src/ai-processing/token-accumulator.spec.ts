import {
  createTokenAccumulator,
  addUsage,
  summarize,
} from './token-accumulator';

const usage = (i: number, o: number) => ({
  inputTokens: i,
  outputTokens: o,
  cacheReadInputTokens: 0,
  cacheCreationInputTokens: 0,
});

describe('token accumulator', () => {
  it('accumulates tokens and cost per provider', () => {
    const acc = createTokenAccumulator();
    addUsage(acc, 'claude', usage(100, 50), 'claude-sonnet-4-5-20250929', 1.5);
    addUsage(acc, 'claude', usage(200, 25), 'claude-sonnet-4-5-20250929', 0.5);

    const s = summarize(acc);
    expect(s.claude!.inputTokens).toBe(300);
    expect(s.claude!.outputTokens).toBe(75);
    expect(s.totalCostUSD).toBeCloseTo(2.0, 6);
    expect(s.gemini).toBeUndefined();
  });

  it('keeps two concurrent analyses completely independent', () => {
    const a = createTokenAccumulator();
    const b = createTokenAccumulator();

    addUsage(a, 'claude', usage(100, 10), 'm', 1);
    addUsage(b, 'claude', usage(999, 99), 'm', 9);
    addUsage(a, 'claude', usage(100, 10), 'm', 1);

    expect(summarize(a).claude!.inputTokens).toBe(200);
    expect(summarize(b).claude!.inputTokens).toBe(999);
  });

  it('records the last model seen for the provider', () => {
    const acc = createTokenAccumulator();
    addUsage(acc, 'claude', usage(1, 1), 'model-a', 0);
    addUsage(acc, 'claude', usage(1, 1), 'model-b', 0);
    expect(summarize(acc).claude!.modelName).toBe('model-b');
  });

  it('flags the analysis as unpriced when any call had no rate', () => {
    const acc = createTokenAccumulator();
    addUsage(acc, 'claude', usage(1, 1), 'unknown-model', null);
    expect(summarize(acc).pricingSource).toBe('missing');
    expect(summarize(acc).totalCostUSD).toBeNull();
  });

  it('accumulates cache tokens separately from uncached input', () => {
    const acc = createTokenAccumulator();
    addUsage(
      acc,
      'claude',
      {
        inputTokens: 10,
        outputTokens: 20,
        cacheReadInputTokens: 4000,
        cacheCreationInputTokens: 4047,
      },
      'claude-sonnet-4-5-20250929',
      0.1,
    );

    const s = summarize(acc);
    expect(s.claude!.cacheReadInputTokens).toBe(4000);
    expect(s.claude!.cacheCreationInputTokens).toBe(4047);
    expect(s.claude!.inputTokens).toBe(10);
  });

  it('tracks claude and gemini independently in dual mode', () => {
    const acc = createTokenAccumulator();
    addUsage(acc, 'claude', usage(100, 10), 'claude-model', 1);
    addUsage(acc, 'gemini', usage(200, 20), 'gemini-model', 2);

    const s = summarize(acc);
    expect(s.claude!.inputTokens).toBe(100);
    expect(s.gemini!.inputTokens).toBe(200);
    expect(s.totalCostUSD).toBeCloseTo(3, 6);
  });
});
