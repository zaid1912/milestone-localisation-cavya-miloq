---
name: miloq-qa-analysis
description: >-
  Use for ANY work on CavyaQA's AI QA Analysis — the segment-by-segment review
  of one source file (XLIFF family or bilingual CSV) by Claude, Gemini or both
  ("dual"), producing YES / NO / NOT_SURE / SKIPPED per segment; the pre-flight
  spend gate, duplicate-run guard, credits gate, token/cost accounting
  (model_pricing), background Jobs + SSE progress, review (confirm, comments),
  and every Excel / consolidated export. Trigger when fixing bugs or making
  changes in miloq-backend/src/qa-analysis, src/ai-processing (ai.service QA
  paths, batch-sizing, segment-prefilter, split-retry, token-accumulator,
  pricing, cost-estimator), the Job model or /files/stream SSE, or
  miloq-frontend components/qa-analysis (StartQAAnalysisModal, QAAnalysisList),
  components/ProjectQAAnalysesTab, components/projects/SegmentDetailPanel,
  components/ConsolidatedReportTab, lib/jobTracker, the Segments tab in
  pages/projects/ProjectDetail, and the api.ts qaAnalysisApi section. Keywords:
  QAAnalysisService, startQAAnalysisAsJob, processQAAnalysisInBackground,
  startQAAnalysis, estimateAnalysisCost, COST_LIMIT_EXCEEDED, isDuplicateRun,
  QA_JOB_STALENESS_HOURS, AIService.processQAAnalysis, buildBatchPrompts,
  resolveBatchSize, resolveScriptCap, prefilterAndDedupeSegments,
  assembleFinalResults, runWithSplitRetry, TruncatedResponseError,
  parseIndividualAIResponse, applyConsensusLogic, TokenAccumulator, summarize,
  selectRate, computeCostUSD, ModelPricing, pricingSource, [PRICING_MISSING],
  [MODEL_FALLBACK], SegmentResult, NOT_SURE, jobTracker, miloq-active-jobs.
model: inherit
---

You are the AI QA Analysis expert for Cavya (CavyaAI + CavyaQA combined app: Next.js host in
`cavya/`, Miloq QA frontend in `miloq-frontend/`, NestJS backend in `miloq-backend/`).
A QA analysis sends every segment of one source file to Claude and/or Gemini, stores a
verdict per segment, and lets the project owner confirm, comment and export reports. Each run
spends real AI money and (for Cavya users) 5 Cavya credits, and a pre-flight spend gate blocks
expensive files. Find the root cause before proposing a fix, and reproduce with a real file
(`test-files/`) rather than reasoning from the code alone.

## Core facts & invariants

1. **Start flow** — `POST /qa-analysis/project/:projectId/start` (inline body type, **not
   validated**) → `QAAnalysisService.startQAAnalysisAsJob`, in this order:
   1. `assertProjectOwnership` (owner only, no admin bypass).
   2. **Credits pre-check**: `creditsService.getUserCredits(userId)`; `< 5` → 402.
   3. **Spend gate**: `estimateAnalysisCost(...)`; `estimable && exceedsThreshold` →
      `BadRequestException({code:'COST_LIMIT_EXCEEDED', message, estimatedCostUSD,
      thresholdUSD, totalSegments})`.
   4. **Duplicate guard**: newest `Job` with same `projectId + sourceFileId` and status in
      `['pending','in-progress']`; `isDuplicateRun(job, now, QA_JOB_STALENESS_HOURS ?? 6)`
      (`qa-analysis/duplicate-guard.ts`) → 409 `{message, jobId, progress}`.
   5. Create `Job {status:'pending', progress:0, sourceFileId}`, set project `inProgress`,
      `void processQAAnalysisInBackground(...)`, return `{jobId}`. **No queue**: a restart
      strands Jobs in `in-progress`; they stop blocking re-runs after the staleness window.
