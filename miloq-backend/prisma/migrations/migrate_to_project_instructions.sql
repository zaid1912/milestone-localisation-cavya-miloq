-- Migration to replace styleGuide and toneInstruction with projectInstructions and audience
-- Rename old fields to preserve data temporarily
ALTER TABLE qa_analyses RENAME COLUMN styleGuide TO styleGuide_old;
ALTER TABLE qa_analyses RENAME COLUMN toneInstruction TO toneInstruction_old;

-- Add new columns
ALTER TABLE qa_analyses ADD COLUMN projectInstructions TEXT;
ALTER TABLE qa_analyses ADD COLUMN audience TEXT;

-- Migrate existing data: combine styleGuide and toneInstruction into projectInstructions JSON
UPDATE qa_analyses 
SET projectInstructions = 
  CASE 
    WHEN styleGuide_old IS NOT NULL OR toneInstruction_old IS NOT NULL THEN
      json_object(
        'tone', toneInstruction_old,
        'styleGuideHighlights', styleGuide_old
      )
    ELSE NULL
  END
WHERE styleGuide_old IS NOT NULL OR toneInstruction_old IS NOT NULL;

-- Drop old columns after migration is complete
-- ALTER TABLE qa_analyses DROP COLUMN styleGuide_old;
-- ALTER TABLE qa_analyses DROP COLUMN toneInstruction_old;