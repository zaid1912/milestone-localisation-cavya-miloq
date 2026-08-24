-- QA Analysis: Cost Correctness, Prompt Caching, Truncation Safety
-- Manual DDL — run in the Supabase SQL editor, then hand-edit schema.prisma
-- to match (see docs/superpowers/plans/2026-08-17-...) and run `npx prisma generate`.
--
-- SAFETY NOTES
--   * Every added column is nullable or has a DEFAULT, so the currently
--     deployed backend (built against the old Prisma Client) is unaffected:
--     Prisma emits explicit column lists, never SELECT *, so it cannot see
--     these columns and its INSERTs simply omit them.
--   * On Postgres 11+ ADD COLUMN with a constant DEFAULT is metadata-only:
--     no table rewrite, no long lock.
--   * The only statement that takes a write lock is CREATE INDEX on "jobs".
--     That is milliseconds on a small table. If "jobs" is large, run that
--     one statement separately, outside this transaction, as
--     CREATE INDEX CONCURRENTLY (it cannot run inside a transaction).
--   * Column naming differs per table in this schema and is NOT arbitrary:
--     "jobs" and "qa_analyses" use camelCase (no @map in schema.prisma),
--     "model_pricing"/"app_settings" use snake_case (@map). Match exactly
--     or Prisma will query a column name that does not exist.
--
-- Run sections in workstream order. Sections 1-3 are safe to run together.
-- Section 4 belongs to Workstream 3 (prompt caching) and can wait.

BEGIN;

-- ============================================================
-- Section 1 — Workstream 1: duplicate-run guard
-- Table "jobs" uses camelCase columns.
-- ============================================================

ALTER TABLE "jobs"
  ADD COLUMN IF NOT EXISTS "sourceFileId" TEXT;

CREATE INDEX IF NOT EXISTS "jobs_projectId_sourceFileId_status_idx"
  ON "jobs" ("projectId", "sourceFileId", "status");


-- ============================================================
-- Section 2 — Workstream 2: model_pricing table
-- New table; snake_case to match its sibling "ai_providers".
-- "updated_at" carries a DEFAULT so manual INSERTs work; Prisma's
-- @updatedAt sets it from the client and will simply override.
-- ============================================================