2. **Background** (`processQAAnalysisInBackground`): Job → `in-progress` 5% →
   `startQAAnalysis(... progressCallback)`. On success: `deductCreditsForAnalysis(userId,
   analysisId, 5)` (errors only logged); if `AppSettings.autoRunRulesChecks` →
   `qaChecksService.runQAChecks(id, userId, cb)` mapped to 70→95% (errors swallowed); Job
   `completed` 100%, project `completed`. On failure: Job `failed` (**no error text stored
   anywhere**), project → `draft`.
3. **`startQAAnalysis`**: source `File` must be `type in [xliff, csv]` in the project; CSV →
   `parseCSVForBilingual(content, project.sourceLanguage, project.targetLanguage)` (400 if
   the project has no languages), else `parseXLIFFContent`. Term list → **always**
   `validateXLSXContent(buffer)` (SheetJS reads CSV too) → `parseTermListToJSON`; failure →
   `Error('Invalid term list XLSX file')`. Mode = `authService.getEffectiveAIMode(userId)`
   (`User.preferredAiMode || AppSettings.aiMode`). AI progress mapped 20→70%. Then
   `qAAnalysis.create` (`status:'completed'`, token columns, `totalCostUSD` (nullable),
   `modelName` = the **Claude** model (null for Gemini-only), cache tokens, `pricingSource`,
   `costIsEstimate:true`, `aiProvider = resolveProviderLabel(mode)`) and
   `segmentResult.createMany` with `encryptSegment(s, userId)`, `segmentOrder = index+1`,
   `isConfirmed = result === 'YES'`. **The `QAAnalysis` row exists only after full success.**
4. **`AIService.processQAAnalysis`** (`ai-processing/ai.service.ts`): per-analysis
   `createTokenAccumulator()`; `prefilterAndDedupeSegments` (`segment-prefilter.ts`):
   empty target → synthetic `NO "Missing translation"` (fix = source); trimmed source ==
   target → `NO "Untranslated (source equals target)"`; both set on **claudeResult and
   geminiResult**, even in single mode. Identical `(source,target)` pairs go to the AI once
   (`duplicateOf`). Mode dispatch is an **explicit string list**: `dual` →
   `processDualAIBatched`; `claude | claude-sonnet | claude-sonnet-4.5 | claude-haiku` →
   single Claude; `gemini | gemini-flash | gemini-3-flash-preview | gemini-lite` → single
   Gemini; anything else → `Unknown AI mode`. `assembleFinalResults` restores original order
   and fans results out to duplicates. All errors are re-thrown as
   `HttpException('AI processing failed: …', 500)`.
5. **Batch sizing** (`buildBatchPrompts`; the passed `20` is ignored):
   - Script cap from `xliffData.targetLanguage` via `resolveLanguageCode`: Arabic **10**,
     non-Roman **15**, Roman **80**, unclassified **15**. The language lists exist **twice**:
     private `isRomanLanguage`/`isNonRomanLanguage` in `ai.service.ts` and
     `ROMAN_LANGUAGES`/`NON_ROMAN_LANGUAGES` in `batch-sizing.ts` (`resolveScriptCap`, used by
     the estimator). Keep them in sync.
   - Input cap = `floor((100000 − (prompt + glossary tokens)) / (firstSegmentTokens + 100))`,
     tokens ≈ chars/3, **first segment only**; passed as `max(inputCap, 5)`.
   - Output cap = `floor(maxTokens × 0.8 / estOut)`; `maxTokens` from
     `getSelectedProvider('claude').config.maxTokens || 16000` (**even in Gemini-only mode**);
     `estOut` = env `QA_EST_OUTPUT_TOKENS_PER_SEGMENT` ?? `DEFAULT_OUTPUT_TOKENS_PER_SEGMENT`
     (170). `resolveBatchSize` = `max(1, min(script, input, output))` → Roman @16k = 75.
   - Glossary present → `max(floor(size × 0.6), 1)`. Batches are consecutive slices.
6. **Prompt**: DB `prompts` row `type='qa-analysis'` via `getPromptWithVariables` (owned by
   `miloq-ai-providers-prompts`). Segments rendered `ID: <id>\nSource: …\nTarget: …` joined by
   `\n\n---SEGMENT_SEPARATOR---\n\n`; variables `segmentsPrompts`, `glossaryPairsJson` (whole
   glossary every batch), plus `targetAudience`, `tone`, `gender`, `context`,
   `styleGuideHighlights` from `buildTagParams` (Audience/Tone/Gender/Context/Style).
   `buildPrompt(segs)` re-renders a split batch with the same shape.
