import { Injectable, Logger } from '@nestjs/common';
import { Nodehun } from 'nodehun';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as https from 'https';
import * as http from 'http';

export interface SpellingError {
  word: string;
  position: number;
  suggestions: string[];
}

// LanguageTool API response types
interface LanguageToolMatch {
  message: string;
  offset: number;
  length: number;
  replacements: Array<{ value: string }>;
  rule?: {
    id: string;
    category?: {
      id: string;
      name: string;
    };
    issueType?: string;
  };
  context?: {
    text: string;
    offset: number;
    length: number;
  };
}

interface LanguageToolResponse {
  matches: LanguageToolMatch[];
}

/**
 * Simple LRU Cache for dictionaries
 */
class LRUCache<K, V> {
  private cache = new Map<K, V>();
  private maxSize: number;

  constructor(maxSize: number) {
    this.maxSize = maxSize;
  }

  get(key: K): V | undefined {
    if (!this.cache.has(key)) {
      return undefined;
    }
    const value = this.cache.get(key)!;
    this.cache.delete(key);
    this.cache.set(key, value);
    return value;
  }

  set(key: K, value: V): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }
    this.cache.set(key, value);
    if (this.cache.size > this.maxSize) {
      const firstKey = this.cache.keys().next().value as K;
      this.cache.delete(firstKey);
    }
  }

  has(key: K): boolean {
    return this.cache.has(key);
  }

  clear(): void {
    this.cache.clear();
  }

  size(): number {
    return this.cache.size;
  }

  keys(): IterableIterator<K> {
    return this.cache.keys();
  }
}

/**
 * Service for spell-checking using Nodehun (native Hunspell bindings)
 * Much faster than nspell pure JavaScript implementation
 */
@Injectable()
export class HunspellService {
  private readonly logger = new Logger(HunspellService.name);
  private dictionaries: LRUCache<string, Nodehun>;
  private dictionaryPath: string;
  private failedDictionaries = new Set<string>();
  private readonly MAX_CACHED_DICTIONARIES = 10;

  private languageToolUrl =
    process.env.LANGUAGETOOL_URL || 'http://127.0.0.1:8010';

  // Language code mappings - convert common codes to dictionary file names
  private languageMapping: Record<string, string> = {
    en: 'en',
    'en-us': 'en',
    'en-gb': 'en-GB',
    'en-ca': 'en-CA',
    'en-au': 'en-AU',
    'en-za': 'en-ZA',
    es: 'es',
    'es-es': 'es',
    'es-mx': 'es',
    fr: 'fr',
    'fr-fr': 'fr',
    de: 'de',
    'de-de': 'de',
    'de-at': 'de-AT',
    'de-ch': 'de-CH',
    it: 'it',
    'it-it': 'it',
    pt: 'pt',
    'pt-pt': 'pt-PT',
    'pt-br': 'pt-BR',
    nl: 'nl',
    'nl-nl': 'nl',
    pl: 'pl',
    'pl-pl': 'pl',
    ru: 'ru',
    'ru-ru': 'ru',
    ja: 'ja',
    'ja-jp': 'ja',
    zh: 'zh',
    'zh-cn': 'zh',
    ko: 'ko',
    'ko-kr': 'ko',
    ar: 'ar',
    he: 'he',
    no: 'nb',
    nb: 'nb',
    'nb-no': 'nb',
    da: 'da',
    sv: 'sv',
    'sv-se': 'sv',
    et: 'et', // Estonian - now works with nodehun!
    'et-ee': 'et',
    hr: 'hr',
    'hr-hr': 'hr',
    lt: 'lt',
    'lt-lt': 'lt',
    lv: 'lv',
    'lv-lv': 'lv',
    cs: 'cs',
    'cs-cz': 'cs',
    uk: 'uk',
    'uk-ua': 'uk',
    ro: 'ro',
    'ro-ro': 'ro',
    el: 'el',
    'el-gr': 'el',
    fi: 'fi',
    'fi-fi': 'fi',
    hu: 'hu',
    'hu-hu': 'hu',
    tr: 'tr',
    'tr-tr': 'tr',
    hi: 'hi',
    'hi-in': 'hi',
    id: 'id',
    'id-id': 'id',
    th: 'th',
    'th-th': 'th',
    vi: 'vi',
    'vi-vn': 'vi',
  };

