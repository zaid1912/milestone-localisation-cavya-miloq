import { resolveLanguageCode, LANGUAGE_NAME_TO_ISO } from './language-codes';

describe('resolveLanguageCode', () => {
  it('passes through ISO codes with a region (the working XLIFF path)', () => {
    expect(resolveLanguageCode('ru-RU')).toBe('ru');
    expect(resolveLanguageCode('en-US')).toBe('en');
  });

  it('passes through bare ISO codes', () => {
    expect(resolveLanguageCode('ru')).toBe('ru');
  });

  it('resolves the CSV display names that currently fail', () => {
    expect(resolveLanguageCode('Russian')).toBe('ru');
    expect(resolveLanguageCode('English (USA)')).toBe('en');
    expect(resolveLanguageCode('Arabic')).toBe('ar');
  });

  it('strips the regional parenthetical before matching', () => {
    expect(resolveLanguageCode('Russian (Kazakhstan)')).toBe('ru');
    expect(resolveLanguageCode('Spanish (Peru)')).toBe('es');
  });

  it('is case and whitespace insensitive', () => {
    expect(resolveLanguageCode('  russian  ')).toBe('ru');
  });

  it('returns null for unresolvable values so callers stay conservative', () => {
    expect(resolveLanguageCode('auto-detected')).toBeNull();
    expect(resolveLanguageCode('')).toBeNull();
  });

  it('covers every base name offered by the frontend picker', () => {
    expect(Object.keys(LANGUAGE_NAME_TO_ISO)).toHaveLength(93);
  });

  it('does not mistake a display name beginning with a code for that code', () => {
    // 'Armenian' must not resolve via the ISO branch just because it starts
    // with letters; it has to go through the name table.
    expect(resolveLanguageCode('Armenian')).toBe('hy');
    expect(resolveLanguageCode('Arabic')).not.toBe('ar-');
  });
});

describe('toLanguageCode (files module, now sharing this table)', () => {
  // Behaviour must be unchanged: it stores its result on the project row.
  const { toLanguageCode } = require('../../files/language-codes');

  it('maps display names to ISO codes', () => {
    expect(toLanguageCode('German')).toBe('de');
    expect(toLanguageCode('Russian (Kazakhstan)')).toBe('ru');
  });

  it('returns already-ISO values unchanged, unlike resolveLanguageCode', () => {
    expect(toLanguageCode('de-DE')).toBe('de-DE');
    expect(resolveLanguageCode('de-DE')).toBe('de');
  });

  it('returns unrecognised names unchanged', () => {
    expect(toLanguageCode('Klingon')).toBe('Klingon');
  });

  it('passes empty values straight through', () => {
    expect(toLanguageCode('')).toBe('');
  });
});
