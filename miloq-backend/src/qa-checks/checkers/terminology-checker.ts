import { CheckCategory } from '@prisma/client';
import { BaseChecker } from './base-checker';
import { SegmentData, CheckResult } from '../types/check-result.interface';

export interface TermEntry {
  source: string;
  target: string;
}

export class TerminologyChecker extends BaseChecker {
  protected checkCategory: CheckCategory = 'TERMINOLOGY';
  protected checkName = 'TerminologyChecker';

  private termList: TermEntry[];
  private subTermMappings: Array<{ target: string; pattern: string }> = [];

  private readonly expectedFormsCache = new Map<string, string[]>();

  constructor(termList: TermEntry[]) {
    super();
    // Deduplicate term list to prevent duplicate checks
    const originalCount = termList.length;
    this.termList = this.deduplicateTermList(termList);
    const deduplicatedCount = this.termList.length;
    this.subTermMappings = this.buildSubTermMappings(this.termList);

    if (originalCount !== deduplicatedCount) {
      console.log(
        `TerminologyChecker: Removed ${originalCount - deduplicatedCount} duplicate term entries (${originalCount} → ${deduplicatedCount})`,
      );
    }
  }

  /**
   * Deduplicate term list entries
   * If the same source->target pair appears multiple times, keep only one
   */
  private deduplicateTermList(termList: TermEntry[]): TermEntry[] {
    const seen = new Map<string, TermEntry>();

    for (const term of termList) {
      const key = `${term.source.trim().toLowerCase()}|||${term.target.trim().toLowerCase()}`;
      if (!seen.has(key)) {
        seen.set(key, term);
      }
    }

    return Array.from(seen.values());
  }

  /**
   * Entries that translate their source to something different, kept so a
   * longer entry's expected target can be re-read through them.
   *
   * Single-character sources are excluded — substituting those inside another
   * term would be noise rather than a glossary rule.
   */
  private buildSubTermMappings(
    termList: TermEntry[],
  ): Array<{ target: string; pattern: string }> {
    const mappings: Array<{ target: string; pattern: string }> = [];

    for (const term of termList) {
      const source = term.source.trim();
      const target = term.target.trim();

      if (source.length < 2 || !target) {
        continue;
      }
      if (source.toLowerCase() === target.toLowerCase()) {
        continue;
      }

      mappings.push({ target, pattern: this.buildSubTermPattern(source) });
    }

    return mappings;
  }

  /**
   * Whole-word pattern for locating a term inside another term's expected
   * target. Unlike matchTerm this allows no inflection: it rewrites a
   * canonical glossary string, not a translator's prose.
   */
  private buildSubTermPattern(source: string): string {
    const tokens = source
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .split(' ')
      .filter(Boolean)
      .map((token) =>
        token
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(
            TerminologyChecker.APOSTROPHES,
            TerminologyChecker.APOSTROPHE_CLASS,
          ),
      );

    // Lookarounds rather than consuming boundary characters, so adjacent
    // occurrences are all replaced.
    return `(?<![\\p{L}\\p{N}])${tokens.join('\\s+')}(?![\\p{L}\\p{N}])`;
  }