CREATE TABLE IF NOT EXISTS "model_pricing" (
  "id"                      SERIAL        PRIMARY KEY,
  "model_name"              TEXT          NOT NULL,
  "input_per_mtok"          DECIMAL(10,4) NOT NULL,
  "output_per_mtok"         DECIMAL(10,4) NOT NULL,
  "cache_read_per_mtok"     DECIMAL(10,4),
  "cache_write_5m_per_mtok" DECIMAL(10,4),
  "effective_from"          TIMESTAMP(3)  NOT NULL,
  "effective_to"            TIMESTAMP(3),
  "notes"                   TEXT,
  "created_at"              TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"              TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "model_pricing_model_name_effective_from_idx"
  ON "model_pricing" ("model_name", "effective_from");

-- Seed. Cache rates follow Anthropic's multipliers: read = 0.1x input,
-- 5-minute write = 1.25x input. Gemini has no cache pricing here, so NULL.
INSERT INTO "model_pricing"
  ("model_name", "input_per_mtok", "output_per_mtok",
   "cache_read_per_mtok", "cache_write_5m_per_mtok",
   "effective_from", "effective_to", "notes")
VALUES
  ('claude-sonnet-4-5-20250929', 3,    15,   0.30, 3.75, '2025-09-29', NULL,         NULL),
  ('claude-sonnet-4-20250514',   3,    15,   0.30, 3.75, '2025-05-14', NULL,         NULL),
  ('claude-haiku-4-5-20251001',  1,    5,    0.10, 1.25, '2025-10-01', NULL,         NULL),
  ('claude-sonnet-4-6',          3,    15,   0.30, 3.75, '2026-01-01', NULL,         NULL),
  -- Sonnet 5 introductory pricing, then standard from 2026-09-01.
  ('claude-sonnet-5',            2,    10,   0.20, 2.50, '2026-01-01', '2026-09-01', 'introductory pricing'),
  ('claude-sonnet-5',            3,    15,   0.30, 3.75, '2026-09-01', NULL,         NULL),
  ('gemini-2.5-flash',           0.30, 2.50, NULL, NULL, '2025-01-01', NULL,         NULL),
  ('gemini-2.0-flash-exp',       0.30, 2.50, NULL, NULL, '2025-01-01', NULL,         NULL),
  ('gemini-2.5-flash-lite',      0.10, 0.40, NULL, NULL, '2025-01-01', NULL,         NULL);

-- !! TWO MODELS IN YOUR ai_providers TABLE HAVE NO PRICING ROW ABOVE !!
--    id=6  'gemini-3-flash-preview'  (is_active = true)
--    id=4  'gemini-2-5-flash-lite'   (is_active = false; note the dashes —
--                                     this is a DIFFERENT string from the
--                                     'gemini-2.5-flash-lite' seeded above)
--    Neither is in the current hardcoded PRICING_BY_MODEL either, so any
--    analysis already run on them was priced at the silent Gemini default.
--    Add rows once you confirm the real rates, e.g.:
--
-- INSERT INTO "model_pricing"
--   ("model_name","input_per_mtok","output_per_mtok","effective_from")
-- VALUES ('gemini-3-flash-preview', <input>, <output>, '2026-01-01');


-- ============================================================
-- Section 3 — Workstream 2: qa_analyses usage columns
-- Table "qa_analyses" uses camelCase columns (matches claudeInputTokens,
-- totalCostUSD, sourceFileId). Do NOT snake_case these.
-- ============================================================

ALTER TABLE "qa_analyses"
  ADD COLUMN IF NOT EXISTS "modelName"                TEXT,
  ADD COLUMN IF NOT EXISTS "cacheReadInputTokens"     INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "cacheCreationInputTokens" INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "pricingSource"            TEXT,
  ADD COLUMN IF NOT EXISTS "costIsEstimate"           BOOLEAN NOT NULL DEFAULT true;

-- Backfill: every pre-existing analysis predates the pricing table.
UPDATE "qa_analyses"
   SET "pricingSource" = 'legacy'
 WHERE "pricingSource" IS NULL;

COMMIT;


-- ============================================================
-- Section 4 — Workstream 3: prompt caching flag
-- Run only when you start Workstream 3. Table "app_settings" uses
-- snake_case columns (@map in schema.prisma).
-- ============================================================

-- ALTER TABLE "app_settings"
--   ADD COLUMN IF NOT EXISTS "prompt_caching_enabled" BOOLEAN NOT NULL DEFAULT false;


-- ============================================================
-- ROLLBACK — reverses everything above. Safe while the OLD code is
-- deployed. Do NOT run once the new backend is live: it will be
-- selecting these columns.
-- ============================================================

-- BEGIN;
-- ALTER TABLE "qa_analyses"
--   DROP COLUMN IF EXISTS "modelName",
--   DROP COLUMN IF EXISTS "cacheReadInputTokens",
--   DROP COLUMN IF EXISTS "cacheCreationInputTokens",
--   DROP COLUMN IF EXISTS "pricingSource",
--   DROP COLUMN IF EXISTS "costIsEstimate";
-- DROP TABLE IF EXISTS "model_pricing";
-- DROP INDEX IF EXISTS "jobs_projectId_sourceFileId_status_idx";
-- ALTER TABLE "jobs" DROP COLUMN IF EXISTS "sourceFileId";
-- ALTER TABLE "app_settings" DROP COLUMN IF EXISTS "prompt_caching_enabled";
-- COMMIT;


-- ============================================================
-- VERIFY — run after COMMIT. Expect 6 rows and 9 pricing rows.
-- ============================================================

-- SELECT table_name, column_name, data_type, is_nullable, column_default
--   FROM information_schema.columns
--  WHERE (table_name = 'qa_analyses'
--         AND column_name IN ('modelName','cacheReadInputTokens',
--                             'cacheCreationInputTokens','pricingSource',
--                             'costIsEstimate'))
--     OR (table_name = 'jobs' AND column_name = 'sourceFileId')
--  ORDER BY table_name, column_name;
--
-- SELECT model_name, input_per_mtok, output_per_mtok,
--        effective_from, effective_to
--   FROM model_pricing ORDER BY model_name, effective_from;
