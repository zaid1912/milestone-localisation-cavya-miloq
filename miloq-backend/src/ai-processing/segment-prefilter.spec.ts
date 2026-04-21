import type { XliffSegment } from '../files/file-validation.service';
import type { SegmentAnalysisResult } from './ai.service';
import {
  assembleFinalResults,
  prefilterAndDedupeSegments,
} from './segment-prefilter';

function seg(id: string, source: string, target: string): XliffSegment {
  return { segmentId: id, sourceText: source, targetText: target };
}

describe('prefilterAndDedupeSegments', () => {
  it('flags empty target as Missing translation without sending to AI', () => {
    const result = prefilterAndDedupeSegments([seg('1', 'Hello', '')]);

    expect(result.uniqueForAI).toHaveLength(0);
    expect(result.prefilteredResults.size).toBe(1);
    const r = result.prefilteredResults.get('1')!;
    expect(r.result).toBe('NO');
    expect(r.reasons).toBe('Missing translation');
    expect(r.suggestedFix).toBe('Hello');
  });

  it('treats whitespace-only target as empty', () => {
    const result = prefilterAndDedupeSegments([seg('1', 'Hello', '   \n')]);
    expect(result.prefilteredResults.get('1')!.reasons).toBe(
      'Missing translation',
    );
  });

  it('flags source === target (after trim) as Untranslated without AI', () => {
    const result = prefilterAndDedupeSegments([
      seg('1', 'Login', 'Login'),
      seg('2', '  Login ', 'Login'),
    ]);

    expect(result.uniqueForAI).toHaveLength(0);
    expect(result.prefilteredResults.get('1')!.reasons).toBe(
      'Untranslated (source equals target)',
    );
    expect(result.prefilteredResults.get('2')!.reasons).toBe(
      'Untranslated (source equals target)',
    );
  });

  it('prefers Missing-translation over Untranslated when both trivially apply', () => {
    const result = prefilterAndDedupeSegments([seg('1', '', '')]);
    expect(result.prefilteredResults.get('1')!.reasons).toBe(
      'Missing translation',
    );
  });

  it('dedupes identical (source,target) pairs, sending only one to AI', () => {
    const result = prefilterAndDedupeSegments([
      seg('1', 'Submit', 'Enviar'),
      seg('2', 'Submit', 'Enviar'),
      seg('3', 'Submit', 'Enviar'),
      seg('4', 'Cancel', 'Cancelar'),
    ]);

    expect(result.uniqueForAI.map((s) => s.segmentId)).toEqual(['1', '4']);
    expect(result.duplicateOf.get('2')).toBe('1');
    expect(result.duplicateOf.get('3')).toBe('1');
    expect(result.duplicateOf.has('4')).toBe(false);
    expect(result.prefilteredResults.size).toBe(0);
  });

  it('does not collide across source/target boundary', () => {
    // Without a safe separator, ("a","bc") and ("ab","c") could collide.
    const result = prefilterAndDedupeSegments([
      seg('1', 'a', 'bc'),
      seg('2', 'ab', 'c'),
    ]);
    expect(result.uniqueForAI).toHaveLength(2);
    expect(result.duplicateOf.size).toBe(0);
  });

  it('synthetic results mirror the same NO on both providers', () => {
    const result = prefilterAndDedupeSegments([seg('1', 'Hello', '')]);
    const r = result.prefilteredResults.get('1')!;
    expect(r.claudeResult.result).toBe('NO');
    expect(r.geminiResult.result).toBe('NO');
    expect(r.claudeResult.reasons).toBe('Missing translation');
    expect(r.geminiResult.reasons).toBe('Missing translation');
  });
});

describe('assembleFinalResults', () => {
  const skipped = { result: 'SKIPPED' as const };

  function aiResult(
    segmentId: string,
    result: 'YES' | 'NO',
  ): SegmentAnalysisResult {
    return {
      segmentId,
      result,
      claudeResult: { result },
      geminiResult: { result },
    };
  }

  it('preserves original segment order', () => {
    const originals = [
      seg('1', 'a', 'x'),
      seg('2', 'b', ''),
      seg('3', 'c', 'z'),
    ];
    const { prefilteredResults, uniqueForAI, duplicateOf } =
      prefilterAndDedupeSegments(originals);
    expect(uniqueForAI.map((s) => s.segmentId)).toEqual(['1', '3']);

    const aiByRep = new Map<string, SegmentAnalysisResult>();
    aiByRep.set('1', aiResult('1', 'YES'));
    aiByRep.set('3', aiResult('3', 'NO'));

    const final = assembleFinalResults(
      originals,
      prefilteredResults,
      aiByRep,
      duplicateOf,
    );
    expect(final.map((r) => r.segmentId)).toEqual(['1', '2', '3']);
    expect(final[0].result).toBe('YES');
    expect(final[1].result).toBe('NO'); // prefiltered Missing translation
    expect(final[1].reasons).toBe('Missing translation');
    expect(final[2].result).toBe('NO');
  });

  it('fans out the representative AI result to duplicates with correct segmentIds', () => {
    const originals = [
      seg('1', 'Submit', 'Enviar'),
      seg('2', 'Submit', 'Enviar'),
      seg('3', 'Submit', 'Enviar'),
    ];
    const { prefilteredResults, uniqueForAI, duplicateOf } =
      prefilterAndDedupeSegments(originals);
    expect(uniqueForAI).toHaveLength(1);

    const aiByRep = new Map<string, SegmentAnalysisResult>();
    aiByRep.set('1', {
      ...aiResult('1', 'NO'),
      reasons: 'bad',
      suggestedFix: 'Enviar!',
    });

    const final = assembleFinalResults(
      originals,
      prefilteredResults,
      aiByRep,
      duplicateOf,
    );
    expect(final.map((r) => r.segmentId)).toEqual(['1', '2', '3']);
    for (const r of final) {
      expect(r.result).toBe('NO');
      expect(r.reasons).toBe('bad');
      expect(r.suggestedFix).toBe('Enviar!');
    }
    // Duplicates must have their own segmentId, not the representative's.
    expect(final[1].segmentId).toBe('2');
    expect(final[2].segmentId).toBe('3');
  });

  it('falls back to SKIPPED if AI dropped a result for a representative', () => {
    const originals = [seg('1', 'a', 'b')];
    const { prefilteredResults, duplicateOf } =
      prefilterAndDedupeSegments(originals);
    const final = assembleFinalResults(
      originals,
      prefilteredResults,
      new Map(),
      duplicateOf,
    );
    expect(final[0].result).toBe('SKIPPED');
    expect(final[0].claudeResult).toEqual(skipped);
    expect(final[0].geminiResult).toEqual(skipped);
  });
});
