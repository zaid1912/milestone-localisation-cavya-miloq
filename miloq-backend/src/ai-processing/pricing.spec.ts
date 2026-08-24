import { selectRate, computeCostUSD, ModelRate } from './pricing';

const standard: ModelRate = {
  inputPerMTok: 3,
  outputPerMTok: 15,
  cacheReadPerMTok: 0.3,
  cacheWrite5mPerMTok: 3.75,
  effectiveFrom: new Date('2026-01-01T00:00:00Z'),
  effectiveTo: null,
};
const intro: ModelRate = {
  inputPerMTok: 2,
  outputPerMTok: 10,
  cacheReadPerMTok: 0.2,
  cacheWrite5mPerMTok: 2.5,
  effectiveFrom: new Date('2026-07-01T00:00:00Z'),
  effectiveTo: new Date('2026-09-01T00:00:00Z'),
};

describe('selectRate', () => {
  it('picks the intro rate inside its window', () => {
    const r = selectRate([standard, intro], new Date('2026-08-13T00:00:00Z'));
    expect(r?.inputPerMTok).toBe(2);
  });

  it('falls back to the open-ended rate after the intro window closes', () => {
    const r = selectRate([standard, intro], new Date('2026-09-02T00:00:00Z'));
    expect(r?.inputPerMTok).toBe(3);
  });

  it('ignores rates that have not started yet', () => {
    const r = selectRate([intro], new Date('2026-06-01T00:00:00Z'));
    expect(r).toBeNull();
  });

  it('returns null when there are no rows', () => {
    expect(selectRate([], new Date())).toBeNull();
  });
});

describe('computeCostUSD', () => {
  it('prices the 2026-08-13 incident run at the Sonnet 4.5 rate', () => {
    const cost = computeCostUSD(
      {
        inputTokens: 9_669_994,
        outputTokens: 5_096_206,
        cacheReadInputTokens: 0,
        cacheCreationInputTokens: 0,
      },
      standard,
    );
    expect(cost).toBeCloseTo(105.453072, 6);
  });

  it('prices cache reads and writes at their own rates', () => {
    const cost = computeCostUSD(
      {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadInputTokens: 1_000_000,
        cacheCreationInputTokens: 1_000_000,
      },
      standard,
    );
    expect(cost).toBeCloseTo(0.3 + 3.75, 6);
  });

  it('treats missing cache rates as zero rather than NaN', () => {
    const noCacheRates: ModelRate = {
      ...standard,
      cacheReadPerMTok: null,
      cacheWrite5mPerMTok: null,
    };
    const cost = computeCostUSD(
      {
        inputTokens: 1_000_000,
        outputTokens: 0,
        cacheReadInputTokens: 500_000,
        cacheCreationInputTokens: 500_000,
      },
      noCacheRates,
    );
    expect(cost).toBeCloseTo(3, 6);
  });
});