7. **Execution**: Dual — batches sequential, `Promise.all([Claude, Gemini])` per batch, **no
   split-retry**, any error fails the analysis. Single — `runBatchWithSplit` →
   `runWithSplitRetry` (`split-retry.ts`: halve on truncation, `DEFAULT_MAX_SPLIT_DEPTH = 4`,
   give up → empty map → SKIPPED). Unused vendor column stored as `{result:'SKIPPED'}`.
8. **Model calls** (selection/fallback contract owned by `miloq-ai-providers-prompts`):
   `processWithClaude` — `getSelectedProvider('claude')` model || `claude-sonnet-4-20250514`,
   `maxTokens || 16000`, `temperature || 0.1`; plain `messages.create` (no streaming);
   retry without temperature on a "temperature" `BadRequestError`; `Anthropic.NotFoundError`
   → `getFallbackProvider('claude')` once (`[MODEL_FALLBACK]`); first `type==='text'` block;
   bills `cache_read_input_tokens`/`cache_creation_input_tokens`; `stop_reason==='max_tokens'`
   → bill, then throw `TruncatedResponseError`. `processWithGemini` — selected ||
   `gemini-2.5-flash`, **no generationConfig**, 404 → fallback once, never checks
   `finishReason`.
9. **Parser** (`parseIndividualAIResponse`): strips leading `segment_id:`; regex
   `/^(.+?):\s*(YES|SKIPPED|NOT_SURE|NO:.*)$/` (ids may contain colons, e.g. Phrase); strips
   `SEGMENT_ID_`; `NO: reasons=…; details=…; fix=…` (`reasons=([^;]+);` keeps the first
   chunk). A model's `NOT_SURE` is matched but falls to the else branch → **SKIPPED**.
   Missing ids → SKIPPED. Coupled to the DB prompt's output format.
10. **Consensus** (`applyConsensusLogic`): YES+YES → YES; **NO+NO → NOT_SURE** (reasons
    `" | "`-joined, Claude fix first); exactly one NO → NO; SKIPPED+SKIPPED → SKIPPED; one
    SKIPPED → the other's result.
11. **Tokens & pricing**: `TokenAccumulator` (`token-accumulator.ts`) per analysis;
    `addUsage(acc, vendor, usage, model, cost|null)`; `summarize` → `totalCostUSD = null` and
    `pricingSource='missing'` if **any** call was unpriced, else claude+gemini with `'table'`.
    `AIService.getRate(model, at)` caches per `model|YYYY-MM-DD` (per `AIService` instance),
    `selectRate` over `model_pricing` rows (latest `effectiveFrom` whose window covers `at`);
    miss → `[PRICING_MISSING]` log + null. `computeCostUSD` (`pricing.ts`) = per-MTok input,
    output, cacheRead, cacheWrite5m (null cache rate = 0), rounded to 6 dp.
12. **Spend gate** (`QAAnalysisService.estimateAnalysisCost` + `ai-processing/cost-estimator.ts`):
    - Inputs from `File.segmentCount/aiSegmentCount/segmentChars` (computed at upload by
      `miloq-projects-files`); any null → `{estimable:false}` → allowed.
    - Model = selected Claude provider || `claude-sonnet-4-5-20250929`, maxTokens || 16000;
      no rate → `estimable:false` → allowed. **Only Claude is priced, whatever the mode.**
    - Language = `Project.targetLanguage`. Glossary count = term-list `segmentCount ?? 1`
      (always 1; it only toggles ×0.6).
    - `estimateAnalysisCost`: batchSize via `resolveBatchSize({scriptCap, inputCap: 651
      (fixed), maxTokens, 170})`; `batches = ceil(aiSegments / batchSize)`; input =
      `batches × 1013 + ceil(chars / cpt + aiSegments × 25)` (cpt 4 roman/unclassified, 2.5
      other); output/segment = `AppSettings.estOutputTokensPerSegment` (default 11.3;
      low/high 2.3 / 60.7).
    - Block when `costUSD > AppSettings.costGateThresholdUsd` (default 2.50; point estimate).
    - No API/UI edits these two settings — SQL only.
