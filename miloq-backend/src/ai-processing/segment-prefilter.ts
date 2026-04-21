import type { XliffSegment } from '../files/file-validation.service';
import type { IndividualAIResult, SegmentAnalysisResult } from './ai.service';

export interface PrefilterBuckets {
  prefilteredResults: Map<string, SegmentAnalysisResult>;
  uniqueForAI: XliffSegment[];
  duplicateOf: Map<string, string>;
}

function makeSyntheticResult(
  segmentId: string,
  reasons: string,
  suggestedFix: string,
): SegmentAnalysisResult {
  const individual: IndividualAIResult = {
    result: 'NO',
    reasons,
    details: '',
    suggestedFix,
  };
  return {
    segmentId,
    result: 'NO',
    reasons,
    suggestedFix,
    // The determination is rule-based, so both providers "agree" by construction.
    claudeResult: individual,
    geminiResult: individual,
  };
}

export function prefilterAndDedupeSegments(
  segments: XliffSegment[],
): PrefilterBuckets {
  const prefilteredResults = new Map<string, SegmentAnalysisResult>();
  const uniqueForAI: XliffSegment[] = [];
  const duplicateOf = new Map<string, string>();
  const representativeByKey = new Map<string, string>();

  for (const segment of segments) {
    const source = segment.sourceText;
    const target = segment.targetText;
    const sourceTrim = source.trim();
    const targetTrim = target.trim();

    if (targetTrim.length === 0) {
      prefilteredResults.set(
        segment.segmentId,
        makeSyntheticResult(
          segment.segmentId,
          'Missing translation',
          // Suggest the source so translators see the string that still needs work.
          source,
        ),
      );
      continue;
    }

    if (sourceTrim === targetTrim) {
      prefilteredResults.set(
        segment.segmentId,
        makeSyntheticResult(
          segment.segmentId,
          'Untranslated (source equals target)',
          '',
        ),
      );
      continue;
    }

    const key = JSON.stringify([source, target]);
    const existingRep = representativeByKey.get(key);
    if (existingRep) {
      duplicateOf.set(segment.segmentId, existingRep);
    } else {
      representativeByKey.set(key, segment.segmentId);
      uniqueForAI.push(segment);
    }
  }

  return { prefilteredResults, uniqueForAI, duplicateOf };
}

export function assembleFinalResults(
  originalSegments: XliffSegment[],
  prefilteredResults: Map<string, SegmentAnalysisResult>,
  aiResultsByRepId: Map<string, SegmentAnalysisResult>,
  duplicateOf: Map<string, string>,
): SegmentAnalysisResult[] {
  return originalSegments.map((segment) => {
    const prefiltered = prefilteredResults.get(segment.segmentId);
    if (prefiltered) return prefiltered;

    const repId = duplicateOf.get(segment.segmentId) ?? segment.segmentId;
    const aiResult = aiResultsByRepId.get(repId);
    if (aiResult) {
      if (aiResult.segmentId === segment.segmentId) return aiResult;
      return { ...aiResult, segmentId: segment.segmentId };
    }

    const skipped: IndividualAIResult = { result: 'SKIPPED' };
    return {
      segmentId: segment.segmentId,
      result: 'SKIPPED',
      claudeResult: skipped,
      geminiResult: skipped,
    };
  });
}
