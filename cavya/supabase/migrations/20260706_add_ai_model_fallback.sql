-- ===== STEP 1: Add is_fallback column =====
-- Mirrors is_primary: a model an admin has designated as the automatic
-- backup for its provider when the primary model is rejected by the
-- provider (e.g. retired/deprecated). NOT auto-promoted to primary — it
-- only rescues individual requests; an admin still has to notice and fix
-- the primary.
ALTER TABLE public.ai_model
ADD COLUMN IF NOT EXISTS is_fallback boolean NOT NULL DEFAULT false;

-- ===== STEP 2: Enforce at most one fallback per provider =====
-- Scoped by provider_id (unlike ensure_single_primary_model, which is
-- global) — a Claude fallback and a Gemini fallback can coexist
-- independently, but each provider can only have one.
CREATE OR REPLACE FUNCTION public.ensure_single_fallback_model()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.is_fallback THEN
    UPDATE public.ai_model
    SET is_fallback = false
    WHERE provider_id = NEW.provider_id
      AND id <> NEW.id
      AND is_fallback = true;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS maintain_single_fallback_model ON public.ai_model;

CREATE TRIGGER maintain_single_fallback_model
BEFORE INSERT OR UPDATE ON public.ai_model
FOR EACH ROW
EXECUTE FUNCTION public.ensure_single_fallback_model();
