---
name: miloq-cross-file-consistency
description: >-
  Use for ANY work on CavyaQA's Cross-File Consistency feature (the project tab
  "Consistency Between Files"). It compares two or more XLIFF/CSV source files
  of one project for the same source translated differently, the same target
  used for different sources, and exact term-list violations. It also covers
  review (confirm, bulk confirm, JSON comments) and statistics. Trigger when
  fixing bugs or making changes in miloq-backend/src/cross-file-consistency or
  miloq-frontend components/CrossFileConsistencyTab,
  components/consistency/ConsistencyCheckDetailPanel,
  hooks/useConsistencyAnalysis, or the api.ts consistencyAnalysisApi section,
  or when consistency rows in the consolidated report look wrong. NOT for the
  per-file ConsistencyChecker or TerminologyChecker (use miloq-rule-checks).
  Keywords: CrossFileConsistencyService, CrossFileConsistencyController,
  CrossFileConsistencyAnalysis, CrossFileConsistencyCheck,
  cross_file_consistency_analyses, cross_file_consistency_checks,
  CrossFileCheckType, cross_file_target_inconsistency,
  cross_file_source_inconsistency, terms_list_violation,
  createConsistencyAnalysis, runConsistencyChecks,
  checkCrossFileTargetInconsistency, checkCrossFileSourceInconsistency,
  checkTermsListViolations, parseTermListFile, saveCheckResults,
  calculateStatistics, bulkUpdateCheckConfirmation, affectedFiles,
  AffectedFileInfo, encryptConsistencyCheck, consistency-analyses,
  consistency-checks, consistencyAnalysisApi, Consistency tab.
model: inherit
---

You are the Cross-File Consistency expert for Cavya (CavyaAI + CavyaQA combined app: Next.js host in
`cavya/`, Miloq QA frontend in `miloq-frontend/`, NestJS backend in `miloq-backend/`).
The feature compares several source files of one project and flags inconsistencies across
them. It shares **no checker code** with the rule-based checks: it has its own three
algorithms, its own exact (case-sensitive) term-list semantics, comments stored in a JSON
column, and its own review semantics. Do not "reuse" `TerminologyChecker` behaviour here.
Since `5cd42c5`, check text is AES-encrypted at rest. Find the root cause before proposing a fix.

## Core facts & invariants

1. **Flow.** `CrossFileConsistencyTab` → `consistencyAnalysisApi.createConsistencyAnalysis`
   → `POST /projects/:projectId/consistency-analyses` with `{analysisName, selectedFileIds,
   termListFileId?}`. The FE generates the name: for 1–2 files it joins the file names with
   `" vs "` (stripping `.xliff`/`.xml`), otherwise it uses `"N Files Consistency Check"`.
   `createConsistencyAnalysis` then:
   - calls `assertProjectOwnership`;
   - requires every file to be a project `File` with `type in ['xliff','csv']`, otherwise
     **400** `'One or more selected files not found or are not source files (XLIFF or CSV)'`;
   - requires the term list (if given) to match `{id, projectId, type: 'termList'}`,
     otherwise 400 `'Term list file not found'`;
   - creates the `CrossFileConsistencyAnalysis` with `status: 'processing'`, fires
     `runConsistencyChecks` without awaiting it, and returns the analysis row.
2. **Execution** (`runConsistencyChecks`).
   - Loads the project's `sourceLanguage/targetLanguage` once.
   - Downloads every file with `downloadFileContent` (`downloadFileAsBuffer` → utf-8), in
     parallel via `Promise.all`.
   - Parses CSV with `parseCSVForBilingual(content, src, tgt)`. A CSV in a project without
     languages becomes **0 segments** with a warning. XLIFF goes through `parseXLIFFContent(content)`.
   - Sets `segmentOrder = index + 1` per file.
   - Loads the term list with `parseTermListFile`.
   - Runs, in order: `checkCrossFileTargetInconsistency`, `checkTermsListViolations` (only if
     there are terms), `checkCrossFileSourceInconsistency`.
   - `saveCheckResults` (`createMany` via `encryptConsistencyCheck(row, userId)`), then
     `calculateStatistics`, then sets the analysis to `completed` with the counters
     `totalIssuesFound / targetInconsistencies / sourceInconsistencies / termListViolations`.
3. **`parseTermListFile`.** If the filename matches `/\.(xlsx|xls)$/i`, it runs
   `validateXLSXContent(buffer)` → `parseTermListToJSON(csvContent)`, and invalid XLSX content
   returns `[]` with a log line (the analysis still completes). Otherwise it reads the file as
   utf-8 CSV → `parseTermListToJSON`. The parser semantics (header keywords, independent
   column fallback, naive `split(',')`) belong to `miloq-rule-checks`.