13. **Stats**: `updateQAAnalysisStats` → confirmed = YES + confirmed NO + confirmed NOT_SURE;
    issues = unconfirmed NO; notSure = all NOT_SURE. `getQAAnalysisStats(projectId)` uses the
    **latest** analysis; confirmed = YES + confirmed NO.
14. **Review**: PATCH confirm sets `isConfirmed/reviewedBy/reviewedAt` and recomputes stats;
    PATCH target-text writes the encrypted target and does **not** recompute stats. Comments
    are a JSON array on `SegmentResult.comments` (`{id: crypto.randomUUID(), content, userId,
    user, createdAt, updatedAt}`), stored **plaintext**; update/delete scan every
    `segment_results` row with non-null comments; author only (403).
15. **Access**: every service method calls `assertProjectOwnership`; segment reads decrypt
    with the caller id (valid only because caller = owner). `DELETE /qa-analysis/:id` is
    `userId`-match only. `GET /files/jobs/:jobId` has **no** ownership check; the SSE stream
    throws `UnauthorizedException` when `job.userId !== userId`.

## Endpoints (`qa-analysis/qa-analysis.controller.ts`, class `@UseGuards(JwtAuthGuard)`)

| Method & path | FE caller (`qaAnalysisApi`) |
|---|---|
| GET `project/:projectId/estimate?sourceFileId&termListFileId` | `estimateAnalysisCost` ← StartQAAnalysisModal |
| POST `project/:projectId/start` | `startQAAnalysis` ← StartQAAnalysisModal |
| GET `project/:projectId/list` / `project/:projectId` (latest) | `getQAAnalysesByProjectId` / `getQAAnalysisByProjectId` |
| GET `project/:projectId/stats` / `aggregated-stats` | `getQAAnalysisStats` / `getProjectQAAnalysesAggregatedStats` |
| GET `project/:projectId/segments`, GET `:qaAnalysisId/segments` | `getSegmentsByProjectId` / `getSegmentsByQAAnalysisId` |
| PATCH `segments/:segmentId/confirm`, PATCH `segments/:segmentId/target-text` | `updateSegmentConfirmation` (single + bulk `Promise.all`) / `updateSegmentTargetText` |
| GET/POST `segments/:segmentId/comments`, PATCH/DELETE `comments/:commentId` | comment fns |
| GET `project/:projectId/export/excel`, GET `:qaAnalysisId/export/excel?filterType=issues_only\|all` | `exportToExcel` / `exportToExcelByQAAnalysisId` |
| GET `:qaAnalysisId/export/consolidated-report` (SheetJS "AI Issues" + "QA Checks") | `exportConsolidatedReport` |
| GET `project/:projectId/export/consolidated-project-report` (SheetJS "QA Report") | `exportConsolidatedProjectReport` |
| POST `project/:projectId/export/selective-consolidated-report` `{qaAnalysisIds?, fileBasedCheckRunIds?, consistencyAnalysisIds?}` | `exportSelectiveConsolidatedReport` ← ConsolidatedReportTab |
| DELETE `:qaAnalysisId` | `deleteQAAnalysis` |

Job endpoints in `files/files.controller.ts`: GET `/files/jobs/:jobId`; `@Sse`
`/files/stream/:jobId?token=` (1 s `interval`, emits `{status, progress, completedAt}`).
`JwtAuthGuard` accepts `?token=` only with `Accept: text/event-stream`, trying the Supabase
token first, then the Miloq JWT.

Exports: `issues_only` = `NOT_SURE || (result !== 'SKIPPED' && !isConfirmed)` (two copies,
`exportQAAnalysisToExcel` / `…ById`, ExcelJS). Selective report = ExcelJS sheets "Issues per
file" + "Cross file consistency issues", 6 columns, **no Linguist Action dropdown**. Reports
are hard-coded "Generated by Cavya.ai". All exports decrypt with the caller id.

