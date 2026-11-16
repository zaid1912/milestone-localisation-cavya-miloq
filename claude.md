# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working in the
cavya-ai-miloq-combined repository.

> On macOS the filesystem is case-insensitive — `CLAUDE.md` and `claude.md` are the same
> file; it is tracked as `claude.md`. The module agents live in `.claude/agents/`.

## What this repo is

One git repo, three apps, presented to users as one product (Cavya):

| App | Product name | Stack | Dev port |
|---|---|---|---|
| `cavya/` | **CavyaAI** — host app: auth, AI Glossary / Style Guide / Analyser generators, credits & Stripe, admin | Next.js 15 App Router, React 19, Supabase Auth (SSR cookies), Anthropic / Gemini / OpenAI SDKs, Stripe, SendGrid | 3001 (`npm run dev -- --port 3001`) |
| `miloq-frontend/` | **CavyaQA** UI — XLIFF translation-QA | Vite + React 18, Zustand, React Query, axios, shadcn/Radix, Tailwind | 8080 |
| `miloq-backend/` | **CavyaQA** API | NestJS + Prisma (Postgres on Miloq's Supabase project), Claude + Gemini | 3000 (Swagger at `/api-docs`) |

### How the two halves connect

1. User logs in to Cavya (Supabase Auth, HTTP-only cookies). CavyaQA nav lives in
   `cavya/src/app/(dashboard)/layout.tsx` (`cavya/src/components/layout/Sidebar.tsx` is empty).
2. Cavya pages `/qa`, `/qa/[...slug]` (and `/qa/projects`, `/qa/new-project`, `/qa/settings`,
   `/qa/admin/usage`) read the session server-side and render `MiloqEmbedWrapper`, which writes
   the Supabase access token to `localStorage["supabase-token"]` and renders an **iframe** on
   `/miloq-app/...`.
3. `cavya/next.config.ts` rewrites `/miloq-app/*` (and Vite dev asset paths) to
   `NEXT_PUBLIC_MILOQ_FRONTEND_URL` — same origin, so the iframe can read the token. No postMessage.
4. Miloq frontend detects embedded mode from that localStorage key and sends it as a Bearer token.
5. Miloq backend `JwtAuthGuard` tries the Supabase strategy (validated against **Cavya's** Supabase,
   `SUPABASE_AUTH_*`) then the legacy Miloq JWT strategy; first-seen Supabase users are
   JIT-provisioned with the Supabase user id. Role comes from Cavya `user_roles` → `roles.role_type`;
   only `superadmin` → Miloq `admin`.
6. Each successful QA analysis deducts credits from Cavya's `user_meta.credits` via a Supabase RPC.

Two Supabase projects: `SUPABASE_AUTH_*` = Cavya (auth, roles, credits);
`SUPABASE_*` in miloq-backend = Miloq (file storage + Prisma DB).

## Module agents — when to use each

Module experts live in `.claude/agents/`. Each covers its module end to end (file map, endpoints,
data model, invariants, known gotchas, open questions, how to verify). Delegate to the matching
agent for any non-trivial change in its area; use several when a change crosses boundaries.

### CavyaAI (`cavya/`)

| Agent | Use for |
|---|---|
| `cavya-auth-users` | Supabase SSR clients, `middleware.ts`, roles (`superadmin` / `marketing` / `user`), login, signup + blocklist, email confirmation, password reset, SendGrid emails, profile settings, the dashboard layout / nav |
| `cavya-ai-generators` | Glossary, Style Guide and Analyser: forms, the Claude/Gemini × single/multi-file generation routes, chunking, revisions, feedback, history, exports |
| `cavya-ai-models-prompts` | `ai_model` table + primary/fallback model selection, provider calls (`sharedBackendFunctions`), heartbeat streaming, the `prompt` table and prompts admin, document types |
| `cavya-admin` | Admin pages: user dashboard, delete user, usage reports, settings, and how admin API access is gated |

### CavyaQA (`miloq-frontend/` + `miloq-backend/`)

| Agent | Use for |
|---|---|
| `miloq-auth-users` | Dual-strategy auth, JIT provisioning, role mapping, `JwtAuthGuard`, CORS / ValidationPipe / Swagger bootstrap, invitations, clients, FE auth store, admin Usage page |
| `miloq-projects-files` | QA projects CRUD, archive-on-delete, uploads + Supabase storage, XLIFF / SDLXLIFF / MXLIFF / CSV / term-list parsers, ProjectDetail shell + Assets tab, style-guide auto-fill |
| `miloq-qa-analysis` | AI segment review, batching, prefilter, split-retry, consensus, jobs + progress, spend gate, duplicate guard, token / cost accounting, review + comments, exports |
| `miloq-ai-providers-prompts` | AI provider registry, primary / fallback models, AI-mode resolution, prompt templates, Settings page |
| `miloq-rule-checks` | Deterministic checker engine, terminology + term lists, dictionaries, per-analysis QA Checks and the file-based Rule-Based checks tab, grouping, filters |
| `miloq-cross-file-consistency` | The Consistency tab: cross-file target/source inconsistencies, term-list violations, bulk confirm |

### Shared (cross the CavyaAI / CavyaQA boundary)

| Agent | Use for |
|---|---|
| `cavya-miloq-integration` | `/qa/*` pages, `MiloqEmbedWrapper`, rewrites + frame headers, token handoff, Miloq embedded-mode detection, Miloq FE deploy files |
| `credits-billing` | Stripe checkout / webhook / invoices, `user_meta.credits`, per-tool credit costs (Cavya tools and Miloq QA), credit RPCs + migrations, history / activity |
| `privacy-encryption` | At-rest encryption in both apps, project ownership / admin lockout, client-name masking, rules for adding fields or queries over encrypted data |
| `env-config-deploy` | Env vars for all three apps (names only), secret hygiene (`server-only`, `NEXT_PUBLIC_*`), the two Supabase projects, deployment, DB migration conventions, scripts |

Cross-cutting boundaries:
- The file parsers (`miloq-backend/src/files/file-validation.service.ts`) belong to
  `miloq-projects-files`, except term-list parsing, which `miloq-rule-checks` owns.
- Model settings belong to `*-ai-models-prompts` / `miloq-ai-providers-prompts`; their use
  inside generation / analysis belongs to `cavya-ai-generators` / `miloq-qa-analysis`.
- Credit *costs and RPCs* belong to `credits-billing`; the call sites inside a feature belong
  to that feature's agent.
- Any new field or query over user content must follow `privacy-encryption`.

## Commands

- **Cavya** (`cd cavya`): `npm run dev -- --port 3001`, `npm run build`, `npm run lint`. No test suite.
- **Miloq backend** (`cd miloq-backend`, Node 20 per `.nvmrc`): `npm run start:dev`,
  `npm run build`, `npm test` (Jest specs under `src/**/*.spec.ts`), `npx tsc --noEmit -p tsconfig.json`,
  `npx prisma generate` after any `schema.prisma` change. `npm run lint` runs `eslint --fix`.
- **Miloq frontend** (`cd miloq-frontend`): `npm run dev` (port 8080, needs `VITE_API_BASE_URL`),
  `npm run build` (Vite does not type-check), `npx tsc --noEmit -p tsconfig.app.json`,
  `npx eslint <files>` (`npm run lint` calls `next lint`, which doesn't apply to this Vite app).
- Fixtures: `test-files/` (gitignored, local only) — see its `README.md` / `TEST-PLAN.md`.

## Database / migrations

- **Cavya:** Supabase SQL migrations in `cavya/supabase/migrations/` (credits RPCs, AI model fallback).
- **Miloq:** `miloq-backend/prisma/migrations` stops in Sept 2025; later schema changes ship as
  hand-written SQL in `miloq-backend/prisma/manual-sql/` (and a few root-level `.sql` files), run
  manually in the Supabase SQL editor, with `prisma/schema.prisma` edited in lockstep, then
  `npx prisma generate`.
- **Never** run `prisma db push`, `npm run db:push:*`, `prisma migrate dev` or `prisma migrate reset`
  against a shared database.

## Secrets

This branch (`fix/secure-env-variables`) moved secret keys and the Supabase admin client
server-side (commit `bbf4ef2`). Never put a secret behind `NEXT_PUBLIC_` / `VITE_`, never import
`cavya/src/utils/supabase/admin.ts` into a `"use client"` file, and never write secret values into
code, docs or agent files — env var names only. See `env-config-deploy`.

## Commits

Never commit, push, switch branches or create branches unless the user explicitly asks. Leave
changes in the working tree for review.

## Background (integration history)

The integration was planned in Dec 2025 in four phases: Miloq backend Supabase-token validation;
Cavya embed page + rewrites + nav; Miloq frontend embedded mode; end-to-end testing. Phases 1–3
are implemented. The original plan described `/miloq/*` routes, but the shipped design uses
`/qa/*` pages hosting an iframe on `/miloq-app/*`. Original design decisions that still hold:
Supabase is the single source of auth; Supabase user ids are reused as Miloq user ids;
`superadmin` → Miloq `admin`, everyone else → `user`; JIT provisioning; dual auth strategies so
standalone Miloq can keep working. Plan files referenced at the time:
`~/.claude/plans/splendid-wandering-fountain.md` (phase 1), `~/.claude/plans/cached-sprouting-kurzweil.md` (phase 2).
Deployment notes: `DEPLOYMENT_GUIDE.md`.
