import { CrossFileConsistencyService } from './cross-file-consistency.service';
import {
  CrossFileCheckType,
  XLIFFFileData,
  CheckResult,
} from './types/consistency-check.types';

/**
 * The two cross-file checkers are pure functions of the parsed segments — they
 * touch none of the injected services — so they can be exercised directly.
 *
 * These tests exist because of a specific reported bug: the exported
 * spreadsheet showed target-language text under "Source Text" and left
 * "Target Text" empty. The columns are only meaningful if every checker agrees
 * that sourceText holds source-language text and targetText holds
 * target-language text, and nothing else in the codebase enforces that.
 */
const service = new CrossFileConsistencyService(
  null as any,
  null as any,
  null as any,
);

const call = (name: string, files: XLIFFFileData[]): CheckResult[] =>
  (service as any)[name](files);

const file = (
  fileId: string,
  fileName: string,
  segments: Array<[string, string]>,
): XLIFFFileData => ({
  fileId,
  fileName,
  segments: segments.map(([sourceText, targetText], i) => ({
    segmentId: `${fileId}-${i + 1}`,
    segmentOrder: i + 1,
    sourceText,
    targetText,
  })),
});

describe('checkCrossFileTargetInconsistency', () => {
  // en -> fr: one English source translated two different ways.
  const files = [
    file('f1', 'a.xliff', [['The label is applied.', "L'étiquette est apposée."]]),
    file('f2', 'b.xliff', [['The label is applied.', "L'étiquette est collée."]]),
  ];

  it('reports the source-language text under sourceText', () => {
    const [result] = call('checkCrossFileTargetInconsistency', files);
    expect(result.sourceText).toBe('The label is applied.');
  });

  it('records every target variant rather than leaving targetText empty', () => {
    const [result] = call('checkCrossFileTargetInconsistency', files);
    expect(result.targetText).toBe(
      "L'étiquette est apposée. | L'étiquette est collée.",
    );
  });

  it('describes the issue using the source text, not a translation', () => {
    const [result] = call('checkCrossFileTargetInconsistency', files);
    expect(result.description).toContain('The label is applied.');
  });

  it('ignores a source text that is translated consistently', () => {
    const consistent = [
      file('f1', 'a.xliff', [['Hello', 'Bonjour']]),
      file('f2', 'b.xliff', [['Hello', 'Bonjour']]),
    ];
    expect(call('checkCrossFileTargetInconsistency', consistent)).toHaveLength(
      0,
    );
  });

  it('ignores a source text confined to a single file', () => {
    const oneFile = [
      file('f1', 'a.xliff', [
        ['Hello', 'Bonjour'],
        ['Hello', 'Salut'],
      ]),
    ];
    expect(call('checkCrossFileTargetInconsistency', oneFile)).toHaveLength(0);
  });
});

describe('checkCrossFileSourceInconsistency', () => {
  // en -> fr: two different English sources collapsed onto one French target.
  const files = [
    file('f1', 'a.xliff', [['Submit the form.', 'Envoyez le formulaire.']]),
    file('f2', 'b.xliff', [['Send the form.', 'Envoyez le formulaire.']]),
  ];

  it('reports the target-language text under targetText', () => {
    const [result] = call('checkCrossFileSourceInconsistency', files);
    expect(result.targetText).toBe('Envoyez le formulaire.');
  });

  it('records every source variant rather than an arbitrary first one', () => {
    const [result] = call('checkCrossFileSourceInconsistency', files);
    expect(result.sourceText).toBe('Submit the form. | Send the form.');
  });

  it('never puts target-language text in the sourceText column', () => {
    const [result] = call('checkCrossFileSourceInconsistency', files);
    expect(result.sourceText).not.toContain('Envoyez le formulaire.');
  });

  it('skips empty targets so blank segments do not group together', () => {
    const withBlanks = [
      file('f1', 'a.xliff', [['Submit the form.', '']]),
      file('f2', 'b.xliff', [['Send the form.', '']]),
    ];
    expect(call('checkCrossFileSourceInconsistency', withBlanks)).toHaveLength(
      0,
    );
  });

  it('ignores a target reached from the same source everywhere', () => {
    const consistent = [
      file('f1', 'a.xliff', [['Send the form.', 'Envoyez le formulaire.']]),
      file('f2', 'b.xliff', [['Send the form.', 'Envoyez le formulaire.']]),
    ];
    expect(call('checkCrossFileSourceInconsistency', consistent)).toHaveLength(
      0,
    );
  });
});

describe('the two checkers together', () => {
  it('agree on which column holds which language', () => {
    const files = [
      file('f1', 'a.xliff', [
        ['The label is applied.', "L'étiquette est apposée."],
        ['Submit the form.', 'Envoyez le formulaire.'],
      ]),
      file('f2', 'b.xliff', [
        ['The label is applied.', "L'étiquette est collée."],
        ['Send the form.', 'Envoyez le formulaire.'],
      ]),
    ];

    const results = [
      ...call('checkCrossFileTargetInconsistency', files),
      ...call('checkCrossFileSourceInconsistency', files),
    ];

    expect(results).toHaveLength(2);
    for (const result of results) {
      // Every English fragment belongs in sourceText, every French one in
      // targetText — regardless of which checker produced the row.
      expect(result.sourceText).toMatch(/form|label/);
      expect(result.targetText).toMatch(/Envoyez|étiquette/);
      expect(result.targetText).not.toBe('');
    }

    expect(results.map((r) => r.checkType)).toEqual([
      CrossFileCheckType.CROSS_FILE_TARGET_INCONSISTENCY,
      CrossFileCheckType.CROSS_FILE_SOURCE_INCONSISTENCY,
    ]);
  });
});