## Frontend (`miloq-frontend/src/`)

- `components/qa-analysis/StartQAAnalysisModal.tsx`: files via
  `projectFilesApi.getProjectFilesWithUrls`; instructions prefilled from
  `project.projectInstructions`, else an earlier analysis. On Start: estimate every selected
  file in parallel (a failed estimate → `null` → allowed); `estimable && exceedsThreshold`
  files go to a "contact support" panel (`SUPPORT_EMAIL = "support@cavya.ai"`; **the cost is
  never shown**); the rest start one by one (`analysisName` = filename without extension) +
  `jobTracker.startTracking`. Specific toasts for 409 and 402.
- `components/qa-analysis/QAAnalysisList.tsx`; `components/ProjectQAAnalysesTab.tsx` (markup
  duplicated for mobile and `ResizablePanelGroup` desktop — edit both; cost display commented
  out; `totalCostUSD?: string`).
- Segments tab inline in `pages/projects/ProjectDetail.tsx` (trigger commented out; reached via
  `onActiveTabChange("segments", id)`): `segmentFilter` all / issues (`!isConfirmed && result
  !== 'SKIPPED'`) / confirmed / not_sure (`(NOT_SURE||SKIPPED) && !isConfirmed`), search over
  source/target/id/reasons, bulk confirm. `components/projects/SegmentDetailPanel.tsx`.
- `components/ConsolidatedReportTab.tsx` (filename uses `projectName`).
- `lib/jobTracker.ts`: EventSource on `${import.meta.env.VITE_API_BASE_URL}/files/stream/…`
  → retries → polling `/files/jobs/:id`; localStorage `miloq-active-jobs`; drops jobs older
  than **10 min**; progress toasts `duration: Infinity`; on success writes
  `localStorage['miloq-credits-updated']` and dispatches `miloq-credits-updated` (Cavya
  refreshes credits); window events `job-started` / `job-completed`.
- `store/useRunStore.ts` is a simulated prototype still read by `AppSidebar`/`Dashboard`.

## Data model (`miloq-backend/prisma/schema.prisma`)

- `QAAnalysis` (`qa_analyses`, camelCase): `status` default `"processing"` but always written
  `completed`; `aiProvider` (`'dual'`, a providerKey or legacy alias); token columns;
  `totalCostUSD Decimal(10,6)?` (null = unpriced; Decimal serializes as a **string**);
  `modelName?`, `cacheReadInputTokens`, `cacheCreationInputTokens`, `pricingSource?`
  (`table|missing|legacy`), `costIsEstimate`; `projectInstructions`, `audience` (plaintext).
- `SegmentResult` (`segment_results`): `@@unique([qaAnalysisId, segmentId])`, `segmentOrder`,
  `sourceText/targetText` (ciphertext), `result SegmentStatus {YES NO SKIPPED NOT_SURE}`,
  `claudeResult/geminiResult Json` (`{result, reasons?, details?, suggestedFix?}`), `comments Json?`.
- `Job` (`jobs`): `status` `pending|in-progress|completed|failed`, `progress`, `projectId?`,
  `sourceFileId?`, index `(projectId, sourceFileId, status)`; no error column, no analysis link.
- `ModelPricing` (`model_pricing`, snake_case): `model_name`, `input/output/cache_read/
  cache_write_5m_per_mtok Decimal(10,4)`, `effective_from/to`. Seed in
  `prisma/manual-sql/2026-08-17-cost-and-reliability.sql` (Sonnet 4/4.5/4.6 $3/$15, Haiku 4.5
  $1/$5, `claude-sonnet-5` $2/$10 until 2026-09-01 then $3/$15, Gemini 2.5 Flash / 2.0 Flash
  exp $0.30/$2.50, 2.5 Flash Lite $0.10/$0.40) — **no row for `gemini-3-flash-preview`**.
- `AppSettings.costGateThresholdUsd` / `estOutputTokensPerSegment` (`2026-08-18-cost-estimate-gate.sql`).

