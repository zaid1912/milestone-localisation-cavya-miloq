import { ConsistencyChecker } from './consistency-checker';
import { SegmentData } from '../types/check-result.interface';

const seg = (
  segmentOrder: number,
  sourceText: string,
  targetText: string,
): SegmentData => ({
  segmentId: `s${segmentOrder}`,
  segmentOrder,
  sourceText,
  targetText,
});

describe('ConsistencyChecker - target variant deduplication', () => {
  const checker = new ConsistencyChecker();

  // 3 x "Enregistrer" and 3 x "Sauvegarder" for the same source.
  const capitalised: SegmentData[] = [
    seg(1, 'Save', 'Enregistrer'),
    seg(2, 'Save', 'Sauvegarder'),
    seg(3, 'Save', 'Enregistrer'),
    seg(4, 'Save', 'Sauvegarder'),
    seg(5, 'Save', 'Enregistrer'),
    seg(6, 'Save', 'Sauvegarder'),
  ];

  it('lists each other variant once, not once per affected segment', async () => {
    const results = await checker.check(capitalised);
    const target = results.filter(
      (r) => r.checkType === 'inconsistency_in_target',
    );
    expect(target.length).toBeGreaterThan(0);

    for (const result of target) {
      const variants = result.actualValue!.split(' | ');
      expect(variants).toHaveLength(1);
      expect(new Set(variants).size).toBe(variants.length);
    }
  });

  it('does not repeat a variant inside the description', async () => {
    const [first] = await checker.check(capitalised);
    const occurrences = (first.description.match(/Sauvegarder/g) ?? []).length;
    expect(occurrences).toBeLessThanOrEqual(1);
  });

  it('records the distinct variants in context, not one per segment', async () => {
    const [first] = await checker.check(capitalised);
    expect(first.context!.allVariants).toEqual(['Enregistrer', 'Sauvegarder']);
  });

  it('still reports every affected segment, in segment order', async () => {
    const [first] = await checker.check(capitalised);
    // Flattening by variant would give [1, 3, 5, 2, 4, 6].
    expect(first.context!.affectedSegmentNumbers).toEqual([1, 2, 3, 4, 5, 6]);
    expect(first.description).toContain(
      'Affected segments: #1, #2, #3, #4, #5, #6',
    );
  });

  it('reports one row per affected segment, as before', async () => {
    const results = await checker.check(capitalised);
    const target = results.filter(
      (r) => r.checkType === 'inconsistency_in_target',
    );
    expect(target).toHaveLength(6);
  });

  it('behaved correctly already for all-lowercase targets', async () => {
    // These matched the buggy comparison by accident, which is why the defect
    // only showed on capitalised translations.
    const lower = [
      seg(1, 'save', 'enregistrer'),
      seg(2, 'save', 'sauvegarder'),
    ];
    const [first] = await checker.check(lower);
    expect(first.actualValue!.split(' | ')).toHaveLength(1);
  });

  it('reports nothing when one source always has the same translation', async () => {
    const consistent = [
      seg(1, 'Continue', 'Continuer'),
      seg(2, 'Continue', 'Continuer'),
      seg(3, 'Continue', 'Continuer'),
    ];
    const results = await checker.check(consistent);
    expect(
      results.filter((r) => r.checkType === 'inconsistency_in_target'),
    ).toHaveLength(0);
  });

  it('treats targets differing only in case as one variant', async () => {
    // Consistent with the source-side check, which has always compared
    // case-insensitively. A capitalisation-only difference is what
    // capitalization_mismatch is for.
    const casing = [
      seg(1, 'Save', 'Enregistrer'),
      seg(2, 'Save', 'enregistrer'),
    ];
    const results = await checker.check(casing);
    expect(
      results.filter((r) => r.checkType === 'inconsistency_in_target'),
    ).toHaveLength(0);
  });

  it('keeps three genuinely different variants distinct', async () => {
    const three = [
      seg(1, 'Save', 'Enregistrer'),
      seg(2, 'Save', 'Sauvegarder'),
      seg(3, 'Save', 'Conserver'),
    ];
    const [first] = await checker.check(three);
    expect(first.context!.allVariants).toEqual([
      'Enregistrer',
      'Sauvegarder',
      'Conserver',
    ]);
    expect(first.actualValue!.split(' | ')).toHaveLength(2);
  });
});