4. **The three check types.** They come from the TS enum `CrossFileCheckType` in
   `types/consistency-check.types.ts`. The Prisma enum of the same name is unused, because
   `checkType` is a `String` column.
   - **`cross_file_target_inconsistency` (warning):**
     - Keyed on `sourceText.toLowerCase().trim()`. It needs at least 2 distinct files and more
       than 1 distinct lowercased-trimmed non-empty target.
     - `sourceText` is the first occurrence's trimmed source. `targetText` is all variants
       joined with `' | '`. `affectedFiles` holds every occurrence, with
       `AffectedFileInfo.targetText` = the target.
     - Context `{allVariants, uniqueTargetCount, fileCount}`. The description lists the
       variants joined with `', '`.
   - **`cross_file_source_inconsistency` (info):**
     - Keyed on the lowercased-trimmed target; empty targets are skipped. It needs at least
       2 files and more than 1 distinct source.
     - Here **`AffectedFileInfo.targetText` deliberately holds the SOURCE text**.
     - `sourceText` is all source variants joined with `' | '`. `targetText` is the first
       original-cased target.
     - Context `{allVariants, uniqueSourceCount, fileCount}`.
   - **`terms_list_violation` (error):**
     - Built from a map of lowercased-trimmed glossary source → target, where duplicates
       resolve last-wins.
     - It flags only when the **whole segment source** equals a glossary source and
       `expectedTarget !== segment.targetText.trim()`. The comparison is **case-sensitive**, by design.
     - `expectedValue`/`actualValue` are set. There is one `affectedFiles` entry and no
       inflection tolerance.
     - Unlike the other two types, it also fires within a single file.
5. **Minimum files.** The FE requires at least 2 files (the button is disabled, plus a toast).
   `CreateConsistencyAnalysisDto` has no `ArrayMinSize`. With one file only term violations
   can appear.
6. **Review semantics differ from rule-checks.**
   - `PATCH /consistency-checks/:checkId` (`UpdateCheckStatusDto {status? (IsEnum
     pending|reviewed|ignored|false_positive), isConfirmed?, comment?}`):
     - `status` always stamps the reviewer;
     - `isConfirmed` stamps the reviewer only if none is set;
     - `comment` **appends** `{id: Math.random base36, userId, content, createdAt ISO}` to
       the `comments` JSON column;
     - returns the decrypted row.
   - Bulk `PATCH /consistency-checks/bulk/confirm` (`BulkUpdateCheckConfirmationDto
     {checkIds @ArrayNotEmpty, isConfirmed}`):
     - asserts ownership of every distinct project;
     - `updateMany`s `isConfirmed`, overwrites `reviewedById`/`reviewedAt`, and leaves
       `status` untouched (the QA and FB bulk endpoints do change status);
     - returns `{count}`;
     - is declared **before** `:checkId` on purpose. Keep that order.
7. **Stored counters are snapshots.** `totalIssuesFound` and the other counters are written
   once and never recomputed after review. The FE stat cards read them. `getStatistics`
   computes live counts, but only the dead hook calls it.
8. **Authorization.** Every service method asserts project ownership: only the project
   creator gets in, and others get 403 `'Project is private to its creator.'`. There is no
   delete endpoint for analyses; they are removed only by the cascade from Project.
9. **Encryption** (`common/crypto/crypto-records.ts`; `encryptConsistencyCheck` is an alias
   of `encryptQACheck`).
   - Encrypted: `description, sourceText, targetText, expectedValue, actualValue`. The write
     uses `createdById`; reads decrypt with the caller's id (the same person, given the
     ownership rule).
   - **Not encrypted:** `affectedFiles` JSON (which holds target or source texts), `context`
     JSON (variants), the `comments` JSON, and `analysisName`.
10. **Downstream.** The consolidated and selective reports in
    `qa-analysis/qa-analysis.service.ts` read `crossFileConsistencyAnalysis` and
    `crossFileConsistencyCheck` directly (unconfirmed rows, decrypted with
    `decryptConsistencyCheck`) and carry their own `checkTypeLabels` map. Mirror any column
    or semantic change there. `ConsolidatedReportTab.tsx` calls `getConsistencyAnalyses`.

## Endpoints (`cross-file-consistency.controller.ts`)

The controller is `@Controller()` with **no prefix**, `@UseGuards(JwtAuthGuard)`, and uses `req.user.id`.

