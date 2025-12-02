-- Step 1: Add new columns without dropping old ones yet
ALTER TABLE qa_analyses ADD COLUMN IF NOT EXISTS projectInstructions TEXT;
ALTER TABLE qa_analyses ADD COLUMN IF NOT EXISTS audience TEXT;

-- Step 2: Migrate existing data
-- Combine styleGuide and toneInstruction into projectInstructions JSON
UPDATE qa_analyses 
SET projectInstructions = 
  CASE 
    WHEN "styleGuide" IS NOT NULL OR "toneInstruction" IS NOT NULL THEN
      json_build_object(
        'tone', "toneInstruction",
        'styleGuideHighlights', "styleGuide"
      )::text
    ELSE NULL
  END
WHERE ("styleGuide" IS NOT NULL OR "toneInstruction" IS NOT NULL)
AND projectInstructions IS NULL;

-- Step 3: We can drop old columns after confirming migration worked
-- ALTER TABLE qa_analyses DROP COLUMN IF EXISTS "styleGuide";
-- ALTER TABLE qa_analyses DROP COLUMN IF EXISTS "toneInstruction";