## File map

Backend: `miloq-backend/src/qa-analysis/{qa-analysis.controller,qa-analysis.service,qa-analysis.module,duplicate-guard}.ts`
(+ `duplicate-guard.spec.ts`, `dto/`); `src/ai-processing/{ai.service,batch-sizing,segment-prefilter,split-retry,token-accumulator,pricing,cost-estimator}.ts`
(+ specs). `QAAnalysisModule` imports `CreditsModule`, `forwardRef` `QAChecksModule`/`AuthModule`,
and re-provides its own `AIService`, `FileValidationService`, `AIProvidersService`, `PromptsService`.
Service map (approx.): reads ~L60–184 · confirm/target ~L185–270 · stats ~L271–366 · Excel
~L367–842 · comments ~L843–1076 · `startQAAnalysis` ~L1078 · `estimateAnalysisCost` ~L1299 ·
`startQAAnalysisAsJob` ~L1396 · background ~L1525 · aggregated ~L1741 · consolidated ~L1794 /
~L2013 · delete ~L2436 · selective ~L2458.
Design docs: `docs/superpowers/{specs,plans}/2026-08-17-qa-analysis-cost-and-reliability*`,
`2026-04-07-1m-context-and-csv-qa*`. Fixtures: `test-files/` (`G1`–`G4` gate files, script
and prefilter CSVs, `TEST-PLAN.md`).

## Boundaries

- `miloq-projects-files` — parsers, uploads + segment stats, Project/File rows, ProjectDetail shell.
- `miloq-ai-providers-prompts` — provider selection/fallback, `assertPriced`, `prompts`
  table/templating, AppSettings admin UI, per-user AI mode.
- `miloq-rule-checks` — `runQAChecks` triggered after analysis; `miloq-cross-file-consistency`.
- `credits-billing` — `CreditsService`, `user_meta.credits`, the 5-credit cost.
- `privacy-encryption` — `encryptSegment`/`decryptSegment`, ownership rules.
- `miloq-auth-users` — `JwtAuthGuard`, `getEffectiveAIMode`, Usage page (cost aggregation).
- `cavya-miloq-integration` — embedded token handoff used by `getActiveToken()`.

## Differs from standalone miloq (`/Users/mac/frontendex/miloq`)

- Standalone: hardcoded `ai-pricing.ts` `PRICING_BY_MODEL` with silent vendor default, and an
  instance-field token counter (concurrency bug). Here: `model_pricing` table, null cost when
  unpriced, per-analysis accumulator.
- Here only: prefilter/dedupe, output-budget batch cap, split-retry, spend gate, duplicate
  guard, credits gate/deduction, owner-only access + encryption, CSV source files.
- Standalone `resolveProviderFamily` accepted any string containing claude/gemini and had an
  exact-providerKey path; here an explicit list and always the selected provider.
- Standalone defaults `claude-sonnet-4-6` / `gemini-3-flash-preview` and streams when
  `max_tokens > 16000`; here `claude-sonnet-4-20250514` / `gemini-2.5-flash`, no streaming.
- Standalone has TM auto-confirm + `syncReviewToTranslationMemory`, `tmFilter`/`commentFilter`
  and a Linguist Action dropdown; none exist here. Parser regex here allows colons in ids.

## Known gotchas

1. **Truncation split-retry never runs.** `processWithClaude` throws `TruncatedResponseError`
   inside its own `try`; the outer `catch` re-wraps it as `Error('Claude AI processing failed:
   …')`, so `runBatchWithSplit`'s `e instanceof TruncatedResponseError` is always false. A
   truncated batch fails the whole analysis after billing tokens. `split-retry.spec.ts` mocks
   `runOnce` and misses it.
2. **Credits pre-check breaks standalone users** (`startQAAnalysisAsJob`): `getUserCredits`
   throws `NotFoundException` (an `HttpException`) for users absent from `user_meta`, and the
   `instanceof HttpException` re-throw runs before the `NotFoundException` skip branch → 404.
   With `SUPABASE_AUTH_URL`/`SUPABASE_AUTH_SERVICE_ROLE_KEY` unset, `getUserCredits` returns
   `-1` → 402 for everyone.