  constructor() {
    this.dictionaryPath = path.join(process.cwd(), 'dictionaries');
    this.dictionaries = new LRUCache<string, Nodehun>(
      this.MAX_CACHED_DICTIONARIES,
    );
    this.logger.log(
      `HunspellService initialized with nodehun (native C++, max ${this.MAX_CACHED_DICTIONARIES} cached)`,
    );
    void this.ensureDictionaryDirectory();
  }

  private async ensureDictionaryDirectory(): Promise<void> {
    try {
      await fs.access(this.dictionaryPath);
    } catch {
      await fs.mkdir(this.dictionaryPath, { recursive: true });
      this.logger.log(`Created dictionary directory: ${this.dictionaryPath}`);
    }
  }

  private getDictionaryCode(languageCode: string): string {
    const normalized = languageCode.toLowerCase().replace('_', '-');
    return this.languageMapping[normalized] || languageCode;
  }

  private async dictionaryExists(dictCode: string): Promise<boolean> {
    try {
      const affPath = path.join(this.dictionaryPath, `${dictCode}.aff`);
      const dicPath = path.join(this.dictionaryPath, `${dictCode}.dic`);
      await fs.access(affPath);
      await fs.access(dicPath);
      return true;
    } catch {
      return false;
    }
  }

  private async downloadDictionary(dictCode: string): Promise<void> {
    const startTime = Date.now();
    this.logger.log(`Downloading dictionary for ${dictCode}...`);

    const baseUrl = `https://raw.githubusercontent.com/wooorm/dictionaries/main/dictionaries/${dictCode}`;
    const affUrl = `${baseUrl}/index.aff`;
    const dicUrl = `${baseUrl}/index.dic`;

    try {
      const affContent = await this.downloadFile(affUrl);
      await fs.writeFile(
        path.join(this.dictionaryPath, `${dictCode}.aff`),
        affContent,
      );

      const dicContent = await this.downloadFile(dicUrl);
      await fs.writeFile(
        path.join(this.dictionaryPath, `${dictCode}.dic`),
        dicContent,
      );

      const totalSize = affContent.length + dicContent.length;
      this.logger.log(
        `Downloaded dictionary for ${dictCode} (${(totalSize / 1024 / 1024).toFixed(2)}MB in ${Date.now() - startTime}ms)`,
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to download dictionary for ${dictCode}: ${errorMessage}`,
      );
      throw new Error(`Dictionary not available for ${dictCode}`);
    }
  }

  private downloadFile(url: string): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      https
        .get(url, (res) => {
          if (res.statusCode !== 200) {
            reject(new Error(`Failed to download: ${res.statusCode}`));
            return;
          }
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => resolve(Buffer.concat(chunks)));
          res.on('error', reject);
        })
        .on('error', reject);
    });
  }

  /**
   * Load dictionary using nodehun (native C++ - very fast!)
   */
  async loadDictionary(languageCode: string): Promise<Nodehun | null> {
    const dictCode = this.getDictionaryCode(languageCode);

    // Check cache
    const cached = this.dictionaries.get(dictCode);
    if (cached) {
      return cached;
    }

    // Check if failed before
    if (this.failedDictionaries.has(dictCode)) {
      return null;
    }

    // Download if needed
    const exists = await this.dictionaryExists(dictCode);
    if (!exists) {
      try {
        await this.downloadDictionary(dictCode);
      } catch (error) {
        this.failedDictionaries.add(dictCode);
        return null;
      }
    }

    try {
      const affPath = path.join(this.dictionaryPath, `${dictCode}.aff`);
      const dicPath = path.join(this.dictionaryPath, `${dictCode}.dic`);

      this.logger.log(`Loading dictionary for ${dictCode} with nodehun...`);
      const startTime = Date.now();

      // Read files
      const affBuffer = await fs.readFile(affPath);
      const dicBuffer = await fs.readFile(dicPath);

      // Create Nodehun instance (native C++ - very fast, typically <100ms!)
      const spellchecker = new Nodehun(affBuffer, dicBuffer);

      const loadTime = Date.now() - startTime;
      this.logger.log(
        `Dictionary ${dictCode} loaded in ${loadTime}ms (nodehun native C++)`,
      );

      // Cache it
      this.dictionaries.set(dictCode, spellchecker);

      return spellchecker;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to load dictionary for ${dictCode}: ${errorMessage}`,
      );
      this.failedDictionaries.add(dictCode);
      return null;
    }
  }

