-- AddSegmentOrder
-- This migration adds the segmentOrder field to segment_results table
-- and populates existing records with order based on their current order

-- Add the new column (allow NULL initially)
ALTER TABLE "segment_results" ADD COLUMN "segmentOrder" INTEGER;

-- Populate existing records with their order based on current segmentId ordering within each QA analysis
-- We'll use ROW_NUMBER() to assign sequential numbers within each QA analysis
WITH numbered_segments AS (
  SELECT
    id,
    ROW_NUMBER() OVER (PARTITION BY "qaAnalysisId" ORDER BY "segmentId" ASC) as order_num
  FROM "segment_results"
)
UPDATE "segment_results"
SET "segmentOrder" = numbered_segments.order_num
FROM numbered_segments
WHERE "segment_results".id = numbered_segments.id;

-- Make the column NOT NULL after populating data
ALTER TABLE "segment_results" ALTER COLUMN "segmentOrder" SET NOT NULL;