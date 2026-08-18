import { LANGUAGE_NAME_TO_ISO } from '../common/constants/language-codes';

export function toLanguageCode(name: string): string {
  if (!name) return name;
  const base = name.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return LANGUAGE_NAME_TO_ISO[base.toLowerCase()] ?? base;
}
