-- Add token tracking fields to qa_analyses table
ALTER TABLE "qa_analyses"
ADD COLUMN "claudeInputTokens" INTEGER DEFAULT 0,
ADD COLUMN "claudeOutputTokens" INTEGER DEFAULT 0,
ADD COLUMN "geminiInputTokens" INTEGER DEFAULT 0,
ADD COLUMN "geminiOutputTokens" INTEGER DEFAULT 0,
ADD COLUMN "totalCostUSD" DECIMAL(10,6) DEFAULT 0;

-- Update existing records to have 0 values for token fields
UPDATE "qa_analyses"
SET
  "claudeInputTokens" = 0,
  "claudeOutputTokens" = 0,
  "geminiInputTokens" = 0,
  "geminiOutputTokens" = 0,
  "totalCostUSD" = 0
WHERE
  "claudeInputTokens" IS NULL
  OR "claudeOutputTokens" IS NULL
  OR "geminiInputTokens" IS NULL
  OR "geminiOutputTokens" IS NULL
  OR "totalCostUSD" IS NULL;