  /**
   * Every form of an expected target term that should be accepted.
   *
   * Term lists routinely disagree with themselves: the VMRD French list maps
   * the abbreviation "IFA" to "IFI", yet 14 of its own longer entries leave
   * "IFA" untranslated in the French target ("Kit de dosage ... par IFA ...").
   * A translator who applies the abbreviation rule then appears to have
   * omitted every one of those longer terms.
   *
   * So an expected target is also accepted with the list's own mappings
   * applied to it — all of them together, and each on its own, so a partially
   * applied rule still passes. The literal expected form always stays valid,
   * and a target matching none of the forms is still flagged.
   */
  private expectedTargetForms(targetTerm: string): string[] {
    const cached = this.expectedFormsCache.get(targetTerm);
    if (cached) {
      return cached;
    }

    const forms = [targetTerm];
    const applicable = this.subTermMappings.filter((mapping) =>
      new RegExp(mapping.pattern, 'iu').test(targetTerm),
    );

    const addForm = (form: string) => {
      if (form !== targetTerm && !forms.includes(form)) {
        forms.push(form);
      }
    };

    if (applicable.length > 0) {
      let allApplied = targetTerm;
      for (const mapping of applicable) {
        allApplied = allApplied.replace(
          new RegExp(mapping.pattern, 'giu'),
          mapping.target,
        );
      }
      addForm(allApplied);

      if (applicable.length > 1) {
        for (const mapping of applicable) {
          addForm(
            targetTerm.replace(
              new RegExp(mapping.pattern, 'giu'),
              mapping.target,
            ),
          );
        }
      }
    }

    this.expectedFormsCache.set(targetTerm, forms);
    return forms;
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async check(segments: SegmentData[]): Promise<CheckResult[]> {
    const results: CheckResult[] = [];

    // Skip if no term list provided
    if (!this.termList || this.termList.length === 0) {
      return results;
    }

    // Track checks already created for each segment to prevent duplicates
    const checksCreated = new Map<string, Set<string>>();

    // Check each segment
    for (const segment of segments) {
      const sourceText = segment.sourceText;
      const targetText = segment.targetText;

      // Initialize set for this segment if not exists
      if (!checksCreated.has(segment.segmentId)) {
        checksCreated.set(segment.segmentId, new Set<string>());
      }
      const segmentChecks = checksCreated.get(segment.segmentId)!;

      // Find all source terms that appear in the segment's source text
      for (const term of this.termList) {
        const sourceTerm = term.source.trim();
        const targetTerm = term.target.trim();

        // Skip empty terms
        if (!sourceTerm || !targetTerm) {
          continue;
        }

        // Create unique key for this check
        const checkKey = `${sourceTerm}|||${targetTerm}`;

        // Skip if we've already created a check for this term in this segment
        if (segmentChecks.has(checkKey)) {
          continue;
        }

        // Check if source term exists in source text (case-insensitive)
        if (this.containsTermCaseInsensitive(sourceText, sourceTerm)) {
          // Check if the target term exists in any form the term list makes
          // acceptable (see expectedTargetForms)
          const acceptedForms = this.expectedTargetForms(targetTerm);
          const targetTermFound = acceptedForms.some((form) =>
            this.containsTermCaseInsensitive(targetText, form),
          );

          if (!targetTermFound) {
            // Term is completely missing
            const position = this.findTermPosition(sourceText, sourceTerm);

            results.push(
              this.createCheckResult(
                segment,
                'terminology_mismatch',
                `Source term "${sourceTerm}" found, but expected target term "${targetTerm}" is missing in translation`,
                'warning',
                {
                  expectedValue: targetTerm,
                  actualValue: targetText,
                  position: position >= 0 ? position : undefined,
                  context: {
                    sourceTerm,
                    targetTerm,
                    sourceTermFound: true,
                    targetTermFound: false,
                    issueType: 'missing',
                  },
                },
              ),
            );

            // Mark this check as created
            segmentChecks.add(checkKey);
          }
          // If target term is found (regardless of capitalization), no error is reported
        }
      }
    }

    return results;
  }

  /**
   * Apostrophe-family characters that must be treated as equivalent. Term
   * lists authored in Excel get the typographic apostrophe (U+2019) by
   * autocorrect, while XLIFF content usually carries the straight one — a
   * literal comparison reports "Bleu d'Evans" as missing when it is present,
   * and in the other direction fails to detect the source term at all, which
   * silently skips the check.
   */
  private static readonly APOSTROPHES = /['’‘ʼ´]/g;
  private static readonly APOSTROPHE_CLASS = "['’‘ʼ´]";

  /**
   * How many trailing letters may be treated as an inflection of a token.
   *
   * Target languages inflect terms for number/gender/case ("Hyperlipémique" ->
   * "hyperlipémiques", "Homologué ULC" -> "homologuée ULC"), and those are
   * valid uses of the term — the AI prompt already states that relaxed,
   * inflection-tolerant glossary matching is the intended policy.
   *
   * The budget scales with token length so short tokens and acronyms stay
   * strict: "card" must not be satisfied by "cardiac", and "ULC" must stay
   * "ULC". Tokens under 4 characters get no tolerance at all.
   */
  private allowedInflectionLength(token: string): number {
    const length = Array.from(token).length;
    if (length < 4) {
      return 0;
    }
    return Math.min(3, Math.floor(length / 3));
  }

  /**
   * Build a regex fragment for one whitespace-delimited token of a term.
   */
  private buildTokenPattern(token: string): string {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const withApostrophes = escaped.replace(
      TerminologyChecker.APOSTROPHES,
      TerminologyChecker.APOSTROPHE_CLASS,
    );
    const inflection = this.allowedInflectionLength(token);
    return inflection > 0
      ? `${withApostrophes}[\\p{L}\\p{M}]{0,${inflection}}`
      : withApostrophes;
  }

  /**
   * Locate a term in text, tolerating the differences that are not real
   * terminology errors: capitalisation, apostrophe style, inflected forms, and
   * whitespace variants between the term's words.
   *
   * Tokens are joined with `\s+` rather than a literal space so a non-breaking
   * space, narrow no-break space, double space, or line break inside the term
   * still matches — file-based checks parse XLIFF with preserveWhitespace, so
   * the document's original line breaks survive into segment text.
   *
   * Word order and completeness stay strict: "click complete" still does not
   * satisfy "click on complete".
   */
  private matchTerm(text: string, term: string): RegExpExecArray | null {
    const normalizedTerm = term.normalize('NFC').trim().replace(/\s+/g, ' ');
    const tokens = normalizedTerm.split(' ').filter(Boolean);

    if (tokens.length === 0) {
      return null;
    }

    const body = tokens
      .map((token) => this.buildTokenPattern(token))
      .join('\\s+');

    // Boundaries use Unicode letter/number classes rather than \w, which is
    // ASCII-only and would treat an accented letter as a word boundary.
    const regex = new RegExp(
      `(^|[^\\p{L}\\p{N}])(${body})($|[^\\p{L}\\p{N}])`,
      'iu',
    );

    return regex.exec(text.normalize('NFC'));
  }

  /**
   * Check if text contains the term, ignoring differences that do not change
   * whether the term was actually used (see matchTerm).
   */
  private containsTermCaseInsensitive(text: string, term: string): boolean {
    return this.matchTerm(text, term) !== null;
  }

  /**
   * Find the position of a term in text
   * Returns the character position where the term starts
   */
  private findTermPosition(text: string, term: string): number {
    const match = this.matchTerm(text, term);

    if (!match) {
      return -1;
    }

    // Return position of the actual term (after the boundary character)
    return match.index + match[1].length;
  }
}