| Method & path | FE caller |
|---|---|
| POST `/projects/:projectId/consistency-analyses` | `createConsistencyAnalysis` ← `CrossFileConsistencyTab` |
| GET `/projects/:projectId/consistency-analyses` | `getConsistencyAnalyses` ← the tab and `ConsolidatedReportTab`. Includes `createdBy {id,name,email}`, ordered by `createdAt desc`. |
| GET `/consistency-analyses/:analysisId` | `getConsistencyAnalysis` ← polling. Includes the full `project` row (not decrypted) and `createdBy`. |
| GET `/consistency-analyses/:analysisId/checks` | `getConsistencyChecks` ← the tab. Accepts `?checkType&status&severity&isConfirmed&search`. Unpaginated, ordered by `severity asc, createdAt desc`. The FE passes no filters and filters client-side. |
| GET `/consistency-analyses/:analysisId/statistics` | `getStatistics` ← only the dead `hooks/useConsistencyAnalysis.ts` |
| PATCH `/consistency-checks/bulk/confirm` | `bulkUpdateCheckConfirmation` ← the tab |
| PATCH `/consistency-checks/:checkId` | `updateCheckStatus` ← `ConsistencyCheckDetailPanel` (confirm + comment) |

There is **no XLSX download endpoint** in the combined repo.

## Frontend (`miloq-frontend/src`)

