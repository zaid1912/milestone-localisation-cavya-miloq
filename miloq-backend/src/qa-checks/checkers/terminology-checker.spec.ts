import { TerminologyChecker } from './terminology-checker';
import { SegmentData } from '../types/check-result.interface';

const STRAIGHT_APOSTROPHE = "'"; // U+0027
const CURLY_APOSTROPHE = '’'; // ’ — what Excel autocorrect produces
const NBSP = ' ';
const NARROW_NBSP = ' '; // common in French typography

/** Runs the checker over a single segment with a single term pair. */
async function check(
  term: { source: string; target: string },
  segment: { sourceText: string; targetText: string },
) {
  const checker = new TerminologyChecker([term]);
  const segments: SegmentData[] = [
    { segmentId: '1', segmentOrder: 1, ...segment },
  ];
  return checker.check(segments);
}

/**
 * Runs the checker with a full term list and returns only the findings raised
 * for one specific term — several entries of a real term list match the same
 * segment, so counting all findings would not say which rule fired.
 */
async function findingsForTerm(
  termList: Array<{ source: string; target: string }>,
  segment: { sourceText: string; targetText: string },
  sourceTerm: string,
) {
  const checker = new TerminologyChecker(termList);
  const segments: SegmentData[] = [
    { segmentId: '1', segmentOrder: 1, ...segment },
  ];
  const results = await checker.check(segments);
  return results.filter(
    (r) => (r.context as { sourceTerm: string }).sourceTerm === sourceTerm,
  );
}

const expectFlagged = async (
  term: { source: string; target: string },
  segment: { sourceText: string; targetText: string },
) => expect(await check(term, segment)).toHaveLength(1);

const expectNotFlagged = async (
  term: { source: string; target: string },
  segment: { sourceText: string; targetText: string },
) => expect(await check(term, segment)).toHaveLength(0);

