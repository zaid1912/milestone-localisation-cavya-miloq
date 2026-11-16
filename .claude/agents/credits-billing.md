---
name: credits-billing
description: >-
  Use for ANY work on credits and payments across Cavya and CavyaQA — Stripe credit-pack
  checkout, the Stripe webhook that adds credits, invoices, the user_meta.credits
  balance, per-tool credit costs (glossary 1, style guide 2, analyser 1, CavyaQA analysis
  5) and their pre-checks/deductions, the credit RPCs and migrations, credit/payment
  history APIs, CreditsContext, and the Miloq → Cavya credit signal. Trigger when
  fixing bugs or making changes in cavya/src/app/api/stripe/**, api/credits/**,
  api/activity/**, api/invoices/[id], cavya/src/contexts/CreditsContext.tsx,
  components/shared/{PricingSection,CreditsDisplay,CreditsDashboard,FaqSection}.tsx,
  (dashboard)/pricing and payment-success pages, cavya/supabase/migrations/2025120*_*miloq*,
  miloq-backend/src/credits/**, the credit check/deduct in
  miloq-backend/src/qa-analysis/qa-analysis.service.ts, the credit UI in
  miloq-frontend/src/components/qa-analysis/StartQAAnalysisModal.tsx and
  miloq-frontend/src/lib/jobTracker.ts. Keywords: credits, user_meta.credits,
  credit_usage_history, miloq_analysis_id, only_one_usage_type, transactions,
  transactions_with_users, stripe_customer_id, stripe_session_id, increment_credits,
  deduct_credits_and_record_usage, deduct_credits_and_record_style_guide_usage,
  deduct_credits_and_record_analyser_usage, deduct_credits_for_miloq_analysis,
  get_user_free_analyses_info, miloq_free_analyses_remaining, CreditsService,
  deductCreditsForAnalysis, getUserCredits, getUserFreeAnalysesInfo, creditsApi,
  CreditsProvider, useCredits, refetchCredits, miloq-credits-updated,
  checkout.session.completed, paymentService, handlePayment, generateInvoiceNumber,
  PAYMENT_REQUIRED, 402.
model: inherit
---

You are the credits & billing expert for Cavya (CavyaAI + CavyaQA combined app: Next.js host in
`cavya/`, Miloq QA frontend in `miloq-frontend/`, NestJS backend in `miloq-backend/`).
One balance — `user_meta.credits` in **Cavya's** Supabase — pays for every tool: Cavya's
generators deduct it from Next.js routes, and CavyaQA analyses deduct it from `miloq-backend` with
Cavya's service-role key. Credits are bought with Stripe Checkout and added by a webhook. This is
money: find the root cause, think about concurrency, retries and who can call what, and never
"fix" by loosening a check.

## Core facts & invariants

1. **Balance** = `user_meta.credits` (integer, `user_meta.id` = Supabase auth user id). New users
   get 10 credits per the welcome email / UI copy; the actual initial value comes from a DB
   default/trigger that is **not in the repo**.
2. **Costs** (hard-coded server-side, in each caller):
   | Tool | Cost | Deduction |
   |---|---|---|
   | Glossary (`api/glossary/{route,gemini,multiple-files,multiple-files-gemini}`) | 1 | RPC `deduct_credits_and_record_usage(p_user_id, p_glossary_id, p_credits_to_deduct: 1)` |
   | Style guide (`api/style-guide/{route,gemini,multiple-files,multiple-files-gemini}`) | 2 | `deduct_credits_and_record_style_guide_usage(..., p_style_guide_id, 2)` |
   | Analyser (`api/analyser/{route,gemini,multiple-files,multiple-files-gemini}`) | 1 | `deduct_credits_and_record_analyser_usage(..., p_analyser_id, 1)` |
   | Revisions | free | capped by `MAX_NUMBER_OF_REVISIONS = 2` (`utils/constants.tsx`) |
   | CavyaQA analysis (per source file) | **5** | `CreditsService.deductCreditsForAnalysis(userId, analysisId, 5)` → RPC `deduct_credits_for_miloq_analysis` |
   | Legacy `*/openai` routes | none | no credit check or deduction |
   The 12 Cavya routes duplicate the same logic — a fix must be applied to all of them
   (generation internals are owned by `cavya-ai-generators`).
3. **Cavya generator flow** (since commit `68e343b` "Deduct credits after successful generation"):
   `auth.getUser()` → pre-flight `user_meta.credits >= cost` via admin client (e.g.
   `api/glossary/route.ts` ~L97, `api/style-guide/route.ts` ~L116, `api/analyser/route.ts` ~L93)
   → insert placeholder row → generate → save content and set `placeholder… = null` → call the
   deduct closure (`deductGlossaryCredits` etc.) → re-read balance → `{…, remainingCredits}`.
   On AI failure the placeholder is deleted and nothing is charged (no refund logic needed).
   An RPC error containing `"insufficient credits"` maps to a "purchase more credits" message.
   Client gating: forms use `useCredits()` (`hasEnoughCredits = credits >= 1|2|1`) and call
   `refetchCredits()` after success.
4. **CavyaQA flow** (`miloq-backend`):
   1. `StartQAAnalysisModal` opens → `creditsApi.getUserCreditsInfo(user.id)` →
      `GET /credits/:userId/info` → `getUserFreeAnalysesInfo` reads `user_meta.credits` and always
      returns `remaining_free_analyses: 0, has_free_analyses: false, is_legacy_user: false`
      (free runs removed in commit `948d3ec`). On a read error it returns `credits: 0`.
   2. Start (`POST /qa-analysis/project/:projectId/start` → `startQAAnalysisAsJob`):
      `assertProjectOwnership` → `getUserCredits(userId)`; `balance < 5` → HTTP **402**
      "Insufficient credits to run QA analysis. Please purchase more credits in Cavya." Then the
      spend gate (`COST_LIMIT_EXCEEDED`) and duplicate-run guard (409) — owned by `miloq-qa-analysis`.
   3. Background job: only after `startQAAnalysis` succeeds →
      `deductCreditsForAnalysis(userId, String(qaAnalysis.id), 5)`. Errors are logged and
      **swallowed** (NotFound → "standalone user"; 402 → "race condition" warning; others →
      error log); the analysis is still delivered. Failed analyses are never charged.
   4. FE `lib/jobTracker.ts` on `completed` sets `localStorage['miloq-credits-updated'] = Date.now()`
      and dispatches a window event; Cavya `CreditsContext` refetches on the `storage` event, the
      custom event, or a 2 s localStorage poll. The iframe (`/miloq-app`) is same-origin, so the
      `storage` event / poll reach the parent; the custom event only fires in the iframe window.
   Not charged: style-guide auto-fill, rule checks, cross-file consistency, and the legacy
   `POST /files/upload` and `POST /files/upload-files` paths (they call
   `aiService.processQAAnalysis` in `files/files.service.ts` with no credit logic).
5. **`CreditsService`** (`miloq-backend/src/credits/credits.service.ts`) builds a service-role
   client from `SUPABASE_AUTH_URL` + `SUPABASE_AUTH_SERVICE_ROLE_KEY` (Cavya's project — not the
   Miloq storage `SUPABASE_*` vars). If unset it warns and: `deductCreditsForAnalysis` → `-1`,
   `checkCredits` → `true`, `getUserCredits` → `-1`. In practice `SupabaseAuthService` refuses to
   boot without the same vars. `getUserCredits` throws `NotFoundException` on **any** query error
   or missing row. `checkCredits`, `checkFreeAnalysesEligibility`, `decrementFreeAnalysisCounter`
   are unused / no-ops. `CreditsModule` is imported by `QAAnalysisModule` (not `AppModule`); its
   controller is still mounted.
6. **RPC `deduct_credits_for_miloq_analysis(p_user_id UUID, p_miloq_analysis_id UUID, p_credits_to_deduct INTEGER DEFAULT 3)`**
   (`20251208_add_miloq_credits_support.sql`, redefined in `20251224_add_free_miloq_analyses.sql`):
   `SECURITY DEFINER`, `SELECT credits … FOR UPDATE`, raises `'User not found'` /
   `'insufficient credits: user has % credits but needs %'`, updates `user_meta`, inserts
   `credit_usage_history {user_id, spent_credits, miloq_analysis_id, used_at}`, returns
   `{success, remaining_credits, deducted}`. The caller always passes 5. The usage row stores
   the Miloq `QAAnalysis.id` (Prisma `@default(uuid())`) in a `UUID` column — keep it a UUID.
7. **Stripe purchase**:
   - Packs are defined **client-side** in `PricingSection.tsx`: `handlePayment("Starter Pack", 1000, 40)`
     ($10 → 40 credits) and `handlePayment("Pro Pack", 2000, 100)` ($20 → 100 credits).
   - `POST /api/stripe/create-checkout-session` (requires `auth.getUser()`): body
     `{packageName, amount, credits}`; get/create Stripe customer (saved to
     `user_meta.stripe_customer_id`); Checkout Session `mode:"payment"`, `payment_method_types:["card"]`,
     `price_data.unit_amount = amount`, `metadata {credits, package, userId}`, success
     `NEXT_PUBLIC_SITE_URL/payment-success?session_id={CHECKOUT_SESSION_ID}`, cancel `/pricing`;
     returns `{id}`. Client then calls `stripe.redirectToCheckout({sessionId})` (`@stripe/stripe-js` ^7).
   - `POST /api/stripe/webhooks` (excluded from the middleware matcher; `next.config.ts` rewrites
     `/api/stripe/webhooks` → `/api/stripe/webhooks/`): `constructEvent` with
     `STRIPE_WEBHOOK_SECRET`; on `checkout.session.completed`: `credits = parseInt(metadata.credits)`,
     find user by `user_meta.stripe_customer_id`, else by `metadata.userId` (backfills customer id)
     → `rpc("increment_credits", {user_id, amount: credits})` (500 on error) → insert
     `transactions {user_id, amount: amount_total/100, credits, package_name, stripe_session_id,
     stripe_customer_id, created_at}` (error only logged) → create + finalize a separate Stripe
     invoice (`collection_method:"send_invoice"`, `days_until_due:1`; `sendInvoice` commented out).
   - `/payment-success` shows `GET /api/stripe/get-session` data; the balance refreshes only via
     `CreditsContext`'s mount fetch.
8. **Invoices**: `GET /api/invoices/[id]` (numeric `transactions.id`) reads the row with the cookie
   client (ownership relies on RLS on `transactions`), renders a PDF with `pdf-lib`, billed-to from
   the **current** user, logo fetched from the production site. Invoice numbers elsewhere via
   `generateInvoiceNumber` (`CAV-<year>-<id padded 6>`).
9. **`CreditsContext`** (`contexts/CreditsContext.tsx`, inside `UserProvider` in root layout):
   `credits`, `isLoading`, `error`, `refetchCredits`; fetches `/api/credits` on mount only (plus the
   Miloq signal above). It does not refetch on login/logout (relies on full page reloads).
   `CreditsDisplay` (sidebar card → `/pricing`) and `CreditsDashboard` (on `/pricing`) consume it.

## Endpoints

| App | Method | Path | Gate | Notes |
|---|---|---|---|---|
| cavya | POST | `/api/stripe/create-checkout-session` | `auth.getUser()` | client-supplied price/credits |
| cavya | POST | `/api/stripe/webhooks` | Stripe signature | not idempotent |
| cavya | GET | `/api/stripe/get-session?session_id=` | **none** | returns customer, payment_status, amount_total, metadata (incl. userId) |
| cavya | GET | `/api/invoices/[id]` | cookie client (RLS) | PDF |
| cavya | GET | `/api/credits` | `auth.getUser()` | `{credits}` |
| cavya | GET | `/api/credits/usage` | `auth.getUser()` | current-month usage by glossary/style guide/analyser |
| cavya | GET | `/api/credits/usage/get-all?page&pageSize&search_user_id&type` | **none** (admin client) | all users + names/emails via `listUsers({perPage:1000})` |
| cavya | GET | `/api/activity/transactions?user_id&page&pageSize` | **none** (admin client) | any user's payments by query param |
| cavya | GET | `/api/activity/transactions/get-all?…` | **none** (admin client) | view `transactions_with_users` (emails, names) |
| cavya | GET | `/api/activity/files` | `auth.getUser()` | user's uploaded files |
| miloq-backend | GET | `/credits/:userId` | `JwtAuthGuard` | `{credits, userId}`; no owner check |
| miloq-backend | GET | `/credits/:userId/info` | `JwtAuthGuard` | balance + free-analysis fields (always 0/false); no owner check |
| miloq-backend | POST | `/qa-analysis/project/:projectId/start` | `JwtAuthGuard` | 402 pre-check (owned by `miloq-qa-analysis`) |

## Frontend

- Cavya: `(dashboard)/pricing/page.tsx` = `PageHeader` + `PricingSection` + `CreditsDashboard` +
  `FaqSection`; `(dashboard)/payment-success/page.tsx`; services `app/services/stripe.service.ts`
  (`paymentService.createCheckoutSession`, `getSession`), `credits.service.ts`
  (`getUserCredits`, `getUsageData`, `getAllUsageData`), `activity.service.ts`
  (`transactionService.getTransactions`, `getTransactionsForAll`, dead `createTransaction` —
  `/api/activity/transactions` has no POST handler).
- History/usage tables: `components/history/{CreditsTableHistory,PaymentTableHistory}.tsx`,
  `components/usage/{CreditsTableAdmin,PaymentTable}.tsx` (pages owned by `cavya-admin`).
- Miloq: `StartQAAnalysisModal.tsx` shows balance, "Total required", insufficient warning and
  disables Start when `!hasEnoughCredits && !hasFreeAnalyses`; `totalRequiredCredits =
  selectedSourceFileIds.length * 3` (~L467); starts one job per selected file. Handles 402 /
  "credits" errors with a toast. `jobTracker.ts` failed-job branch shows a credits toast when the
  message mentions credits.

## Data model

Cavya Supabase:
- `user_meta`: `credits`, `stripe_customer_id`, `miloq_free_analyses_remaining` (INTEGER DEFAULT
  NULL; trigger `trigger_set_default_free_analyses` sets 10 on insert — unused by code).
- `credit_usage_history`: `user_id`, `spent_credits`, `used_at`, exactly one of `glossary_id |
  style_guide_id | analyser_id | miloq_analysis_id` (CHECK `only_one_usage_type`); partial index
  `idx_credit_usage_miloq_analysis`.
- `transactions`: `id` (numeric), `user_id`, `amount` (dollars), `credits`, `package_name`,
  `stripe_session_id`, `stripe_customer_id`, `created_at`; view `transactions_with_users`.
- RPCs in repo: `deduct_credits_for_miloq_analysis`, `check_free_analyses_eligibility`,
  `decrement_free_analysis_counter`, `get_user_free_analyses_info` (all `SECURITY DEFINER`,
  granted to `authenticated` and `service_role`). **Not in repo** (Supabase only):
  `deduct_credits_and_record_usage`, `…_style_guide_usage`, `…_analyser_usage`,
  `increment_credits`, view `transactions_with_users`, initial-credits trigger.

Miloq DB: none — credits are never stored in Prisma. `QAAnalysis.id` is the cross-DB key.

## File map

- cavya: `src/app/api/stripe/{create-checkout-session,get-session,webhooks}/route.ts`,
  `src/app/api/invoices/[id]/route.ts`, `src/app/api/credits/{route.ts,usage/route.ts,usage/get-all/route.ts}`,
  `src/app/api/activity/{transactions/route.ts,transactions/get-all/route.ts,files/route.ts}`,
  `src/contexts/CreditsContext.tsx`,
  `src/components/shared/{PricingSection,CreditsDisplay,CreditsDashboard,FaqSection,PayementInfo}.tsx`,
  `src/app/(dashboard)/{pricing,payment-success}/page.tsx`,
  `src/app/services/{stripe,credits,activity}.service.ts`, deduct closures in the 12 generator
  routes under `src/app/api/{glossary,style-guide,analyser}/`, dead
  `src/components/forms/actions.ts`, `supabase/migrations/20251208_add_miloq_credits_support.sql`,
  `supabase/migrations/20251224_add_free_miloq_analyses.sql`, `next.config.ts` (webhook rewrite).
- miloq-backend: `src/credits/{credits.module,credits.controller,credits.service}.ts`,
  `src/qa-analysis/qa-analysis.service.ts` (`startQAAnalysisAsJob` pre-check ~L1420,
  `processQAAnalysisInBackground` deduction ~L1583), `src/qa-analysis/qa-analysis.module.ts`.
- miloq-frontend: `src/components/qa-analysis/StartQAAnalysisModal.tsx`, `src/lib/jobTracker.ts`,
  `src/lib/api.ts` (`creditsApi`).

## Boundaries

- `cavya-ai-generators` — generation logic around the deduct closures; any credit change must be
  applied across all 12 routes there.
- `miloq-qa-analysis` — `startQAAnalysisAsJob` beyond the credit lines (spend gate, duplicate guard,
  Job/SSE), modal fields other than credits.
- `cavya-admin` — usage/payment admin pages that consume these APIs; user delete (removes
  `credit_usage_history`, `transactions`).
- `cavya-auth-users` — `user_meta` row creation, auth gates, `withAdminAuth`.
- `miloq-auth-users` — how `userId` reaches `miloq-backend` (Supabase JWT, JIT user id = Cavya id).
- `cavya-miloq-integration` — the iframe/same-origin setup the `miloq-credits-updated` signal relies on.
- `env-config-deploy` — `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`,
  `STRIPE_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_AUTH_URL`,
  `SUPABASE_AUTH_SERVICE_ROLE_KEY` (must equal Cavya's service-role key; rotate both together).

## Differs from standalone miloq

Standalone MiLoQ (`/Users/mac/frontendex/miloq`) has **no credits at all**: no `credits/` module,
no `SUPABASE_AUTH_*` vars, no credit UI in `StartQAAnalysisModal`, no `miloq-credits-updated`
signal. It has a `cost-estimation` module instead (absent here). Do not port credit logic back to
standalone, and do not assume standalone agents' QA-start flow includes the 402 pre-check.

## Known gotchas

- **Client-controlled price and credits**: `create-checkout-session` uses `amount` and `credits`
  verbatim from the request body; the webhook trusts `metadata.credits`. A user can buy any number
  of credits for any amount. Needs a server-side package table keyed by package id.
- **Credit-minting / cross-user RPCs**: `deduct_credits_for_miloq_analysis` and the free-analysis
  RPCs are `SECURITY DEFINER`, granted to `authenticated`, accept any `p_user_id`, and
  `p_credits_to_deduct` is not checked for sign (`credits - p_credits_to_deduct`). Any logged-in
  Cavya user can invoke them through PostgREST. Fix: revoke from `authenticated` (only
  `service_role` needs them) and/or require `p_credits_to_deduct > 0`.
- **Unauthenticated data leaks** (service-role client, no auth): `/api/activity/transactions`,
  `/api/activity/transactions/get-all`, `/api/credits/usage/get-all`, `/api/stripe/get-session`.
  Middleware does not guard them.
- **Webhook not idempotent**: no check of `stripe_session_id`/event id before `increment_credits`;
  a redelivered event credits twice. It also ignores `payment_status` (fine for `card` only) and
  creates finalized `send_invoice` invoices for already-paid sessions (open/unpaid in Stripe).
  A failed `transactions` insert is only logged — credits granted with no payment record.
- **Free-generation race (Cavya)**: concurrent requests all pass the pre-flight; if the post-save
  RPC then fails, the response is 500 but the generated row is already saved (placeholder id was
  nulled) — the user keeps an uncharged result.
- **Free-analysis race (CavyaQA)**: concurrent starts all pass `>= 5`; later 402s from the RPC are
  swallowed, so analyses complete uncharged.
- **Standalone/no-`user_meta` users are blocked, not skipped**: in `startQAAnalysisAsJob` the catch
  tests `e instanceof HttpException` *before* `NotFoundException`, and Nest's `NotFoundException`
  extends `HttpException`, so the "standalone user, skipping credit check" branch is unreachable —
  a user without a Cavya `user_meta` row (or any transient Supabase error) gets a 404 "User credit
  information not found". The FE also disables Start because `/credits/:id/info` returns
  `credits: 0`. (The deduction-side catch checks `NotFoundException` first and does skip.)
- **FE/BE cost mismatch**: backend charges 5 per file (commit `123c246`), but
  `StartQAAnalysisModal.tsx` multiplies by 3 and its toasts say "3 credits are required" / "Each
  file will cost 3 credits" (reverted in commit `cc7b635`). Users with 3–4 credits per file see Start
  enabled and then hit 402; multi-file totals are understated.
- **IDOR**: `GET /credits/:userId` and `/credits/:userId/info` return any user's balance to any
  authenticated caller (`credits.controller.ts`, no `userId === req.user.id` check).
- Free-analysis columns/RPCs/trigger (20251224) are dead: nothing calls them; the backend returns
  fixed zeros. The `CREATE TRIGGER trigger_set_default_free_analyses` has no `DROP … IF EXISTS`
  (migration not re-runnable).
- Cavya credit history (`/api/credits/usage`, `/usage/get-all`, `CreditsTableHistory`) ignores
  `miloq_analysis_id` rows — CavyaQA spend is invisible in Cavya's history.
- FAQ copy ("each credit = one glossary or style guide") contradicts the 2-credit style guide; no
  copy mentions CavyaQA's 5.
- Dead but dangerous: `components/forms/actions.ts` (`"use server"` `deductCreditsForStyleGuide`,
  `deductCreditsForGlossary`, `checkUserCredits`) take a caller-supplied `userId`/amount with the
  service-role client and no auth; imported nowhere. Never re-import — delete or rewrite.
- `stripe.redirectToCheckout` is deprecated in newer Stripe.js; migrate to the session `url`.
- `/payment-success` may show the old balance if the webhook hasn't landed.

## Open questions

- Live grants on `deduct_credits_for_miloq_analysis` and the free-analysis RPCs; have the 20251208 /
  20251224 migrations been applied to production?
- Definitions of `deduct_credits_and_record_*`, `increment_credits`, `transactions_with_users` and
  the initial-credits trigger (not in repo) — do they validate amounts / `auth.uid()`?
- Is the FE "3 credits" an intended display price or a regression? Backend charges 5.
- Is the free-analyses feature permanently abandoned (columns/trigger can be dropped)?
- RLS on `transactions` (invoice ownership depends on it).
- Does `stripe.redirectToCheckout` still work with the installed `@stripe/stripe-js`?

## How to verify

- `cd cavya && npm run lint && npx tsc --noEmit && npm run build` (no Cavya tests).
- `cd miloq-backend && npx prisma generate && npx tsc --noEmit -p tsconfig.json && npm run lint`;
  `npm test` runs the existing Jest specs (none cover credits). Add no new `tsc` errors.
- `cd miloq-frontend && npx tsc --noEmit -p tsconfig.app.json` (`npm run lint` is `next lint` and
  does not work in this Vite app — use `npx eslint <files>`).
- Stripe: test mode + `stripe listen --forward-to localhost:3001/api/stripe/webhooks`; buy a pack,
  confirm one `increment_credits`, one `transactions` row, sidebar balance after reload; replay
  the event (`stripe events resend`) to observe the idempotency gap.
- Generators: run each tool with exactly the required credits and with 0; confirm the balance
  drop and a `credit_usage_history` row.
- CavyaQA: in Cavya at `/qa`, start an analysis with ≥5 credits → after completion confirm −5,
  a `credit_usage_history` row with `miloq_analysis_id`, and the sidebar refresh within ~2 s;
  with <5 credits expect 402.

## Commit convention

Never commit, push, switch branches or create branches unless the user explicitly asks — leave
changes in the working tree for review. Never run `prisma db push`, `prisma migrate dev/reset`
against a shared database; schema changes ship as hand-written idempotent SQL (see
`env-config-deploy`). Never write secret values into code, docs or agent files.
Cavya-side credit schema/RPC changes go in a new file in `cavya/supabase/migrations/`.
