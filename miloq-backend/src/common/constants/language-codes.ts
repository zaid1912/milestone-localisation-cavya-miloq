/**
 * Language values reach the batch-sizing classifiers in two different shapes:
 *
 *   - XLIFF uploads supply real ISO codes ("en-US", "ru-RU"), extracted from
 *     the file's source-language/target-language attributes.
 *   - CSV uploads supply display names ("Russian", "English (USA)") chosen
 *     from the frontend's languageOptions.ts picker.
 *
 * The classifiers match ISO 639-1 codes against `value.split('-')[0]`, so the
 * display-name path never matched anything and every CSV project fell through
 * to the conservative default batch size — regardless of script.
 *
 * The keys below are the 93 distinct base names of the 166 picker options with
 * their regional parentheticals stripped. `cebuno` reproduces the spelling used
 * in languageOptions.ts.
 */
export const LANGUAGE_NAME_TO_ISO: Record<string, string> = {
  afrikaans: 'af',
  albanian: 'sq',
  amharic: 'am',
  arabic: 'ar',
  armenian: 'hy',
  assamese: 'as',
  azerbaijani: 'az',
  basque: 'eu',
  bengali: 'bn',
  bhojpuri: 'bho',
  bodo: 'brx',
  bosnian: 'bs',
  bulgarian: 'bg',
  burmese: 'my',
  catalan: 'ca',
  cebuno: 'ceb',
  chinese: 'zh',
  croatian: 'hr',
  czech: 'cs',
  danish: 'da',
  dogri: 'doi',
  dutch: 'nl',
  english: 'en',
  estonian: 'et',
  filipino: 'fil',
  finnish: 'fi',
  french: 'fr',
  georgian: 'ka',
  german: 'de',
  greek: 'el',
  gujarati: 'gu',
  'haitian creole': 'ht',
  hebrew: 'he',
  hindi: 'hi',
  hungarian: 'hu',
  icelandic: 'is',
  indonesian: 'id',
  irish: 'ga',
  italian: 'it',
  japanese: 'ja',
  kannada: 'kn',
  kashmiri: 'ks',
  kazakh: 'kk',
  khmer: 'km',
  konkani: 'kok',
  korean: 'ko',
  lao: 'lo',
  latin: 'la',
  latvian: 'lv',
  lithuanian: 'lt',
  luxembourgish: 'lb',
  macedonian: 'mk',
  maithili: 'mai',
  malay: 'ms',
  malayalam: 'ml',
  maltese: 'mt',
  manipuri: 'mni',
  marathi: 'mr',
  mongolian: 'mn',
  nepali: 'ne',
  norwegian: 'no',
  odia: 'or',
  pashto: 'ps',
  persian: 'fa',
  polish: 'pl',
  portuguese: 'pt',
  punjabi: 'pa',
  romanian: 'ro',
  russian: 'ru',
  sanskrit: 'sa',
  santali: 'sat',
  serbian: 'sr',
  sindhi: 'sd',
  sinhala: 'si',
  slovak: 'sk',
  slovenian: 'sl',
  spanish: 'es',
  swahili: 'sw',
  swedish: 'sv',
  tagalog: 'tl',
  tamil: 'ta',
  telugu: 'te',
  thai: 'th',
  tibetan: 'bo',
  turkish: 'tr',
  ukrainian: 'uk',
  urdu: 'ur',
  uzbek: 'uz',
  vietnamese: 'vi',
  welsh: 'cy',
  xhosa: 'xh',
  yoruba: 'yo',
  zulu: 'zu',
};

/**
 * Normalises an ISO code or a display name to an ISO 639-1 base code.
 *
 * Returns null when the value cannot be resolved, so callers keep their
 * existing conservative default rather than guessing at a script.
 */
export function resolveLanguageCode(value: string): string | null {
  if (!value) return null;
  const normalized = value.toLowerCase().trim();
  if (!normalized || normalized === 'auto-detected') return null;

  // ISO form: two or three letters, optionally with a region suffix.
  const isoMatch = normalized.match(/^([a-z]{2,3})(-[a-z0-9]+)?$/);
  if (isoMatch) return isoMatch[1];

  const baseName = normalized.replace(/\s*\(.*\)\s*$/, '').trim();
  return LANGUAGE_NAME_TO_ISO[baseName] ?? null;
}