describe('TerminologyChecker', () => {
  // Silence the checker's per-term console output for readable test runs.
  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterAll(() => jest.restoreAllMocks());

  describe('genuinely missing terms are still flagged', () => {
    it('flags a target that does not contain the term at all', async () => {
      await expectFlagged(
        { source: 'Hyperlipemic', target: 'Hyperlipémique' },
        {
          sourceText:
            'Specimens that are hemolyzed, hyperlipemic, or contaminated.',
          targetText: 'Les échantillons hémolysés, graisseux ou contaminés.',
        },
      );
    });

    it('flags a partial word-sequence match (client rule: "click complete" is not "click on complete")', async () => {
      await expectFlagged(
        { source: 'click on complete', target: 'haga clic en completar' },
        {
          sourceText: 'After you finish, please click on complete.',
          targetText: 'Después de terminar, haga clic en el botón Completar.',
        },
      );
    });

    it('does not flag when the term is absent from the source too', async () => {
      await expectNotFlagged(
        { source: 'Hyperlipemic', target: 'Hyperlipémique' },
        {
          sourceText: 'Specimens may cause erroneous results.',
          targetText:
            'Les échantillons peuvent entraîner des résultats erronés.',
        },
      );
    });
  });

  describe('exact matches are accepted', () => {
    it('accepts an exact match', async () => {
      await expectNotFlagged(
        { source: 'Hyperlipemic', target: 'Hyperlipémique' },
        {
          sourceText:
            'Specimens that are hyperlipemic may cause erroneous results.',
          targetText:
            'Les échantillons hyperlipémique peuvent entraîner des résultats.',
        },
      );
    });

    it('accepts a case difference', async () => {
      await expectNotFlagged(
        {
          source: `Evans${STRAIGHT_APOSTROPHE} Blue`,
          target: `Bleu d${STRAIGHT_APOSTROPHE}Evans`,
        },
        {
          sourceText: `...bovine serum albumin and Evans${STRAIGHT_APOSTROPHE} blue counterstain.`,
          targetText: `...et du bleu d${STRAIGHT_APOSTROPHE}Evans comme contre-colorant.`,
        },
      );
    });
  });

  // Reported by the client: "Hyperlipémique" flagged as missing when the target
  // reads "hyperlipémiques". Inflected forms are valid translations of the term.
  describe('inflected forms of the term are accepted', () => {
    it('accepts a plural target term', async () => {
      await expectNotFlagged(
        { source: 'Hyperlipemic', target: 'Hyperlipémique' },
        {
          sourceText:
            'Specimens that are hemolyzed, hyperlipemic, or contaminated.',
          targetText:
            'Les échantillons hémolysés, hyperlipémiques ou contaminés peuvent entraîner des résultats erronés.',
        },
      );
    });

    it('accepts inflection on a non-final word of a multi-word term', async () => {
      await expectNotFlagged(
        { source: 'ULC Listed', target: 'Homologué ULC' },
        {
          sourceText: 'Addressable Sounder Base, Standard, ULC Listed',
          targetText: 'Base sonore adressable, standard, homologuée ULC',
        },
      );
    });

    it('accepts inflection on every word of a multi-word term', async () => {
      await expectNotFlagged(
        { source: 'sounder base', target: 'base sonore' },
        {
          sourceText: 'Addressable sounder base units',
          targetText: 'Des bases sonores adressables',
        },
      );
    });

    it('accepts an inflected source term so the check still runs', async () => {
      // Source side inflected AND target term genuinely missing -> must flag.
      await expectFlagged(
        { source: 'sounder base', target: 'base sonore' },
        {
          sourceText: 'Addressable sounder bases are listed',
          targetText: 'Les dispositifs adressables sont homologués',
        },
      );
    });

    it('does not treat a different word as an inflection', async () => {
      await expectFlagged(
        { source: 'card', target: 'carte' },
        {
          sourceText: 'Insert the card into the reader.',
          targetText: 'Insérez le carton dans le lecteur.',
        },
      );
    });
  });

  // Reported by the client: "Bleu d'Evans" flagged as missing although it is
  // present. Term lists come from Excel (curly apostrophe) while XLIFF content
  // often uses a straight one, and vice versa.
  describe('typographic apostrophes are treated as equivalent', () => {
    it('accepts a curly apostrophe in the term against a straight one in the target', async () => {
      await expectNotFlagged(
        {
          source: `Evans${CURLY_APOSTROPHE} Blue`,
          target: `Bleu d${CURLY_APOSTROPHE}Evans`,
        },
        {
          sourceText: `Conjugate contains Evans${STRAIGHT_APOSTROPHE} Blue counterstain dye.`,
          targetText: `...de colorant de contraste Bleu d${STRAIGHT_APOSTROPHE}Evans, qui peut être cancérigène.`,
        },
      );
    });

    it('accepts a straight apostrophe in the term against a curly one in the target', async () => {
      await expectNotFlagged(
        {
          source: `Evans${STRAIGHT_APOSTROPHE} Blue`,
          target: `Bleu d${STRAIGHT_APOSTROPHE}Evans`,
        },
        {
          sourceText: `Conjugate contains Evans${CURLY_APOSTROPHE} Blue counterstain dye.`,
          targetText: `...de colorant de contraste Bleu d${CURLY_APOSTROPHE}Evans, qui peut être cancérigène.`,
        },
      );
    });

    it('still detects the source term when apostrophe styles differ, so a real issue is not skipped', async () => {
      await expectFlagged(
        {
          source: `Evans${CURLY_APOSTROPHE} Blue`,
          target: `Bleu d${CURLY_APOSTROPHE}Evans`,
        },
        {
          sourceText: `Conjugate contains Evans${STRAIGHT_APOSTROPHE} Blue counterstain dye.`,
          targetText: `...de colorant de contraste bleu marine, qui peut être cancérigène.`,
        },
      );
    });
  });

  // File-based checks parse XLIFF with preserveWhitespace, so newlines and
  // non-breaking spaces from the source document survive into segment text.
  describe('whitespace variants inside a term are tolerated', () => {
    const term = {
      source: `Evans${STRAIGHT_APOSTROPHE} Blue`,
      target: `Bleu d${STRAIGHT_APOSTROPHE}Evans`,
    };
    const sourceText = `Conjugate contains Evans${STRAIGHT_APOSTROPHE} Blue counterstain dye.`;

    it('accepts a non-breaking space where the term has a plain space', async () => {
      await expectNotFlagged(term, {
        sourceText,
        targetText: `contraste Bleu${NBSP}d${STRAIGHT_APOSTROPHE}Evans, qui peut être cancérigène.`,
      });
    });

    it('accepts a narrow no-break space', async () => {
      await expectNotFlagged(term, {
        sourceText,
        targetText: `contraste Bleu${NARROW_NBSP}d${STRAIGHT_APOSTROPHE}Evans, qui peut être cancérigène.`,
      });
    });

    it('accepts a double space', async () => {
      await expectNotFlagged(term, {
        sourceText,
        targetText: `contraste Bleu  d${STRAIGHT_APOSTROPHE}Evans, qui peut être cancérigène.`,
      });
    });

    it('accepts a newline and indentation inside the term', async () => {
      await expectNotFlagged(term, {
        sourceText,
        targetText: `contraste Bleu\n        d${STRAIGHT_APOSTROPHE}Evans, qui peut être cancérigène.`,
      });
    });

    it('accepts trailing whitespace on the term list cell', async () => {
      await expectNotFlagged(
        {
          source: `Evans${STRAIGHT_APOSTROPHE} Blue `,
          target: `Bleu d${STRAIGHT_APOSTROPHE}Evans `,
        },
        {
          sourceText,
          targetText: `contraste Bleu d${STRAIGHT_APOSTROPHE}Evans, qui peut être cancérigène.`,
        },
      );
    });
  });

  // Reported by the client on the VMRD French term list, which maps the
  // abbreviation "IFA" -> "IFI" while 14 of its own longer entries keep "IFA"
  // untranslated in the French target. Translators follow the abbreviation
  // rule, so every one of those longer terms was reported as missing.
  describe("the term list's own sub-term mappings are honoured", () => {
    const vmrdList = [
      { source: 'IFA', target: 'IFI' },
      {
        source: 'Bartonella henselae IFA Human IgG Antibody Kit',
        target:
          'Kit de dosage des anticorps IgG humains par IFA pour Bartonella henselae',
      },
      { source: 'IFA Kit', target: 'Kit IFA' },
      { source: 'IgG', target: 'IgG' },
    ];

    const iufSource = 'Instructions For Use: BHG-120 IFA Kit';

    it('accepts a target that applies the abbreviation mapping (short term)', async () => {
      const results = await findingsForTerm(
        vmrdList,
        {
          sourceText: iufSource,
          targetText: 'Instructions d’utilisation : Kit IFI BHG-120',
        },
        'IFA Kit',
      );
      expect(results).toHaveLength(0);
    });

    it('accepts a target that applies the abbreviation mapping (long term)', async () => {
      const results = await findingsForTerm(
        vmrdList,
        {
          sourceText:
            'The Bartonella henselae IFA Human IgG Antibody Kit contains sufficient materials to perform 120 determinations.',
          targetText:
            'Le Kit de dosage des anticorps IgG humains par IFI pour Bartonella henselae contient des matériaux suffisants pour effectuer 120 analyses.',
        },
        'Bartonella henselae IFA Human IgG Antibody Kit',
      );
      expect(results).toHaveLength(0);
    });

    it('still accepts the literal expected form', async () => {
      const results = await findingsForTerm(
        vmrdList,
        {
          sourceText: iufSource,
          targetText: 'Instructions d’utilisation : Kit IFA BHG-120',
        },
        'IFA Kit',
      );
      expect(results).toHaveLength(0);
    });

    it('still flags a target that uses neither form', async () => {
      const results = await findingsForTerm(
        vmrdList,
        {
          sourceText: iufSource,
          targetText: 'Instructions d’utilisation : Trousse ELISA BHG-120',
        },
        'IFA Kit',
      );
      expect(results).toHaveLength(1);
    });

    it('does not substitute when the term list has no mapping for the sub-term', async () => {
      const results = await findingsForTerm(
        [{ source: 'IFA Kit', target: 'Kit IFA' }],
        {
          sourceText: iufSource,
          targetText: 'Instructions d’utilisation : Kit IFI BHG-120',
        },
        'IFA Kit',
      );
      expect(results).toHaveLength(1);
    });

    it('applies a multi-word sub-term mapping', async () => {
      const results = await findingsForTerm(
        [
          { source: 'Positive Control', target: 'Contrôle positif' },
          { source: 'Positive Control Slide', target: 'Lame Positive Control' },
        ],
        {
          sourceText: 'Place the Positive Control Slide on the rack.',
          targetText: 'Placez la Lame Contrôle positif sur le portoir.',
        },
        'Positive Control Slide',
      );
      expect(results).toHaveLength(0);
    });

    it('ignores mappings whose source and target are identical', async () => {
      // "IgG" -> "IgG" must not generate a bogus alternative that would let a
      // genuinely missing term pass.
      const results = await findingsForTerm(
        [
          { source: 'IgG', target: 'IgG' },
          { source: 'IgG Antibody', target: 'Anticorps IgG' },
        ],
        {
          sourceText: 'The IgG Antibody is detected.',
          targetText: "L'anticorps est détecté.",
        },
        'IgG Antibody',
      );
      expect(results).toHaveLength(1);
    });

    it('flags the abbreviation entry itself when the target keeps the English form', async () => {
      // The term list demands IFA -> IFI, so a target that keeps "IFA" does
      // breach that entry. This is the term list contradicting itself, and is
      // reported once against the abbreviation rather than against every
      // longer entry that contains it.
      const results = await findingsForTerm(
        vmrdList,
        {
          sourceText: iufSource,
          targetText: 'Instructions d’utilisation : Kit IFA BHG-120',
        },
        'IFA',
      );
      expect(results).toHaveLength(1);
    });
  });
});
