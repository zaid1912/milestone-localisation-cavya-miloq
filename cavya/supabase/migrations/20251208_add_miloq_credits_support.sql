-- Migration: Add Miloq Analysis Credits Support
-- Description: Add miloq_analysis_id column to credit_usage_history table and create RPC function
-- Date: 2025-12-08

-- Step 1: Add miloq_analysis_id column to credit_usage_history table
ALTER TABLE credit_usage_history
ADD COLUMN IF NOT EXISTS miloq_analysis_id UUID;

-- Step 2: Drop the old constraint if it exists
ALTER TABLE credit_usage_history
DROP CONSTRAINT IF EXISTS only_one_usage_type;

-- Step 3: Add new constraint including miloq_analysis_id
-- Ensures only ONE of the four ID fields is set
ALTER TABLE credit_usage_history
ADD CONSTRAINT only_one_usage_type CHECK (
  (glossary_id IS NOT NULL AND style_guide_id IS NULL AND analyser_id IS NULL AND miloq_analysis_id IS NULL) OR
  (glossary_id IS NULL AND style_guide_id IS NOT NULL AND analyser_id IS NULL AND miloq_analysis_id IS NULL) OR
  (glossary_id IS NULL AND style_guide_id IS NULL AND analyser_id IS NOT NULL AND miloq_analysis_id IS NULL) OR
  (glossary_id IS NULL AND style_guide_id IS NULL AND analyser_id IS NULL AND miloq_analysis_id IS NOT NULL)
);

-- Step 4: Add index for performance on miloq_analysis_id lookups
CREATE INDEX IF NOT EXISTS idx_credit_usage_miloq_analysis
ON credit_usage_history(miloq_analysis_id)
WHERE miloq_analysis_id IS NOT NULL;

-- Step 5: Create RPC function for Miloq credit deduction
-- This function atomically deducts credits and records usage
CREATE OR REPLACE FUNCTION deduct_credits_for_miloq_analysis(
  p_user_id UUID,
  p_miloq_analysis_id UUID,
  p_credits_to_deduct INTEGER DEFAULT 1
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_current_credits INTEGER;
  v_result JSON;
BEGIN
  -- Get current credit balance with row lock (prevents race conditions)
  SELECT credits INTO v_current_credits
  FROM user_meta
  WHERE id = p_user_id
  FOR UPDATE;

  -- Check if user exists
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  -- Check if user has sufficient credits
  IF v_current_credits < p_credits_to_deduct THEN
    RAISE EXCEPTION 'insufficient credits: user has % credits but needs %',
                    v_current_credits, p_credits_to_deduct;
  END IF;

  -- Deduct credits from user_meta
  UPDATE user_meta
  SET credits = credits - p_credits_to_deduct
  WHERE id = p_user_id;

  -- Record usage in credit_usage_history
  INSERT INTO credit_usage_history (
    user_id,
    spent_credits,
    miloq_analysis_id,
    used_at
  ) VALUES (
    p_user_id,
    p_credits_to_deduct,
    p_miloq_analysis_id,
    NOW()
  );

  -- Get new balance after deduction
  SELECT credits INTO v_current_credits
  FROM user_meta
  WHERE id = p_user_id;

  -- Return success with new balance
  v_result := json_build_object(
    'success', true,
    'remaining_credits', v_current_credits,
    'deducted', p_credits_to_deduct
  );

  RETURN v_result;

EXCEPTION
  WHEN OTHERS THEN
    -- Rollback happens automatically on exception
    RAISE;
END;
$$;

-- Step 6: Grant execute permissions on the RPC function
GRANT EXECUTE ON FUNCTION deduct_credits_for_miloq_analysis TO authenticated;
GRANT EXECUTE ON FUNCTION deduct_credits_for_miloq_analysis TO service_role;

-- Migration complete
-- To apply: Run this SQL in the Supabase SQL Editor for the Cavya project