  /**
   * Check spelling using nodehun (async API)
   */
  async checkSpelling(
    text: string,
    languageCode: string,
  ): Promise<SpellingError[]> {
    if (!text || text.trim().length === 0) {
      return [];
    }

    const spellchecker = await this.loadDictionary(languageCode);

    // Fallback to LanguageTool if Hunspell unavailable
    if (!spellchecker) {
      this.logger.warn(
        `Hunspell dictionary not available for ${languageCode}, trying LanguageTool`,
      );
      return this.checkSpellingWithLanguageTool(text, languageCode);
    }

    const errors: SpellingError[] = [];
    const wordRegex = /[\p{L}\p{M}']+/gu;
    let match: RegExpExecArray | null;

    const checkPromises: Promise<void>[] = [];

    while ((match = wordRegex.exec(text)) !== null) {
      const word = match[0];
      const position = match.index;

      // Skip short words, numbers, acronyms
      if (word.length <= 2 || /\d/.test(word)) {
        continue;
      }
      if (word === word.toUpperCase() && word.length > 1) {
        continue;
      }

      const cleanWord = word.replace(/^'+|'+$/g, '');
      if (cleanWord.length <= 2) {
        continue;
      }

      // Check spelling asynchronously!
      checkPromises.push(
        (async () => {
          const isCorrect = await spellchecker.spell(cleanWord);

          if (!isCorrect) {
            // Get suggestions (returns null if correct, array if incorrect)
            const suggestions = await spellchecker.suggest(cleanWord);
            const suggestionList = suggestions || [];

            // Only report if we have suggestions or word is meaningful
            if (suggestionList.length > 0 || cleanWord.length >= 5) {
              errors.push({
                word: cleanWord,
                position,
                suggestions: suggestionList.slice(0, 5),
              });
            }
          }
        })(),
      );
    }

    // Wait for all spell checks to complete
    await Promise.all(checkPromises);

    return errors;
  }

  private async checkSpellingWithLanguageTool(
    text: string,
    languageCode: string,
  ): Promise<SpellingError[]> {
    try {
      const ltLanguageCode = this.mapToLanguageToolCode(languageCode);
      const postData = `language=${encodeURIComponent(ltLanguageCode)}&text=${encodeURIComponent(text)}`;
      const response: LanguageToolResponse =
        await this.makeLanguageToolRequest(postData);

      if (!response || !response.matches) {
        return [];
      }

      const errors: SpellingError[] = [];

      for (const match of response.matches) {
        const isSpellingError =
          match.rule?.category?.id === 'TYPOS' ||
          match.rule?.category?.id === 'SPELLING' ||
          match.rule?.issueType === 'misspelling';

        if (isSpellingError && match.context?.text) {
          const word = match.context.text.substring(
            match.context.offset,
            match.context.offset + match.context.length,
          );

          const suggestions = (match.replacements || [])
            .slice(0, 5)
            .map((r) => r.value);

          errors.push({
            word,
            position: match.offset,
            suggestions,
          });
        }
      }

      this.logger.log(
        `LanguageTool found ${errors.length} spelling errors for ${languageCode}`,
      );
      return errors;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `LanguageTool spell check failed for ${languageCode}: ${errorMessage}`,
      );
      return [];
    }
  }