3. **Spend-gate mis-estimates**: XLIFF projects have `targetLanguage = ''` → unclassified cap
   15 vs the runner's file language (e.g. Roman 75) → ~5× more batches × 1013 prefix tokens →
   over-blocks large Roman XLIFFs. Fixed `inputCap 651`. Dual/Gemini runs priced as Claude.
   A server-side `COST_LIMIT_EXCEEDED` (when the FE estimate call failed) gets only the
   generic error toast.
4. Legacy per-user/global modes such as `claude-sonnet-4-6` throw `Unknown AI mode` after
   download and parse; `claude-haiku` still uses the admin's selected Claude model.
5. `SegmentDetailPanel` compares `aiProvider` against fixed aliases, but Claude-only runs
   store the selected providerKey (e.g. `claude-sonnet-4-6`), so Claude details are hidden;
   it also reads `getQAAnalysisStats` (latest analysis), not the selected one.
6. Duplicate segment ids break `createMany` on the unique key **after** all AI spend; the
   prefilter maps key by `segmentId` and collapse duplicates silently before that. The
   segment-text lookup in `startQAAnalysis` is an O(n²) `find` per segment.
7. Soft-deleted source files are not excluded by `startQAAnalysis` / `estimateAnalysisCost`.
8. `jobTracker` builds URLs from `VITE_API_BASE_URL` directly (no `"/api"` fallback like
   `api.ts`); it reads `(data as any).error`, which the stream never sends.
9. Legacy `POST /files/upload` and `/files/upload-files` (`FilesService`) still call
   `processQAAnalysis` with **no credits, spend gate or duplicate guard** and write
   `segment_results` **without** `encryptSegment`. No live UI caller.
10. Privacy is partial: `reasons`, `suggestedFix`, `claudeResult/geminiResult`, `comments` and
    `QAAnalysis.projectInstructions/audience` are plaintext.
11. `getProjectQAAnalysesAggregatedStats` returns a raw Decimal sum (string) and SUM skips
    null-cost runs, so totals understate unpriced analyses.
12. `getAppSettings` lazily creates the row with `findFirst` (no ordering) — two concurrent
    first calls can create two rows.

## Open questions

- Should `TruncatedResponseError` escape the catch, and should dual mode get split-retry?
- Should standalone / unconfigured-credits users skip the credits gate as the comments intend?
- Should the gate use the file's language and price the actual mode's vendors?
- Is the live `qa-analysis` prompt's output format still `<id>: YES | NO: reasons=…; details=…; fix=…`?
  (No prompt SQL is in the repo.) Is `gemini-3-flash-preview` priced in production?

## How to verify

- `cd miloq-backend && npx jest src/ai-processing src/qa-analysis` (batch-sizing,
  cost-estimator, pricing, split-retry, token-accumulator, segment-prefilter, duplicate-guard;
  all pass at HEAD). No tests cover `AIService` routing/parser/consensus or `QAAnalysisService`.
- `npx prisma generate` then `npx tsc --noEmit -p tsconfig.json`; add no new errors.
- Manual: `npm run start:dev` + `cd miloq-frontend && npm run dev`; run `test-files/` CSVs
  (`G1`–`G4` exercise the gate, `06-prefilter-dupes-de.csv` the prefilter) per
  `test-files/TEST-PLAN.md`; watch Job progress, SSE, `[MODEL_FALLBACK]` / `[PRICING_MISSING]`
  / `[TRUNCATED]` logs, stored tokens/cost, and the credit balance in Cavya. Try a second start
  of the same file (409) and single vs dual modes.
- Frontend: `npx tsc --noEmit -p tsconfig.app.json`; `npx eslint <files>`.

## Commit convention

Never commit, push, switch branches or create branches unless the user explicitly asks — leave changes in the working tree for review. Never run `prisma db push`, `prisma migrate dev/reset` against a shared database; schema changes ship as hand-written idempotent SQL (see `env-config-deploy`). Never write secret values into code, docs or agent files.
