import { resolveBatchSize } from './batch-sizing';

const base = {
  scriptCap: 80,
  inputCap: 651,
  maxTokens: 8000,
  estOutputTokensPerSegment: 170,
};

describe('resolveBatchSize', () => {
  it('caps a Roman batch by the output budget, not the script cap', () => {
    // floor(8000 * 0.8 / 170) = 37
    expect(resolveBatchSize(base)).toBe(37);
  });

  it('allows a larger batch when max_tokens is raised', () => {
    // floor(16000 * 0.8 / 170) = 75
    expect(resolveBatchSize({ ...base, maxTokens: 16000 })).toBe(75);
  });

  it('never exceeds the script cap', () => {
    expect(resolveBatchSize({ ...base, scriptCap: 15, maxTokens: 100000 })).toBe(
      15,
    );
  });

  it('never exceeds the input cap', () => {
    expect(resolveBatchSize({ ...base, inputCap: 5 })).toBe(5);
  });

  it('never returns less than 1', () => {
    expect(resolveBatchSize({ ...base, maxTokens: 10 })).toBe(1);
  });

  it('reproduces the historical failure: 80 Roman segments overflow an 8k cap', () => {
    // The old code used the script cap directly. 80 x 170 = 13,600 output
    // tokens against max_tokens 8000 — the truncation that made Roman files
    // "often" fail. The output budget is what prevents it.
    const oldBehaviour = base.scriptCap;
    expect(oldBehaviour * base.estOutputTokensPerSegment).toBeGreaterThan(
      base.maxTokens,
    );
    expect(
      resolveBatchSize(base) * base.estOutputTokensPerSegment,
    ).toBeLessThanOrEqual(base.maxTokens);
  });

  it('honours a custom safety factor', () => {
    // floor(8000 * 0.5 / 170) = 23
    expect(resolveBatchSize({ ...base, outputSafetyFactor: 0.5 })).toBe(23);
  });
});
