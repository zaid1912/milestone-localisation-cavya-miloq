import {
  estimateAnalysisCost,
  estimateSegmentTokens,
  DEFAULT_ESTIMATOR_CONFIG,
  type EstimateInputs,
} from './cost-estimator';
import type { ModelRate } from './pricing';

const SONNET: ModelRate = {
  inputPerMTok: 3,
  outputPerMTok: 15,
  cacheReadPerMTok: 0.3,
  cacheWrite5mPerMTok: 3.75,
  effectiveFrom: new Date('2025-01-01T00:00:00Z'),
  effectiveTo: null,
};

const base: EstimateInputs = {
  totalSegments: 1000,
  aiSegments: 1000,
  segmentChars: 100_000, // 100 chars/segment
  targetLanguage: 'German',
  glossaryTermCount: 0,
  maxTokens: 8000,
  rate: SONNET,
  config: DEFAULT_ESTIMATOR_CONFIG,
};

describe('estimateSegmentTokens', () => {
  it('charges non-Latin scripts more tokens per character', () => {
    const latin = estimateSegmentTokens(1000, 10, 'roman', DEFAULT_ESTIMATOR_CONFIG);
    const cyrillic = estimateSegmentTokens(1000, 10, 'non-roman', DEFAULT_ESTIMATOR_CONFIG);
    expect(cyrillic).toBeGreaterThan(latin);
  });

  it('includes per-segment scaffolding, so empty text is not free', () => {
    const t = estimateSegmentTokens(0, 10, 'roman', DEFAULT_ESTIMATOR_CONFIG);
    expect(t).toBe(10 * DEFAULT_ESTIMATOR_CONFIG.scaffoldTokensPerSegment);
  });
});

describe('estimateAnalysisCost', () => {
  it('uses the same batch sizing the runner uses', () => {
    // German -> Roman (cap 80), lowered to 37 by the output budget at 8k.
    const e = estimateAnalysisCost(base);
    expect(e.batchSize).toBe(37);
    expect(e.batches).toBe(Math.ceil(1000 / 37));
    expect(e.scriptClass).toBe('roman');
  });

  it('keeps non-Latin scripts at the smaller batch size', () => {
    const e = estimateAnalysisCost({ ...base, targetLanguage: 'Russian' });
    expect(e.batchSize).toBe(15);
    expect(e.scriptClass).toBe('non-roman');
  });

  it('resolves ISO codes from XLIFF as well as display names from CSV', () => {
    expect(estimateAnalysisCost({ ...base, targetLanguage: 'de-DE' }).scriptClass)
      .toBe('roman');
    expect(estimateAnalysisCost({ ...base, targetLanguage: 'auto-detected' }).scriptClass)
      .toBe('unclassified');
  });

  it('charges the fixed prompt once per batch', () => {
    const few = estimateAnalysisCost({ ...base, aiSegments: 37, totalSegments: 37 });
    const many = estimateAnalysisCost({ ...base, aiSegments: 74, totalSegments: 74 });
    const perBatchFixed = DEFAULT_ESTIMATOR_CONFIG.promptPrefixTokens;
    // Doubling the segments doubles the batches, so fixed cost doubles too.
    expect(many.batches - few.batches).toBe(1);
    expect(many.inputTokens - few.inputTokens).toBeGreaterThan(perBatchFixed);
  });

  it('prices only the segments that survive the prefilter', () => {
    const all = estimateAnalysisCost({ ...base, totalSegments: 1000, aiSegments: 1000 });
    const deduped = estimateAnalysisCost({ ...base, totalSegments: 1000, aiSegments: 400 });
    expect(deduped.costUSD).toBeLessThan(all.costUSD);
    expect(deduped.aiSegments).toBe(400);
    expect(deduped.totalSegments).toBe(1000);
  });

  it('applies the glossary batch reduction', () => {
    const withGlossary = estimateAnalysisCost({ ...base, glossaryTermCount: 12 });
    expect(withGlossary.batchSize).toBe(Math.floor(37 * 0.6));
  });

  it('returns a range that brackets the point estimate', () => {
    const e = estimateAnalysisCost(base);
    expect(e.lowUSD).toBeLessThanOrEqual(e.costUSD);
    expect(e.costUSD).toBeLessThanOrEqual(e.highUSD);
  });

  it('scales roughly linearly with segment count', () => {
    const a = estimateAnalysisCost({ ...base, totalSegments: 1000, aiSegments: 1000 });
    const b = estimateAnalysisCost({
      ...base,
      totalSegments: 2000,
      aiSegments: 2000,
      segmentChars: 200_000,
    });
    const ratio = b.costUSD / a.costUSD;
    expect(ratio).toBeGreaterThan(1.8);
    expect(ratio).toBeLessThan(2.2);
  });

  it('flags the 2026-08-13 incident file as over threshold', () => {
    // 47,542 rows -> 30,089 after prefilter, ~94 chars/segment, Russian.
    const e = estimateAnalysisCost({
      totalSegments: 47_542,
      aiSegments: 30_089,
      segmentChars: 30_089 * 94,
      targetLanguage: 'Russian',
      glossaryTermCount: 0,
      maxTokens: 8000,
      rate: SONNET,
      config: DEFAULT_ESTIMATOR_CONFIG,
    });
    expect(e.costUSD).toBeGreaterThan(2.5);
    // Clean-run modelling put this near $38; the range must contain that.
    expect(e.lowUSD).toBeLessThan(38);
    expect(e.highUSD).toBeGreaterThan(38);
  });

  it('allows a small file comfortably', () => {
    const e = estimateAnalysisCost({
      ...base,
      totalSegments: 150,
      aiSegments: 150,
      segmentChars: 150 * 100,
    });
    expect(e.costUSD).toBeLessThan(2.5);
  });

  it('never divides by zero on an empty file', () => {
    const e = estimateAnalysisCost({
      ...base,
      totalSegments: 0,
      aiSegments: 0,
      segmentChars: 0,
    });
    expect(e.batches).toBe(0);
    expect(e.costUSD).toBe(0);
  });
});
