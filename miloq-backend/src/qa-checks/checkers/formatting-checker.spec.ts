import { FormattingChecker } from './formatting-checker';
import { SegmentData } from '../types/check-result.interface';

const NBSP = ' ';

async function nbspFindings(
  targetText: string,
  targetLanguage?: string,
  sourceText = 'Read at 400X magnification: 2 to 8 C',
) {
  const segments: SegmentData[] = [
    {
      segmentId: '1',
      segmentOrder: 1,
      sourceText,
      targetText,
      targetLanguage,
    },
  ];
  const results = await new FormattingChecker().check(segments);
  return results.filter((r) => r.checkType === 'non_breaking_space');
}

describe('FormattingChecker non-breaking space check', () => {
  // A non-breaking space is mandatory typography in these positions, so
  // flagging it produced one false positive per segment on French files.
  describe('conventional French typography is not flagged', () => {
    it.each([
      ['before a colon', `Instructions d’utilisation${NBSP}: Kit IFI BHG-120`],
      ['before a semicolon', `Voir la notice${NBSP}; conserver au frais`],
      ['before an exclamation mark', `Attention${NBSP}!`],
      ['before a question mark', `Est-ce correct${NBSP}?`],
      ['before a closing guillemet', `« contrôle positif${NBSP}»`],
      ['after an opening guillemet', `«${NBSP}contrôle positif »`],
    ])('accepts a non-breaking space %s', async (_label, target) => {
      expect(await nbspFindings(target, 'fr-FR')).toHaveLength(0);
    });
  });

  // Separating a value from its unit with a non-breaking space is the SI
  // recommendation, so it is correct in every target language.
  describe('value/unit separation is not flagged in any language', () => {
    it.each([
      ['degrees', `De 2 à 8${NBSP}˚C`, 'fr-FR'],
      ['percent', `moins de 0,03${NBSP}% (p/v)`, 'fr-FR'],
      ['microlitres', `Ajouter 50${NBSP}μL de diluant`, 'fr-FR'],
      ['thousands separator', `1${NBSP}000 déterminations`, 'fr-FR'],
      ['ordinal indicator', `Lot n°${NBSP}1`, 'fr-FR'],
      ['unit in a non-French language', `2 bis 8${NBSP}°C`, 'de-DE'],
      ['unit with no language information', `2 to 8${NBSP}°C`, undefined],
    ])('accepts a non-breaking space for %s', async (_label, target, lang) => {
      expect(await nbspFindings(target, lang)).toHaveLength(0);
    });
  });

  describe('genuinely stray non-breaking spaces are still flagged', () => {
    it('flags a non-breaking space between two ordinary words', async () => {
      expect(
        await nbspFindings(`Lire la lame${NBSP}de substrat coloré`, 'fr-FR'),
      ).toHaveLength(1);
    });

    it('flags a French-punctuation-style space in a language without that rule', async () => {
      expect(
        await nbspFindings(`Instructions${NBSP}: Kit IFI`, 'de-DE'),
      ).toHaveLength(1);
    });

    it('reports the occurrence count of stray spaces only', async () => {
      // Two stray, plus one legitimate before the colon -> count must be 2.
      const results = await nbspFindings(
        `Lire la lame${NBSP}de substrat${NBSP}coloré${NBSP}: fin`,
        'fr-FR',
      );
      expect(results).toHaveLength(1);
      expect(results[0].description).toContain('2 occurrence');
    });
  });

  describe('unaffected behaviour', () => {
    it('does not flag a target with no non-breaking spaces', async () => {
      expect(await nbspFindings('Instructions normales', 'fr-FR')).toHaveLength(
        0,
      );
    });
  });
});