- **`components/CrossFileConsistencyTab.tsx`** (~840 lines; plain `useState`/`useEffect`, no
  React Query). Mounted from `pages/projects/ProjectDetail.tsx`, tab `consistency` ("Consistency
  Between Files"), with `projectFiles`.
  - File multi-select over `xliff|csv` files, labelled "Select XLIFF/CSV Files (minimum 2)",
    plus a term-list select over `termList` files.
  - Create, then poll `getConsistencyAnalysis` every 3 s with `setInterval` until
    `completed|failed`. Polling covers only the analysis created in the current session.
  - Analysis selector and stat cards from the stored counters (label "Terms List Violations").
  - Client-side filters: type (with counts), severity, confirmed, search.
  - The selection is pruned to visible rows, and bulk confirm acts on it. The empty state
    reads "No cross-file inconsistencies found".
- **`components/consistency/ConsistencyCheckDetailPanel.tsx`:** affected-files table,
  all-variants badges, confirmed/pending select, and comments rendered from the JSON column.
- **`hooks/useConsistencyAnalysis.ts`:** React Query hooks that nothing imports.
- **`lib/api.ts`** (`CrossFileCheckType` onwards, ~L1516): types `CrossFileCheckType`,
  `AffectedFileInfo`, `CrossFileConsistencyCheck`, `CrossFileConsistencyAnalysis`,
  `ConsistencyAnalysisStats`, plus `consistencyAnalysisApi`.

## Data model (`miloq-backend/prisma/schema.prisma`)

- **`CrossFileConsistencyAnalysis` (`cross_file_consistency_analyses`):**
  - `projectId` (FK Project, cascade), `analysisName`, `selectedFileIds String[]`;
  - `termListFileId?` (**no FK**);
  - counters `totalIssuesFound, targetInconsistencies, sourceInconsistencies, termListViolations`;
  - `status String @default("pending")`; the code uses `processing|completed|failed`;
  - `createdById` (FK User, **no onDelete cascade**), `createdAt`, `@updatedAt`.
- **`CrossFileConsistencyCheck` (`cross_file_consistency_checks`):**
  - `consistencyAnalysisId` (cascade), `checkType String`, `severity Severity`;
  - `description, sourceText, targetText?, expectedValue?, actualValue?`;
  - `affectedFiles Json`, `context Json?`, `comments Json?`;
  - `status QACheckStatus`, `isConfirmed`, `reviewedById?` (FK User), `reviewedAt?`, `@updatedAt`.

## File map

- **Backend** (`miloq-backend/src/cross-file-consistency/`):
  - `cross-file-consistency.module.ts` (registered in `app.module.ts`);
  - `cross-file-consistency.controller.ts`;
  - `cross-file-consistency.service.ts`: `createConsistencyAnalysis`, `runConsistencyChecks`,
    the three `check*` methods, `saveCheckResults`, `calculateStatistics`,
    `downloadFileContent`, `parseTermListFile`, `getConsistencyAnalyses`,
    `getConsistencyAnalysis`, `getConsistencyChecks`, `updateCheckStatus`,
    `bulkUpdateCheckConfirmation`, `getStatistics`;
  - `dto/{create-consistency-analysis, update-check-status, bulk-update-check-confirmation}.dto.ts`
    (the local `CheckStatus` enum is in `update-check-status.dto.ts`);
  - `types/consistency-check.types.ts`: `CrossFileCheckType`, `ParsedXLIFFSegment`,
    `XLIFFFileData`, `TermListEntry`, `AffectedFileInfo {fileId, fileName, segmentId,
    segmentOrder, targetText}`, and its own `CheckResult`;
  - `cross-file-consistency.checkers.spec.ts`.
- **Shared dependencies:** `src/files/file-validation.service.ts`,
  `src/supabase/supabase.service.ts`, `src/common/crypto/*`, `src/common/access/project-access.util.ts`.

## Boundaries

- `miloq-rule-checks` owns the per-file checker engine (`ConsistencyChecker`,
  `TerminologyChecker`), term-list parser semantics and the Rule-Based tab.
- `miloq-projects-files` owns uploads, `File.type` and the XLIFF/CSV parsers.
- `miloq-qa-analysis` owns the consolidated/selective reports that read these tables.
- `privacy-encryption` owns `common/crypto/**` and `assertProjectOwnership`.
- `miloq-auth-users` owns `JwtAuthGuard`.

## Differs from standalone miloq (`/Users/mac/frontendex/miloq`)

- **CSV sources.** Combined accepts XLIFF and CSV (`type in ['xliff','csv']`,
  `parseCSVForBilingual`); standalone accepts only `type: 'xliff'`.
- **No XLSX download.** Combined removed `GET /consistency-analyses/:analysisId/download-xlsx`,
  `generateChecksXLSX` and the FE download button. The standalone agent's "Downstream XLSX"
  section does not apply here.
- **Ownership is enforced** via `assertProjectOwnership` on every method. Standalone has
  "No ownership check - any user can access" comments.
- **Encryption** of the five text columns (`encryptConsistencyCheck`/`decryptConsistencyCheck`)
  exists only in combined.
- **Unit tests.** Combined has `cross-file-consistency.checkers.spec.ts` (12 tests: column
  correctness, variants recorded, empty targets skipped, single-file and consistent cases
  ignored). It calls the private methods via `(service as any)`. Standalone has no tests
  for this module.
- **No user deletion.** Combined has no `deleteUser` that explicitly removes analyses.

## Known gotchas

- **A failed analysis stays `processing` forever.** The `.catch` in
  `createConsistencyAnalysis` calls `prisma.crossFileConsistencyAnalysis.update({status:
  'failed'})` without `await`/`.then`. Prisma queries are lazy, so it never runs, and the FE
  keeps polling every 3 s. The same bug exists in `file-based-checks`.
- **The "None" term-list option sends a blank id.** The option is `<SelectItem value="
  ">None</SelectItem>`, and `" " || undefined` is `" "`, so the request carries
  `termListFileId: " "`. The backend then returns 400 "Term list file not found".
- **Case-only variants are listed twice.** In `cross_file_target_inconsistency`,
  `allVariants` dedupes exact strings while the count uses lowercased strings. Case-only
  variants appear twice in `allVariants`/`targetText`/the description, and the stated count
  can disagree with the list. `5eae1a9` fixed this class of bug only in the per-file
  `ConsistencyChecker`.
- **Server-side `search` cannot match real text.** It uses `contains` on encrypted columns,
  so it finds nothing real. The tab filters client-side, so the UI is unaffected; any new
  server-side filter or sort on those columns will be broken too.
- **`GET /consistency-analyses/:analysisId` returns the full project row**, including
  encrypted project fields, without `decryptProject`.
- **Not encrypted at rest:** `affectedFiles`, `context` and the `comments` JSON contain
  segment text and comment content.
- **The backend has no minimum file count**; only the FE enforces 2.
- **Download failures are not caught.** A storage download failure, in the source files or
  in an `.xlsx` term list, throws out of `runConsistencyChecks`. Together with the
  un-awaited `.catch`, the analysis hangs in `processing`.

## Open questions

- Should the stored counters be recomputed after review?
- Was the XLSX download removed deliberately in combined?
- Should `affectedFiles`, `context` and `comments` JSON be encrypted too?
- Should the backend DTO enforce at least 2 files?
- Should analyses be deletable?

## How to verify

- **Backend tests:** `cd miloq-backend && npx jest src/cross-file-consistency` (the 12 checker
  tests). The full slice is `npx jest src/qa-checks src/file-based-checks
  src/cross-file-consistency src/files`, currently 93 passing. When changing an algorithm,
  add a failing case to `cross-file-consistency.checkers.spec.ts` first.
- **Backend type check:** `cd miloq-backend && npx tsc --noEmit -p tsconfig.json`. The
  baseline has 1 error, in `test/app.e2e-spec.ts`. Avoid `npm run lint`, which runs
  `eslint --fix` on everything; use `npx eslint <files>`.
- **Frontend type check:** `cd miloq-frontend && npx tsc --noEmit -p tsconfig.app.json`. The
  baseline has 48 errors; add no new ones.
- **Manual:** the combined repo has no consistency fixtures. Use the read-only
  `/Users/mac/frontendex/miloq/test-consistency-files/`: upload them into a project you
  created, then run them through the Consistency tab with both the CSV and the XLSX term
  list. Both term lists must give the same violations.

## Commit convention

Never commit, push, switch branches or create branches unless the user explicitly asks — leave changes in the working tree for review. Never run `prisma db push`, `prisma migrate dev/reset` against a shared database; schema changes ship as hand-written idempotent SQL (see `env-config-deploy`). Never write secret values into code, docs or agent files.
