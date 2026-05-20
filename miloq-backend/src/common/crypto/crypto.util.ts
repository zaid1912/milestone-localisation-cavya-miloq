import * as CryptoJS from 'crypto-js';

export function encryptText(plain: string, userId: string): string {
  if (!userId) throw new Error('Missing userId for encryption');
  return CryptoJS.AES.encrypt(plain, userId).toString();
}

export function decryptText(cipher: string, userId: string): string {
  const bytes = CryptoJS.AES.decrypt(cipher, userId);
  return bytes.toString(CryptoJS.enc.Utf8);
}

export function isEncrypted(text: string): boolean {
  if (!text || text.length < 24) return false;
  if (!text.startsWith('U2FsdGVkX1')) return false;
  return /^[A-Za-z0-9+/=\r\n]+$/.test(text);
}

export function safeDecrypt(
  text: string | null | undefined,
  userId: string,
): string | null {
  if (text == null) return null;
  if (!isEncrypted(text)) return text;
  try {
    const out = decryptText(text, userId);
    return out && out.length > 0 ? out : text;
  } catch {
    return text;
  }
}
