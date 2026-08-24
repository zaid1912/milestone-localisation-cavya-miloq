import { resolveLanguageCode } from '../common/constants/language-codes';
export interface BatchSizeInputs {
  /** Upper bound from the target language's script (Arabic 10, non-Roman 15, Roman 80). */
  scriptCap: number;
  /** Upper bound from the prompt's input-token budget. */
  inputCap: number;
  /** The provider's configured max_tokens — the hard ceiling on response length. */
  maxTokens: number;
  estOutputTokensPerSegment: number;
  outputSafetyFactor?: number;
}

export const DEFAULT_OUTPUT_SAFETY_FACTOR = 0.8;
export const DEFAULT_OUTPUT_TOKENS_PER_SEGMENT = 170;

/**
 * Batch size bounded by output as well as input.
 *
 * The original sizing budgeted only input against the context window and
 * ignored `max_tokens` entirely. A Roman-script batch of 80 segments needs
 * roughly 80 x 170 = 13,600 output tokens; against a configured max_tokens of
 * 8,000 that truncates. `stop_reason` was never checked, so the truncated
 * response was parsed as a partial and every segment past the cut silently
 * became SKIPPED — the reason large batches "often" failed on Roman files.
 *
 * The output cap can only ever lower the batch size, so introducing it cannot
 * increase truncation risk anywhere it applies.
 */
export function resolveBatchSize(i: BatchSizeInputs): number {
  const factor = i.outputSafetyFactor ?? DEFAULT_OUTPUT_SAFETY_FACTOR;
  const outputCap = Math.floor(
    (i.maxTokens * factor) / i.estOutputTokensPerSegment,
  );
  return Math.max(1, Math.min(i.scriptCap, i.inputCap, outputCap));
}

/** Script classes drive the upper bound on batch size. */
export type ScriptClass = 'arabic' | 'non-roman' | 'roman' | 'unclassified';

/** Latin-script languages tolerate the largest batches. */
const ROMAN_LANGUAGES = new Set<string>([
  'en',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'nl',
  'pl',
  'ro',
  'cs',
  'sk',
  'hu',
  'da',
  'sv',
  'no',
  'fi',
  'tr',
  'id',
  'ms',
  'tl',
  'vi',
  'sq',
  'hr',
  'sl',
  'et',
  'lv',
  'lt',
  'mt',
  'ga',
  'cy',
  'eu',
  'ca',
  'gl',
  'af',
  'sw',
  'zu',
  'xh',
  'sn',
  'st',
  'rw',
  'ny',
  'mg',
  'sm',
  'to',
  'fj',
  'haw',
  'is',
  'fo',
  'lb',
]);

/** Non-Latin scripts tokenise less efficiently, so batches stay smaller. */
const NON_ROMAN_LANGUAGES = new Set<string>([
  'ar',
  'he',
  'fa',
  'ur',
  'ps',
  'yi',
  'zh',
  'ja',
  'ko',
  'th',
  'lo',
  'my',
  'km',
  'ru',
  'uk',
  'bg',
  'sr',
  'mk',
  'be',
  'kk',
  'ky',
  'tg',
  'mn',
  'hi',
  'bn',
  'pa',
  'gu',
  'or',
  'ta',
  'te',
  'kn',
  'ml',
  'si',
  'ne',
  'mr',
  'sd',
  'as',
  'ks',
  'dz',
  'bo',
  'am',
  'ti',
  'om',
  'so',
  'el',
  'hy',
  'ka',
  'iu',
  'chr',
]);

export const SCRIPT_CAPS: Record<ScriptClass, number> = {
  arabic: 10,
  'non-roman': 15,
  roman: 80,
  unclassified: 15,
};

/**
 * Upper bound on batch size for a target language, accepting either an ISO
 * code ("de-DE", from XLIFF) or a display name ("German", from the CSV upload
 * picker). An unrecognised value falls back to the conservative default rather
 * than guessing at the script.
 *
 * Shared by the analysis runner and the pre-flight cost estimator so the two
 * cannot disagree about how many batches a file will take.
 */
export function resolveScriptCap(languageValue: string): {
  cap: number;
  scriptClass: ScriptClass;
  code: string | null;
} {
  const code = resolveLanguageCode(languageValue);
  let scriptClass: ScriptClass = 'unclassified';
  if (code === 'ar') scriptClass = 'arabic';
  else if (code && NON_ROMAN_LANGUAGES.has(code)) scriptClass = 'non-roman';
  else if (code && ROMAN_LANGUAGES.has(code)) scriptClass = 'roman';
  return { cap: SCRIPT_CAPS[scriptClass], scriptClass, code };
}
