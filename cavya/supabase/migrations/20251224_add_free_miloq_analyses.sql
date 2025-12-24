
-- NULL = existing user (no free analyses)
-- 10 = new user (full quota)
-- 0-9 = new user who has used some free analyses
ALTER TABLE user_meta
ADD COLUMN IF NOT EXISTS miloq_free_analyses_remaining INTEGER DEFAULT NULL;

-- ===== STEP 2: Create RPC function to check eligibility =====
CREATE OR REPLACE FUNCTION check_free_analyses_eligibility(p_user_id UUID)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_remaining INTEGER;
  v_result JSON;
BEGIN
  -- Get current free analyses remaining
  SELECT miloq_free_analyses_remaining INTO v_remaining
  FROM user_meta
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  -- NULL = existing user (not eligible)
  -- 0 = used all free analyses (not eligible)
  -- 1-10 = eligible
  v_result := json_build_object(
    'eligible', v_remaining IS NOT NULL AND v_remaining > 0,
    'remaining', COALESCE(v_remaining, 0),
    'is_legacy_user', v_remaining IS NULL
  );

  RETURN v_result;
END;
$$;

-- ===== STEP 3: Create RPC function to decrement counter =====
-- Called AFTER successful analysis completion
CREATE OR REPLACE FUNCTION decrement_free_analysis_counter(p_user_id UUID)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_current INTEGER;
  v_new_remaining INTEGER;
BEGIN
  -- Get current value with row lock (prevents race conditions)
  SELECT miloq_free_analyses_remaining INTO v_current
  FROM user_meta
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  -- Only decrement if eligible (not NULL and > 0)
  IF v_current IS NOT NULL AND v_current > 0 THEN
    UPDATE user_meta
    SET miloq_free_analyses_remaining = v_current - 1
    WHERE id = p_user_id;

    v_new_remaining := v_current - 1;
  ELSE
    -- Don't decrement if NULL (legacy user) or already 0
    v_new_remaining := COALESCE(v_current, 0);
  END IF;

  RETURN json_build_object(
    'success', true,
    'previous', v_current,
    'remaining', v_new_remaining
  );
END;
$$;

-- ===== STEP 4: Create RPC function to get comprehensive info =====
-- Used by frontend to display credit and free analyses info
CREATE OR REPLACE FUNCTION get_user_free_analyses_info(p_user_id UUID)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_remaining INTEGER;
  v_credits INTEGER;
  v_result JSON;
BEGIN
  -- Get both credits and free analyses remaining
  SELECT miloq_free_analyses_remaining, credits INTO v_remaining, v_credits
  FROM user_meta
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  v_result := json_build_object(
    'remaining_free_analyses', COALESCE(v_remaining, 0),
    'has_free_analyses', v_remaining IS NOT NULL AND v_remaining > 0,
    'is_legacy_user', v_remaining IS NULL,
    'credits', v_credits
  );

  RETURN v_result;
END;
$$;

-- ===== STEP 5: Update existing RPC function =====
-- Change default credit deduction from 1 to 3
CREATE OR REPLACE FUNCTION deduct_credits_for_miloq_analysis(
  p_user_id UUID,
  p_miloq_analysis_id UUID,
  p_credits_to_deduct INTEGER DEFAULT 3  -- CHANGED FROM 1 to 3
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

-- ===== STEP 6: Create trigger to set default for new users =====
-- Automatically sets miloq_free_analyses_remaining = 10 when new user_meta record is created
CREATE OR REPLACE FUNCTION set_default_free_analyses()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Set 10 free analyses for newly created users
  -- Only set if not explicitly provided
  IF NEW.miloq_free_analyses_remaining IS NULL THEN
    NEW.miloq_free_analyses_remaining := 10;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trigger_set_default_free_analyses
BEFORE INSERT ON user_meta
FOR EACH ROW
EXECUTE FUNCTION set_default_free_analyses();

-- ===== STEP 7: Grant permissions =====
GRANT EXECUTE ON FUNCTION check_free_analyses_eligibility TO authenticated;
GRANT EXECUTE ON FUNCTION check_free_analyses_eligibility TO service_role;

GRANT EXECUTE ON FUNCTION decrement_free_analysis_counter TO authenticated;
GRANT EXECUTE ON FUNCTION decrement_free_analysis_counter TO service_role;

GRANT EXECUTE ON FUNCTION get_user_free_analyses_info TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_free_analyses_info TO service_role;