  private mapToLanguageToolCode(languageCode: string): string {
    const normalized = languageCode.toLowerCase().replace('_', '-');
    const ltMapping: Record<string, string> = {
      ar: 'ar',
      zh: 'zh-CN',
      'zh-cn': 'zh-CN',
      'zh-tw': 'zh-TW',
      ja: 'ja-JP',
      'ja-jp': 'ja-JP',
      ko: 'ko',
      hi: 'hi',
      th: 'th-TH',
    };
    return ltMapping[normalized] || languageCode;
  }

  private makeLanguageToolRequest(
    postData: string,
  ): Promise<LanguageToolResponse> {
    return new Promise((resolve, reject) => {
      const url = new URL(`${this.languageToolUrl}/v2/check`);
      const isHttps = url.protocol === 'https:';
      let port: number | string = url.port;
      if (!port) {
        port = isHttps ? 443 : 80;
      }

      const options = {
        hostname: url.hostname,
        port: port,
        path: url.pathname,
        method: 'POST',
        timeout: 10000,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(postData),
        },
      };

      const requestModule = isHttps ? https : http;
      const req = requestModule.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          if (res.statusCode === 200) {
            try {
              resolve(JSON.parse(data) as LanguageToolResponse);
            } catch {
              reject(new Error('Failed to parse LanguageTool response'));
            }
          } else {
            reject(new Error(`LanguageTool returned status ${res.statusCode}`));
          }
        });
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('LanguageTool request timed out'));
      });

      req.on('error', (error) => {
        reject(error);
      });

      req.write(postData);
      req.end();
    });
  }

  async isCorrect(word: string, languageCode: string): Promise<boolean> {
    const spellchecker = await this.loadDictionary(languageCode);
    if (!spellchecker) {
      return true;
    }
    return spellchecker.spell(word);
  }

  async getSuggestions(word: string, languageCode: string): Promise<string[]> {
    const spellchecker = await this.loadDictionary(languageCode);
    if (!spellchecker) {
      return [];
    }
    const suggestions = await spellchecker.suggest(word);
    return suggestions || [];
  }

  clearCache(): void {
    const count = this.dictionaries.size();
    this.dictionaries.clear();
    this.failedDictionaries.clear();
    this.logger.log(`Dictionary cache cleared (freed ${count} dictionaries)`);
  }

  getLoadedLanguages(): string[] {
    return Array.from(this.dictionaries.keys());
  }

  getCacheStats(): {
    loaded: number;
    max: number;
    failed: number;
    languages: string[];
  } {
    return {
      loaded: this.dictionaries.size(),
      max: this.MAX_CACHED_DICTIONARIES,
      failed: this.failedDictionaries.size,
      languages: Array.from(this.dictionaries.keys()),
    };
  }

  async preloadDictionaries(
    languageCodes: string[] = ['en', 'es', 'fr', 'de', 'it', 'pt'],
  ): Promise<void> {
    this.logger.log(`Pre-loading ${languageCodes.length} dictionaries...`);
    const startTime = Date.now();
    const results: { success: string[]; failed: string[] } = {
      success: [],
      failed: [],
    };

    const loadPromises = languageCodes.map(async (langCode) => {
      try {
        const dict = await this.loadDictionary(langCode);
        if (dict) {
          results.success.push(langCode);
        } else {
          results.failed.push(langCode);
        }
      } catch (error) {
        results.failed.push(langCode);
      }
    });

    await Promise.allSettled(loadPromises);

    const totalTime = Date.now() - startTime;
    this.logger.log(
      `Pre-loading completed in ${totalTime}ms (${results.success.length} successful, ${results.failed.length} failed)`,
    );
  }
}
