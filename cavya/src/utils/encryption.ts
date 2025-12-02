import CryptoJS from 'crypto-js';

/**
 * Encrypts glossary text using AES and userId as the passphrase
 */
export function encryptGlossaryOrStyleguide(glossaryText: string, userId: string): string {
  try {
    if (!userId) throw new Error("Missing userId for encryption");
    const encrypted = CryptoJS.AES.encrypt(glossaryText, userId).toString();
    return encrypted;
  } catch (error) {
    console.error("Encryption failed:", error);
    throw new Error("Failed to encrypt glossary");
  }
}

/**
 * Decrypts glossary text using AES and userId as the passphrase
 */
export function decryptGlossaryOrStyleguide(encryptedText: string, userId: string): string {
  try {
    if (!encryptedText || !userId) {
      throw new Error("Missing encrypted text or user ID");
    }

    const decrypted = CryptoJS.AES.decrypt(encryptedText, userId);
    const decryptedText = decrypted.toString(CryptoJS.enc.Utf8);

    if (!decryptedText || decryptedText.length === 0) {
      throw new Error("Decrypted text is empty - possible wrong key or corrupted data");
    }

    return decryptedText;
  } catch (error) {
    console.error("Decryption failed:", error);
    throw new Error("Failed to decrypt glossary");
  }
}

/**
 * Utility to check if text is encrypted (base64 format)
 */
export function isEncrypted(text: string): boolean {
  try {
    return btoa(atob(text)) === text && text.length > 100;
  } catch {
    return false;
  }
}

/**
 * Safe decryption that falls back to original text if decryption fails
 */
export function safeDecryptGlossary(encryptedText: string, userId: string): string {
  try {
    if (!isEncrypted(encryptedText)) {
      console.log("Text does not appear to be encrypted, returning as-is");
      return encryptedText;
    }

    return decryptGlossaryOrStyleguide(encryptedText, userId);
  } catch (error) {
    console.warn("Decryption failed, returning original text:", error);
    return encryptedText;
  }
}



export function ecryptFileContent(fileText: string, styleguideOrGlossaryId: string): string {
  try {
    if (!styleguideOrGlossaryId) throw new Error("Missing Style Guide Id or Glossary Id for encryption");
    const encrypted = CryptoJS.AES.encrypt(fileText, styleguideOrGlossaryId).toString();
    return encrypted;
  } catch (error) {
    console.error("Encryption failed:", error);
    throw new Error("Failed to encrypt file content");
  }
}