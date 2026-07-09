import { createClient } from "@/utils/supabase/client";

// Default model to fall back to if database access fails.
// Keep this pointed at a currently-active, non-deprecated Sonnet-tier
// model — the previous value here (claude-sonnet-4-20250514) was the exact
// model whose retirement caused the June 2026 outage. This constant is
// precisely the kind of thing that goes stale; re-check it against
// Anthropic's model catalog periodically. Cavya's client only wants
// Sonnet-tier models — never Opus.
const DEFAULT_MODEL = "claude-sonnet-5";
const DEFAULT_PROVIDER_ID = 2; // Adjust this value based on your provider IDs

// provider_id values in the ai_model / ai_provider tables. Already relied
// on as literals elsewhere in the app (e.g. StyleGuideForm.tsx's
// `{ keyname: DefaultGeminiModel, provider_id: 3 }` and its
// `{ keyname: "", provider_id: 2 }` Claude default) — named here so new
// code doesn't have to guess or duplicate the literal.
export const ANTHROPIC_PROVIDER_ID = 2;
export const GEMINI_PROVIDER_ID = 3;

export async function getActiveModel(): Promise<{
  keyname: string;
  provider_id: number;
  temperature: number;
  temperature_glossary: number;
  temperature_analyser: number | null;
}> {
  const supabase = await createClient();

  try {
    const { data, error } = await supabase
      .from("ai_model")
      .select("keyname, provider_id, temperature, temperature_glossary, temperature_analyser")
      .eq("is_primary", true)
      .eq("is_active", true)
      .single();

    if (error) {
      console.error("Error fetching primary active model:", error);

      // Try to get any active model as fallback
      const { data: anyActive } = await supabase
        .from("ai_model")
        .select("keyname, provider_id, temperature, temperature_glossary, temperature_analyser")
        .eq("is_active", true)
        .limit(1)
        .single();

      if (anyActive) {
        return anyActive;
      }

      // Return defaults if no active models found
      return {
        keyname: DEFAULT_MODEL,
        provider_id: DEFAULT_PROVIDER_ID,
        temperature: 0.7,
        temperature_glossary: 1.0,
        temperature_analyser: 0.1,
      };
    }

    return data;
  } catch (error) {
    console.error("Error fetching active model:", error);
    return {
      keyname: DEFAULT_MODEL,
      provider_id: DEFAULT_PROVIDER_ID,
      temperature: 0.7,
      temperature_glossary: 1.0,
      temperature_analyser: 0.1,
    };
  }
}

/**
 * Returns the admin-designated fallback model for a given provider, or
 * null if none is configured — that's a normal, expected state, not an
 * error. Used by the generation functions in sharedBackendFunctions.ts to
 * rescue a request when the primary model has been rejected by the
 * provider (deprecated/retired).
 */
export async function getFallbackModel(providerId: number): Promise<{
  keyname: string;
  provider_id: number;
  temperature: number;
  temperature_glossary: number;
  temperature_analyser: number | null;
} | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("ai_model")
    .select("keyname, provider_id, temperature, temperature_glossary, temperature_analyser")
    .eq("provider_id", providerId)
    .eq("is_fallback", true)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    console.error("Error fetching fallback model:", error);
    return null;
  }

  return data;
}
