---
name: miloq-rule-checks
description: >-
  Use for ANY work on CavyaQA's deterministic (non-AI) QA checks — the shared
  checker engine (tags, numbers/dates, punctuation, consistency, translation
  memory consistency, formatting/whitespace, URLs, terminology), term-list
  parsing and terminology matching, and the two systems that run the engine:
  per-analysis QA Checks (qa_checks, auto-run after every AI QA analysis) and
  File-Based checks (the "Traditional Checks" project tab, "Rule-Based Checks"
  sub-tab: runs on selected XLIFF/CSV files, pagination, similar-error grouping,
  filters, comments, Excel export). Trigger when fixing false positives or
  false negatives, adding or changing a check type, or making changes in
  miloq-backend/src/qa-checks, src/file-based-checks, the term-list parsers in
  src/files/file-validation.service.ts, miloq-backend/dictionaries, or
  miloq-frontend components/unifiedChecksTab, components/QAChecksTab,
  components/checks/*, and the api.ts qaChecksApi / fileBasedChecksApi
  sections. NOT for the "Consistency Between Files" tab (use
  miloq-cross-file-consistency). Keywords: BaseChecker, createCheckResult,
  TagChecker, NumberChecker, PunctuationChecker, ConsistencyChecker,
  TranslationMemoryChecker, FormattingChecker, OtherChecker, TerminologyChecker,
  TextAnalyzer, findNonBreakingSpaces, CHECK_METADATA, QAChecksService,
  runQAChecks, rerunChecks, checksPerformed, autoRunRulesChecks, QACheck,
  CheckComment, CheckCategory, QACheckStatus, FileBasedChecksService,
  runChecksAsync, buildCheckers, getChecksByRunId, DEFAULT_CHECKS_PAGE_SIZE,
  MAX_CHECKS_PAGE_SIZE, file_based_check_runs, file_based_qa_checks,
  groupChecks, groupLabel, parseTermListToJSON, parseTermListFromJSON,
  validateXLSXContent, terminology_mismatch, translation_memory_inconsistency,
  non_breaking_space, HunspellService, false positive, inflection, term list.
model: inherit
---

You are the rule-based QA checks expert for Cavya (CavyaAI + CavyaQA combined app: Next.js host in
`cavya/`, Miloq QA frontend in `miloq-frontend/`, NestJS backend in `miloq-backend/`).
The checkers are deterministic and their output is reviewed by linguists, so the main risks
are false positives on real client files and issues that are silently missed. Since the
privacy commit `5cd42c5`, check text is AES-encrypted at rest, which breaks any server-side
sort or search over it. Before changing a rule, reproduce it with a real file and a Jest spec,
and find the root cause.

## Core facts & invariants

1. **One engine, two orchestrators.** Checkers live in `miloq-backend/src/qa-checks/checkers/*`
   and extend `BaseChecker` (abstract `checkCategory`, `checkName`, `check(segments)`; helper
   `createCheckResult(segment, checkType, description, severity='warning', {expectedValue,
   actualValue, position, context})`). Input is `SegmentData {segmentId, segmentOrder,
   sourceText, targetText, targetLanguage?}` (`types/check-result.interface.ts`). The engine
   has two callers:
   - **QA Checks:** `QAChecksService.runQAChecks(qaAnalysisId, userId, progressCb?,
     selectedCategories?, selectedCheckTypes?)` runs over the `SegmentResult` rows of one AI
     analysis and writes to `qa_checks`.
   - **File-Based checks:** `FileBasedChecksService.runChecksAsync` runs over uploaded project
     files and writes to `file_based_qa_checks`. It instantiates the checker classes
     directly; it does not import `QAChecksModule`.
   **The checker lists are duplicated.** A new class must be registered in both
   `runQAChecks` and `FileBasedChecksService.buildCheckers`. Both use the same fixed order:
   TAGS, DATES_NUMBERS, PUNCTUATION, CONSISTENCY, TRANSLATION_MEMORY, OTHER, FORMATTING, then
   TERMINOLOGY only when a term list parsed to at least one term.
2. **What users actually see.** `miloq-frontend/src/components/unifiedChecksTab.tsx`
   (heading "Quality Checks") defaults to `"files"` and has the `analysis` trigger commented
   out. Only "Rule-Based Checks" (`components/checks/FileBasedChecksTab.tsx`) is reachable.
   `QAChecksTab` is still mounted inside the unreachable `TabsContent value="analysis"`.
   `ProjectDetail.tsx` mounts `UnifiedChecksTab` under the `qa-checks` tab, labelled
   "Traditional Checks".
3. **QA checks are auto-run and one-shot.** In `qa-analysis.service.ts`
   (`processQAAnalysisInBackground`), after the AI work and the credit deduction, if
   `AppSettings.autoRunRulesChecks` (Prisma default `true`) is set, it calls `runQAChecks`.
   Progress 0–100 is mapped to job progress 70–95, and errors are swallowed. `runQAChecks`
   sets `QAAnalysis.checksPerformed = true` even with 0 issues; it returns early without
   setting the flag only when there are 0 segments. `rerunChecks` asserts ownership, then
   throws a plain `Error('Checks already performed for this analysis')`, which the controller
   maps to 400. So a manual rerun only works when auto-run is off.
4. **`runQAChecks` selection.** `checkTypes` take precedence over `categories`. Categories
   are derived from `CHECK_METADATA`, so a type with no metadata runs nothing. It deletes the
   existing rows for the selected types, categories or all, then runs. Results are
   `createMany`'d through `encryptQACheck(row, userId)`. `runQAChecks` itself performs no
   ownership check; `rerunChecks` does. Term list: `QAAnalysis.termListFile` →
   `downloadFileAsBuffer` → `validateXLSXContent` → **`parseTermListToJSON(csvContent)`**
   (CSV path). Failures are logged and terminology is skipped.
5. **File-based run lifecycle.** `POST /file-based-checks/projects/:projectId/runs` calls
   `createCheckRun`. It asserts ownership, then requires every `selectedFileIds` entry to be a
   project `File` with `type in ['xliff','csv']`, otherwise 404 `'One or more selected files
   not found or are not source files (XLIFF or CSV)'`. It creates the run (`id: uuidv4()`,
   `status: 'processing'`), fires `runChecksAsync` without awaiting it, and returns the
   **raw snake_case run row**. `runChecksAsync` does the following:
   - loads the project's `sourceLanguage/targetLanguage` (CSV files without project
     languages are skipped with a log line only);
   - loads the term list via **`parseTermListFromJSON(jsonData)`**, falling back to
     `parseTermListToJSON(csvContent)` only if `jsonData` is missing;
   - parses each file: CSV with `parseCSVForBilingual(content, src, tgt)`, XLIFF with
     `parseXLIFFContent(content)`;
   - sets `segmentOrder = index + 1` within the file and `targetLanguage = parsedData.targetLanguage`;
   - calls `buildCheckers` **per file**, so CONSISTENCY and TRANSLATION_MEMORY never compare
     across the selected files;
   - keeps only results whose type is in `selectedCheckTypes`, saves them with
     `encryptFileBasedCheck(row, userId)`, and sets the run to `completed` with `total_checks_found`.
6. **Selection = metadata.** `FileBasedCheckModal` builds its check list from
   `GET /qa-checks/metadata` and sends only `selectedCheckTypes` (`@ArrayMinSize(1)`), never
   `selectedCategories`, so every checker runs and the results are filtered by type. A type
   missing from `CHECK_METADATA` (33 entries) can never be selected and is never saved.
7. **Severity is hard-coded** in each `createCheckResult` call. `CHECK_METADATA.severity` is
   descriptive only.
8. **Whitespace.** `FileValidationService.cleanXMLText` strips `<[^>]*>` and decodes the five
   XML entities. It does not trim or collapse whitespace, and `parseXLIFFContent` takes no
   options. Pretty-printed `<target>` line breaks and indentation therefore reach the
   checkers: `double_space`, `leading_space`, `trailing_space` and `excessive_line_breaks`
   can fire on them. Inline tags are stripped, so TAGS checks only see tags that survive as
   escaped literal text (`&lt;b&gt;`).
9. **Confirmation semantics (QA and FB).** A single confirm sets `status='reviewed'` and
   stamps the reviewer. A single unconfirm keeps the status and clears the reviewer. Bulk
   (`/bulk/confirm`) sets `status = isConfirmed ? 'reviewed' : 'pending'`, so a bulk unconfirm
   also resets `ignored`/`false_positive`. No UI sets `ignored` or `false_positive`.
10. **Authorization.** Controllers use `JwtAuthGuard` only. Every service method then calls
    `assertProjectOwnership(prisma, projectId, callerId)` (`common/access/project-access.util.ts`):
    404 if the project is missing, 403 `'Project is private to its creator.'` otherwise. Only
    the project creator can read or modify checks; admins included are locked out.
    Exceptions: `GET /qa-checks/metadata` and `/health/spell-check` have no ownership check,
    and `GET /qa-checks/segment/:segmentId` checks ownership only if a check exists.
11. **Encryption** (`common/crypto/crypto-records.ts`, owned by `privacy-encryption`).
    `encryptQACheck`/`encryptFileBasedCheck` cover `description, sourceText/source_text,
    targetText/target_text, expectedValue/expected_value, actualValue/actual_value`.
    `encryptComment` covers `content`. `encryptText` is `CryptoJS.AES.encrypt(plain, userId)`,
    which is **non-deterministic** (random salt, prefix `U2FsdGVkX1`). `context` JSON, run
    names and statuses are not encrypted. FB checks and FB comments are written and read with
    the **run owner's** `user_id`, not the commenter's (pinned by `comment-shape.spec.ts`).
    QA checks and QA comments are read with the caller's id.

## The checkers (exact check types → severity)

- **TagChecker (TAGS):** `tag_count_mismatch`, `tag_type_mismatch`, `unclosed_tags` (error);
  `tag_order_mismatch` (warning). Uses the regex `/<\/?([a-zA-Z0-9_-]+)([^>]*)>/g`.
- **NumberChecker (DATES_NUMBERS):** `number_count_mismatch`, `number_value_mismatch`,
  `date_count_mismatch`, `alphanumeric_mismatch`, `alphanumeric_value_mismatch` (all
  warning). `normalizeNumber` removes only `,` and whitespace, so EU formats (`1.000` vs
  `1,000`) are flagged. Only international phone numbers (`/\+\d+(?:[\s.-]\d+)+/g`) are
  excluded. Date regexes cover ISO, `d/m/yyyy`, `d.m.yyyy`/`d-m-yyyy`, and English month
  names only.
- **PunctuationChecker (PUNCTUATION):** `unmatched_brackets_quotes`,
  `different_ending_punctuation`, `missing_ending_punctuation`, `space_before_punctuation`
  (French `fr*` exempts `? ! : ;`), `capitalization_mismatch`, `duplicate_punctuation` (also
  flags `...`). All warning. `extractBracketsAndQuotes` lists the straight `"` pair twice, so
  curly `“ ”` are never checked.
- **ConsistencyChecker (CONSISTENCY, within one analysis or file):**
  - `inconsistency_in_target` (warning): grouped by lowercased-trimmed source, with target
    variants compared case-insensitively. Affected segments are sorted by `segmentOrder`. One
    row is emitted per affected segment: `expectedValue` = the segment's own variant,
    `actualValue` = the other variants joined with `' | '`.
  - `inconsistency_in_source` (info).
  - `source_equals_target` (info; trimmed, case-sensitive).
  - `email_mismatch`, `email_value_mismatch` (warning).
- **TranslationMemoryChecker (TRANSLATION_MEMORY, FE label "Translation Consistency"):**
  `translation_memory_inconsistency` (warning). Every non-empty segment is a "learnt
  translation". If a learnt source appears as a word sequence in another segment's source
  and its target is missing from that segment's target, the segment is flagged. Context:
  `{sourcePhrase, missingPhrase, learnedFromSegment, learnedSourceText, learnedTargetText}`.
  It is O(n²), uses ASCII `\w` boundaries, has no inflection tolerance, and is unrelated to
  XLIFF TM-match provenance.
- **FormattingChecker (FORMATTING, target only):** `excessive_line_breaks`,
  `tab_character_found`, `non_breaking_space` (info); `double_space`, `leading_space`,
  `trailing_space`, `consecutive_dashes` (warning). `special_dash` is commented out.
  `TextAnalyzer.findNonBreakingSpaces(text, targetLanguage)` counts only U+00A0 and exempts:
  - French: NBSP before `: ; ! ? »` or after `«`;
  - any language: digit + NBSP + `[0-9\p{L}%°º˚′″]`;
  - `°`/`º` + NBSP + digit.
- **OtherChecker (OTHER):** `url_count_mismatch`, `url_value_mismatch` (warning). The URL
  regex captures trailing sentence punctuation.
- **TerminologyChecker (TERMINOLOGY):** `terminology_mismatch` (warning). The constructor
  dedupes on lowercased `source|||target`. Each term is reported at most once per segment.
  It flags when the source term matches and no accepted target form is present.
  - `expectedValue` = the target term, `actualValue` = the whole target.
  - Context: `{sourceTerm, targetTerm, sourceTermFound, targetTermFound, issueType:'missing'}`.
  - `matchTerm`: NFC; tokens joined with `\s+` (so NBSP, U+202F, newlines and double spaces
    match); apostrophe class `['’‘ʼ´]`; Unicode boundaries `(^|[^\p{L}\p{N}])`; flags `iu`;
    strict word order.
  - Inflection suffix `[\p{L}\p{M}]{0,k}`, where `allowedInflectionLength` =
    **`Math.min(3, floor(len/3))`** for tokens of 4 or more characters, else 0. That gives
    len 4–5 → 1, 6–8 → 2, ≥9 → 3.
  - **Sub-term mappings** (`expectedTargetForms`): if another entry's source appears inside
    this entry's target, the mapped variants are also accepted (the VMRD French IFA→IFI case).
  - There is no forbidden-term or do-not-translate support.
- **Dead code:**
  - `spelling-checker.ts` (import commented out in `qa-checks.service.ts`) and
    `custom-rules-checker.ts`; neither has metadata.
  - `HunspellService` and `miloq-backend/dictionaries/` (11 languages: da de en es et fr it nb
    sv tr uk) are used only by `GET /qa-checks/health/spell-check`. The service resolves
    `path.join(process.cwd(), 'dictionaries')` and downloads missing dictionaries at runtime
    from GitHub (wooorm/dictionaries). `nodehun` is a native dependency.
  - `TextAnalyzer.extractPhoneNumbers`, `findProhibitedTerms`, `findRepeatedWords`,
    `extractCustomPattern`.
  - `QAChecksService.deleteChecksForQAAnalysis`.
  - Prisma `RuleBasedCheck` and `AppSettings.enable_grammar_check`.
  - `CheckCategory.SPELLING` exists in the enum but no checker uses it.

## Term lists (`miloq-backend/src/files/file-validation.service.ts`)

Owned jointly with `miloq-projects-files`; the parsing semantics are documented here.
- `validateXLSXContent(buffer)`: `XLSX.read(..., {codepage: 65001})`, then reads the first
  sheet with `sheet_to_json({header:1, defval:'', raw:false})`. It requires at least 2 rows
  and returns `{isValid, errors, csvContent, jsonData}`. SheetJS also reads CSV buffers.
- Header keywords (both parsers): source = `source|original|from|english`, target =
  `target|translation|to|hindi|translated`. Matching uses substring `includes`, so any header
  containing "to" counts as target, and the last match wins.
- `parseTermListToJSON(csv)` (used by QA checks and cross-file) has an **independent
  fallback**. If neither side is named, it uses columns 0 and 1. If only one side is named,
  the other is the neighbouring non-empty column (`firstNonEmptyOther`). A single column
  returns `[]`. Rows are split naively with `split(',')`, so a term containing a comma is
  misparsed.
- `parseTermListFromJSON(jsonData)` (preferred by File-Based checks) has **only** the
  "neither named" fallback. With `English | French` the target index stays -1, every row is
  skipped, and the list yields 0 terms. See Known gotchas.

## Endpoints

QA Checks: `qa-checks/qa-checks.controller.ts`, `@Controller('qa-checks')`, `JwtAuthGuard`.

| Method | Path | Notes |
|---|---|---|
| GET | `/metadata` | No ownership check. Also used by `FileBasedCheckModal`, so do not break it. |
| GET | `/health/spell-check` | The controller hardcodes `http://127.0.0.1:8010`; `HunspellService` reads `LANGUAGETOOL_URL`. |
| GET | `/qa-analysis/:qaAnalysisId` | `?category&severity&status`. Returns decrypted rows. |
| GET | `/qa-analysis/:qaAnalysisId/stats` | `byCategory/bySeverity/byStatus` plus `checksPerformed`. |
| GET | `/segment/:segmentId` | |
| PATCH | `/:checkId/status` | `UpdateCheckStatusDto` (enum). |
| POST | `/qa-analysis/:qaAnalysisId/rerun` | `RerunChecksDto {categories?, checkTypes?}`. Synchronous. |
| PATCH | `/bulk/confirm` | Declared before `/:checkId`. |
| GET | `/:checkId` | |
| PATCH | `/:checkId/confirm` | |
| GET / POST | `/:checkId/comments` | |
| DELETE | `/comments/:commentId` | Author only. |

The FE caller is `qaChecksApi` in `lib/api.ts`.

File-Based: `file-based-checks/file-based-checks.controller.ts`, `@Controller('file-based-checks')`, `JwtAuthGuard`.

| Method | Path | Notes |
|---|---|---|
| POST | `/projects/:projectId/runs` | `CreateFileBasedCheckRunDto {runName, selectedFileIds[], termListFileId?, selectedCategories?, selectedCheckTypes[] @ArrayMinSize(1)}` |
| GET | `/projects/:projectId/runs` | camelCase runs plus `unconfirmedCount` (one count query per run). |
| GET | `/runs/:checkRunId` | |
| GET | `/runs/:checkRunId/checks` | `?category&checkType&severity&status&fileId&search&isConfirmed&grouped&page&limit`. Page size defaults to `DEFAULT_CHECKS_PAGE_SIZE=100` and is clamped to `MAX_CHECKS_PAGE_SIZE=5000`. |
| GET | `/runs/:checkRunId/stats` | byCategory / bySeverity / byStatus / byFile. |
| GET | `/checks/:checkId` | |
| PATCH | `/checks/bulk/confirm` | Ownership checked per id (N queries). |
| PATCH | `/checks/:checkId/confirm` | |
| PATCH | `/checks/:checkId/status` | `@IsString()` only, no enum validation. |
| GET / POST | `/checks/:checkId/comments` | |
| DELETE | `/comments/:commentId` | Author only, 403. |
| DELETE | `/runs/:checkRunId` | Creator only, 403. |

There is no re-run endpoint: a run's check set is fixed at creation. The FE caller is
`fileBasedChecksApi`.

## Frontend (`miloq-frontend/src`)

- **`components/unifiedChecksTab.tsx`** (lowercase `u` in git): imported as
  `@/components/unifiedChecksTab`. This works on macOS; check the casing if you rename it.
- **`components/checks/FileBasedChecksTab.tsx`:**
  - Runs list with React Query key `["file-based-check-runs", projectId]`, refetched every
    3 s while any run is `processing|pending`.
  - Checks query key `["file-based-checks", runId, category, checkType, fileId, search,
    confirmation, groupSimilar, page]`; stats key `["file-based-check-stats", runId]`.
  - `PAGE_SIZE = 100`. Filters: category, checkType (restricted by category), file, search
    (server-side), confirmation.
  - "Group similar issues" `Switch` (`groupSimilar`, default on). Optimistic row confirm, bulk confirm.
  - Label maps `categoryLabels`, `checkTypeLabels`, `categoryCheckTypes` ("must match backend
    check-metadata.ts exactly").
- **Export** (`handleExportToExcel`, client-side SheetJS):
  - Refetches `{category, checkType, fileId, isConfirmed:false, grouped:true, limit:
    EXPORT_ROW_LIMIT=5000}`. It ignores the search box; anything beyond 5000 rows is silently
    truncated.
  - Sheet "Rule Based QA". Columns: `Segment Number, Source, Translation, File Name,
    Comments`. One merged heading per group: `"<Category> — <group label> · N segment(s)"`.
  - Filename `Rule-QA-<project>-<run>-<yyyy-mm-dd>.xlsx`.
- **`components/checks/groupChecks.ts`:** `groupChecks(checks, checkTypeLabels)` → `CheckGroup[]`.
  - The key is `[checkType, expectedValue ?? "", description ?? ""]` joined by a **literal
    NUL byte**, so git shows the file as binary; read it with `cat -v`.
  - `groupLabel`: `"<Type label> (<sourceTerm> / <targetTerm>)"` for terminology,
    `"<Type label> (<learnedSourceText> / <learnedTargetText>)"` for TM, otherwise
    `"<Type label> — <description>"`.
  - Groups never span pages.
- **`components/checks/FileBasedCheckModal.tsx`:** create-run modal. It has its own
  `categoryLabels`, lists files of type `xliff|csv` and term lists of type `termList`.
- **`components/checks/FileBasedCheckDetailPanel.tsx`:** side panel, comment CRUD. It reads
  `comment.createdAt` (camelCase, via `transformComment`).
- **QA (hidden) path only:** `components/QAChecksTab.tsx`, `checks/CheckDetailPanel.tsx`,
  `checks/CheckCategorySelectionModal.tsx`.
- **Unused API functions:** `qaChecksApi.getChecksBySegmentId/updateCheckStatus/getCheckById`,
  `fileBasedChecksApi.getCheckRunById/getCheckById/updateCheckStatus`.

## Data model (`miloq-backend/prisma/schema.prisma`)

- **`QACheck` (`qa_checks`):** `qaAnalysisId, segmentId, segmentOrder, checkCategory
  CheckCategory, checkType String, severity Severity, description, sourceText, targetText,
  expectedValue?, actualValue?, position?, context Json?, status QACheckStatus, isConfirmed,
  reviewedBy? (no FK), reviewedAt?, @updatedAt`. Cascades on `QAAnalysis` delete.
- **`CheckComment` (`check_comments`):** `checkId, userId, content`.
- **`QAAnalysis`:** `checksPerformed Boolean @default(false)`, `termListFileId`.
  `AppSettings.autoRunRulesChecks @default(true)`.
- **Enums:** `Severity {error, warning, info}`, `QACheckStatus {pending, reviewed, ignored,
  false_positive}`, `CheckCategory {TAGS, DATES_NUMBERS, PUNCTUATION, SPELLING, CONSISTENCY,
  FORMATTING, TERMINOLOGY, TRANSLATION_MEMORY, OTHER}`.
- **Snake_case tables:** the id is generated in code with `uuidv4()`, and there is no
  `@updatedAt`, so `updated_at` never changes.
  - `file_based_check_runs`: `selected_file_ids[], term_list_file_id? (FK File),
    selected_categories[], selected_check_types[], status file_based_check_run_status
    {pending, processing, completed, failed}, total_checks_found`.
  - `file_based_qa_checks`: `check_category`, `severity`, `status` are plain strings,
    `reviewed_by` is an FK to User. There are no TM columns.
  - `file_based_check_comments`.
  - `transformCheckRun`/`transformCheck`/`transformComment` map rows to camelCase.

## File map

- **Backend** (`miloq-backend/src/qa-checks/`):
  - `qa-checks.module.ts` (exports `QAChecksService` to qa-analysis), `qa-checks.controller.ts`,
    `qa-checks.service.ts`;
  - `checkers/*-checker.ts` plus `terminology-checker.spec.ts`, `formatting-checker.spec.ts`,
    `consistency-checker.spec.ts`;
  - `utils/text-analyzer.ts`, `metadata/check-metadata.ts` (`CHECK_METADATA`,
    `getCheckMetadata`, `getCheckTypesForCategory`, `getCheckTypesByTag`, `getAllCategories`,
    `getAllTags`), `services/hunspell.service.ts`, `types/check-result.interface.ts`,
    `dto/qa-check-response.dto.ts`.
- **Backend** (`miloq-backend/src/file-based-checks/`): `file-based-checks.{module,controller,service}.ts`,
  `dto/file-based-check.dto.ts`, `comment-shape.spec.ts`.
- **Shared backend:** `src/files/file-validation.service.ts` (+ `.spec.ts`);
  `src/common/crypto/*`; `src/common/access/project-access.util.ts`; the auto-run hook and the
  consolidated reports in `src/qa-analysis/qa-analysis.service.ts`.
- **Fixtures:** `test-files/grouping/` (G1–G4 XLIFF, `termlists/T1..T7.xlsx`, `README.md`
  with expected counts).

## Boundaries

- `miloq-cross-file-consistency` owns `src/cross-file-consistency/**` and the Consistency tab.
  It has its own algorithms and its own case-sensitive `terms_list_violation`, and it shares
  no checker code.
- `miloq-qa-analysis` owns the AI analysis, the auto-run call site, Job progress and the
  consolidated/selective reports. Their category label maps (in `qa-analysis.service.ts`)
  must be updated together with this agent's label maps.
- `miloq-projects-files` owns uploads, `File.type`, the XLIFF/CSV parsers and storage download.
- `privacy-encryption` owns `common/crypto/**` and `common/access/**`.
- `miloq-ai-providers-prompts` owns `AppSettings` (including `autoRunRulesChecks`).
- `miloq-auth-users` owns `JwtAuthGuard`.

## Differs from standalone miloq (`/Users/mac/frontendex/miloq`)

- **Ownership and encryption everywhere.** Combined adds `assertProjectOwnership`,
  `encrypt*/decrypt*` and a `userId` argument on every service method. Standalone allows any
  authenticated user. FB delete endpoints throw 403 here; standalone throws a plain `Error` (500).
- **Inflection budget.** `TerminologyChecker.allowedInflectionLength` is `min(3,
  floor(len/3))` here and `min(3, floor(len/2))` in standalone, so combined does not accept
  e.g. "Blanc" → "blanche".
- **NBSP exemption.** Standalone exempts an NBSP before a single-character word ("rayos X",
  "Figura 3") in `findNonBreakingSpaces`; combined lacks the exemption and its spec cases.
- **`ConsistencyChecker`.** Combined compares target variants case-insensitively and sorts
  target-inconsistency segments (`5eae1a9`). Standalone still compares a lowercased key
  against the original casing. Only combined has `consistency-checker.spec.ts`.
- **File-Based checks.**
  - Combined accepts CSV sources (standalone accepts only `type: 'xliff'`).
  - Combined calls `parseXLIFFContent` with no `preserveWhitespace` argument.
  - Combined prefers `parseTermListFromJSON`; standalone uses `parseTermListToJSON` only.
  - Combined has no TM provenance (`tm_match_quality`/`tm_state_qualifier`), no `tmFilter`,
    no `hasComments` filter (removed in `5eae1a9` with `CommentIndicator`), and no
    `lib/translationMemory.ts`.
  - FB comments are camelCase and encrypted with the run owner's key.
  - Page-size constants are renamed to `DEFAULT_CHECKS_PAGE_SIZE`/`MAX_CHECKS_PAGE_SIZE`.
- **Repository.** One git repo here (standalone has two). Combined removed the verbose
  terminology debug logging.

## Known gotchas

- **QA checks run on ciphertext.** `startQAAnalysis` writes `segmentResult.createMany(...
  encryptSegment(s, userId))`. `runQAChecks` then reads `segmentResult.findMany` and passes
  `sourceText/targetText` to the checkers **without `decryptSegment`**, so every checker sees
  base64 ciphertext. The resulting garbage is re-encrypted into `qa_checks`. Confirmed by
  code path; not yet confirmed on a DB row.
- **Reports read `qa_checks` raw.** The consolidated and selective reports in
  `qa-analysis.service.ts` (`qACheck.findMany`, ~L2150 and ~L2675, comments included) do not
  call `decryptQACheck`. FB and consistency rows are decrypted there.
- **Rule-Based tab drops term lists with a language-named target.** `parseTermListFromJSON`
  lacks the column fallback. The fixtures `T1-english-french`, `T2-english-source-german` and
  `T6-target-named-only` give 0 terms in that tab, while `test-files/grouping/README.md`
  expects 5 / 3 / 2. The spec tests only `parseTermListToJSON`, so it stays green.
- **Grouped ordering is defeated by encryption.** `grouped=true` orders by `check_type,
  expected_value, description, files.fileName, segment_order`, but the middle two columns hold
  non-deterministic ciphertext. A group larger than a page is scattered across pages. The
  export (one request, ≤5000 rows) is unaffected.
- **Server-side search is broken.** FB `search` uses `contains` on encrypted columns, and the
  Rule-Based search box uses it.
- **A failed run stays `processing` forever.** The `.catch` in `createCheckRun` calls
  `prisma.file_based_check_runs.update({status:'failed'})` without `await`. Prisma queries are
  lazy, so it never executes, and the FE keeps polling every 3 s.
- **Update endpoints return ciphertext.** QA `updateCheckStatus`/`updateCheckConfirmation`
  return raw rows; FB `updateCheckConfirmation`/`updateCheckStatus` return
  `transformCheck(updated)` undecrypted. Current FE callers ignore the body.
- **FB term list is not scoped.** `runChecksAsync` loads `termListFileId` with
  `file.findUnique({id})`, with no `projectId`/`type` check. Cross-file validates both.
- **QA comment delete by a non-author throws a plain `Error`**, giving HTTP 500. FB uses
  `ForbiddenException`.
- **`getChecks` and `getChecksBySegmentId` order `severity: 'desc'`.** With the Postgres enum
  order `error < warning < info`, that returns info first, despite the "Errors first" comment.
- **`renderCheckRow` arity.** `renderCheckRow(check)` takes one argument, but three call sites
  pass two. `tsc` reports TS2554 at `FileBasedChecksTab.tsx` ~L1003/1011/1016. The comment
  there and `test-files/grouping/README.md` ("member rows have an empty Description cell") are
  stale since `0e7c731`.
- **`inconsistency_in_source` affected segments are not sorted**; only the target branch was fixed.
- **Stale comment.** The `matchTerm` comment and `terminology-checker.spec.ts` mention
  `preserveWhitespace`, an option that does not exist in combined.
- **Label maps are duplicated** in `FileBasedChecksTab`, `FileBasedCheckModal`, `QAChecksTab`,
  `CheckCategorySelectionModal` and four maps in `qa-analysis.service.ts`.

## How to add a new check type end to end

1. **Implement the check.** Put it in the right checker in `qa-checks/checkers/`, or in a new
   `BaseChecker` subclass. Emit it with `this.createCheckResult(segment, '<snake_case_type>',
   description, severity, {expectedValue, actualValue, position, context})`. Put reusable
   regexes in `utils/text-analyzer.ts`. Gate language rules with
   `segment.targetLanguage?.toLowerCase().startsWith('<lang>')`. Keep `description` and
   `expectedValue` stable per logical error, because they are the FE group identity.
2. **New class only:** register it in **both** `QAChecksService.runQAChecks` and
   `FileBasedChecksService.buildCheckers`.
3. **Add a `CHECK_METADATA` entry** (`checkType, category, displayName, description, tags,
   severity, defaultEnabled`). Without it the type is not selectable or saved.
4. **New category only:**
   - add it to the Prisma `CheckCategory` enum (hand-written idempotent SQL plus
     `prisma generate`; see `env-config-deploy`);
   - add it to the `getCheckStats` `byCategory` initializer;
   - add it to the FE `CheckCategory` type in `lib/api.ts`.
5. **FE labels:**
   - `checkTypeLabels`, `categoryCheckTypes`, `categoryLabels` in `FileBasedChecksTab.tsx`;
   - `categoryLabels` in `FileBasedCheckModal.tsx`;
   - the maps in `QAChecksTab.tsx` and `CheckCategorySelectionModal.tsx`;
   - the category maps in `qa-analysis.service.ts`;
   - `groupLabel` in `groupChecks.ts`, if the type has a natural pair in `context`.
6. **Encryption.** The five text columns are encrypted automatically. Never sort, search or
   filter on them server-side. Put display data in `context` only if storing it unencrypted
   is acceptable.
7. **Tests.** Add `checkers/<name>.spec.ts` (see the `nbspFindings` helper in
   `formatting-checker.spec.ts`), plus a fixture under `test-files/` with a README of expected
   results and negative controls (pattern: `test-files/grouping/README.md`).

## Open questions

- What is the intended fix for QA checks running on ciphertext: `decryptSegment` in
  `runQAChecks`? It needs confirming on a real `qa_checks` row first.
- Should `parseTermListFromJSON` get the same fallback, or should FB switch parsers? The CSV
  parser has the comma bug.
- With encryption at rest, should grouping move fully client-side, or should a deterministic
  group-key column be added?
- Is `QAChecksTab` retired? If so, should auto-run still populate `qa_checks`?
- Should the standalone fixes (`len/2` inflection, single-character NBSP exemption) be
  ported, or were they intentionally left out?
- Remove or keep `SpellingChecker`, `CustomRulesChecker`, `HunspellService` with ~40 MB of
  dictionaries and native `nodehun`, `RuleBasedCheck` and `enable_grammar_check`?
- Should FB CONSISTENCY and TRANSLATION_MEMORY run across all the selected files?

## How to verify

- **Backend tests:** `cd miloq-backend && npx jest src/qa-checks src/file-based-checks
  src/cross-file-consistency src/files`. This currently gives 6 suites and 93 tests, all
  passing. Jest config lives in `package.json` (`rootDir: src`). When fixing a false
  positive or negative, add a failing case first.
- **Backend type check:** `cd miloq-backend && npx tsc --noEmit -p tsconfig.json`. The
  baseline has 1 error, in `test/app.e2e-spec.ts`. Run `npx prisma generate` after schema
  changes. Do not run `npm run lint`: it runs `eslint --fix` over all files. Use
  `npx eslint <files>` instead.
- **Frontend type check:** `cd miloq-frontend && npx tsc --noEmit -p tsconfig.app.json`. The
  baseline has 48 errors, including the three TS2554 errors above. Add no new ones.
- **Manual:** upload the `test-files/grouping/` XLIFFs and term lists into a project you
  created (ownership is enforced), create a Rule-Based run, and compare the result with
  `grouping/README.md`. The standalone fixtures `/Users/mac/frontendex/miloq/falsepositivesfiles/`
  and `test-grouping-files/` are read-only references.

## Commit convention

Never commit, push, switch branches or create branches unless the user explicitly asks — leave changes in the working tree for review. Never run `prisma db push`, `prisma migrate dev/reset` against a shared database; schema changes ship as hand-written idempotent SQL (see `env-config-deploy`). Never write secret values into code, docs or agent files.
