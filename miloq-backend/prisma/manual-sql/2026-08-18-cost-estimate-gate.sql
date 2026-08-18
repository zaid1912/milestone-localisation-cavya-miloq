-- Pre-flight cost estimation + $2.50 spend gate
-- Run in the Supabase SQL editor, then update schema.prisma to match and
-- run `npx prisma generate`. prisma migrate is not used on this project.
--
-- Additive only: all new columns are nullable or defaulted, so the currently
-- deployed backend is unaffected (Prisma emits explicit column lists).
--
-- Column naming follows each table: "files" uses camelCase, "app_settings"
-- uses snake_case. Match exactly or Prisma queries a column that isn't there.

BEGIN;

-- Segment statistics, computed once at upload so the estimate never has to
-- re-download and re-parse an 11 MB file.
ALTER TABLE "files"
  ADD COLUMN IF NOT EXISTS "segmentCount"   INTEGER,
  ADD COLUMN IF NOT EXISTS "aiSegmentCount" INTEGER,
  ADD COLUMN IF NOT EXISTS "segmentChars"   INTEGER;

-- Gate configuration. Threshold is the lever support uses to unblock a
-- customer; the output constant is the estimator's calibration.
ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cost_gate_threshold_usd"        DECIMAL(10,2) NOT NULL DEFAULT 2.50,
  ADD COLUMN IF NOT EXISTS "est_output_tokens_per_segment"  DECIMAL(10,2) NOT NULL DEFAULT 11.30;

COMMIT;

-- ROLLBACK (safe only while the OLD code is deployed)
-- BEGIN;
-- ALTER TABLE "files" DROP COLUMN IF EXISTS "segmentCount",
--                     DROP COLUMN IF EXISTS "aiSegmentCount",
--                     DROP COLUMN IF EXISTS "segmentChars";
-- ALTER TABLE "app_settings" DROP COLUMN IF EXISTS "cost_gate_threshold_usd",
--                            DROP COLUMN IF EXISTS "est_output_tokens_per_segment";
-- COMMIT;

-- VERIFY
-- SELECT column_name, data_type, column_default FROM information_schema.columns
--  WHERE (table_name='files' AND column_name IN ('segmentCount','aiSegmentCount','segmentChars'))
--     OR (table_name='app_settings' AND column_name LIKE '%cost_gate%' OR column_name LIKE '%est_output%');
