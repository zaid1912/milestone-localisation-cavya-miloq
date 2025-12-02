import { createClient } from "@/utils/supabase/client";

// Default model to fall back to if database access fails
const DEFAULT_MODEL = "claude-sonnet-4-20250514";
const DEFAULT_PROVIDER_ID = 2; // Adjust this value based on your provider IDs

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
