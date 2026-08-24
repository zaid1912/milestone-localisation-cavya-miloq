import { FileValidationService } from './file-validation.service';

describe('FileValidationService - bilingual CSV resilience', () => {
  let service: FileValidationService;

  beforeEach(() => {
    service = new FileValidationService();
  });

  const brokenRow =
    'source,target\nPrivacy Policy,"Política de Privacidad";\nCookie,Galleta\n';

  it('validates a CSV with a quoted field + trailing junk instead of rejecting it', () => {
    const result = service.validateBilingualCSVContent(brokenRow);
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('cleans the residual quotes and trailing junk from the parsed value', () => {
    const parsed = service.parseCSVForBilingual(brokenRow, 'en', 'es');
    const privacy = parsed.segments.find(
      (s) => s.sourceText === 'Privacy Policy',
    );
    expect(privacy).toBeDefined();
    expect(privacy!.targetText).toBe('Política de Privacidad');
  });

  it('leaves well-formed quoted fields (with internal commas) intact', () => {
    const csv = 'source,target\n"Hello, world","Hola, mundo"\n';
    const parsed = service.parseCSVForBilingual(csv, 'en', 'es');
    expect(parsed.segments[0].sourceText).toBe('Hello, world');
    expect(parsed.segments[0].targetText).toBe('Hola, mundo');
  });

  it('preserves escaped inner quotes in well-formed fields', () => {
    const csv = 'source,target\n"She said ""hi""","Dijo ""hola"""\n';
    const parsed = service.parseCSVForBilingual(csv, 'en', 'es');
    expect(parsed.segments[0].sourceText).toBe('She said "hi"');
    expect(parsed.segments[0].targetText).toBe('Dijo "hola"');
  });

  it('leaves plain unquoted rows unaffected', () => {
    const csv = 'source,target\nCookie,Galleta\n';
    const parsed = service.parseCSVForBilingual(csv, 'en', 'es');
    expect(parsed.segments[0].sourceText).toBe('Cookie');
    expect(parsed.segments[0].targetText).toBe('Galleta');
  });
});

describe('FileValidationService - term list column detection', () => {
  let service: FileValidationService;

  beforeEach(() => {
    service = new FileValidationService();
  });

  /**
   * Real term lists name their target column after the target language. Only
   * 'hindi' was recognised, so every other language resolved to no target
   * column and the list parsed to zero pairs — silently skipping terminology
   * checks for that file rather than reporting anything.
   */
  const languageHeaders = [
    'French',
    'Arabic',
    'Italian',
    'Spanish',
    'Danish',
    'Swedish',
    'Ukrainian',
    'Chinese (Simplified)',
    'Arabic (Egypt)',
    'Spanish LatAm',
  ];

  it.each(languageHeaders)(
    'reads a term list whose target column is named "%s"',
    (language) => {
      const csv = `English,${language}\nBlood Bag,poche de sang\nTERUMO,TERUMO\n`;
      const terms = service.parseTermListToJSON(csv);
      expect(terms).toEqual([
        { source: 'Blood Bag', target: 'poche de sang' },
        { source: 'TERUMO', target: 'TERUMO' },
      ]);
    },
  );

  it('handles a source header that also carries a keyword', () => {
    // 'English(Source)' matches both source keywords; German matches none.
    const csv = 'English(Source),German\nBlood Bag,Blutbeutel\n';
    expect(service.parseTermListToJSON(csv)).toEqual([
      { source: 'Blood Bag', target: 'Blutbeutel' },
    ]);
  });

  it('skips trailing empty header columns when picking the target', () => {
    // Spreadsheet exports routinely carry empty trailing columns.
    const csv = 'English,,,Polish\nCookie,Ciasteczko\n';
    expect(service.parseTermListToJSON(csv)).toEqual([]);

    const realistic = 'English,Polish,,,,\nCookie,Ciasteczko,,,,\n';
    expect(service.parseTermListToJSON(realistic)).toEqual([
      { source: 'Cookie', target: 'Ciasteczko' },
    ]);
  });

  it('resolves the source side when only the target is named', () => {
    const csv = 'Deutsch,Translation\nBlutbeutel,Blood Bag\n';
    expect(service.parseTermListToJSON(csv)).toEqual([
      { source: 'Blutbeutel', target: 'Blood Bag' },
    ]);
  });

  it('still reads explicit source/target headers', () => {
    const csv = 'source,target\nCookie,Galleta\n';
    expect(service.parseTermListToJSON(csv)).toEqual([
      { source: 'Cookie', target: 'Galleta' },
    ]);
  });

  it('still falls back to the first two columns when neither side is named', () => {
    const csv = 'Deutsch,Norsk\nProdukt,Produkt\n';
    expect(service.parseTermListToJSON(csv)).toEqual([
      { source: 'Produkt', target: 'Produkt' },
    ]);
  });

  it('keeps recognising hindi, which was the only language hardcoded', () => {
    const csv = 'English,Hindi,,,,\nCookies,कुकीज़,,,,\n';
    expect(service.parseTermListToJSON(csv)).toEqual([
      { source: 'Cookies', target: 'कुकीज़' },
    ]);
  });

  it('returns nothing for a single-column sheet rather than throwing', () => {
    expect(service.parseTermListToJSON('English\nCookie\n')).toEqual([]);
  });

  it('returns nothing when there are no data rows', () => {
    expect(service.parseTermListToJSON('English,French\n')).toEqual([]);
  });
});
