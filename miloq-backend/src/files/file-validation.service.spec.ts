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
