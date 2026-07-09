import { createClient } from "@/utils/supabase/server";
import { NextRequest, NextResponse } from "next/server";
import { withAdminAuth } from "@/utils/auth";

export async function GET(request: NextRequest) {
  return withAdminAuth(request, async () => {
    try {
      // Get the primary model
      const supabase = await createClient();

      const { data, error } = await supabase
        .from("ai_model")
        .select("keyname")
        .eq("is_primary", true)
        .single();

      if (error) {
        console.error("Error fetching primary model:", error);
        return NextResponse.json({
          selectedModelKey: "claude-sonnet-5",
        }); // Fallback to a current, non-deprecated Sonnet-tier default
      }

      return NextResponse.json({
        selectedModelKey: data?.keyname || "claude-sonnet-5",
      });
    } catch (error) {
      console.error("Unexpected error:", error);
      return NextResponse.json(
        { error: "An unexpected error occurred" },
        { status: 500 },
      );
    }
  });
}

export async function POST(request: NextRequest) {
  return withAdminAuth(request, async () => {
    try {
      const {
        selectedModelKey,
        temperatureUpdates,
        selectedFallbackModelKey,
        fallbackProviderId,
      } = await request.json();
      console.log("Selected model key:", selectedModelKey);
      console.log("Temperature updates:", temperatureUpdates);
      console.log("Selected fallback model key:", selectedFallbackModelKey);

      const supabase = await createClient();

      // Handle temperature updates if provided
      if (temperatureUpdates && Array.isArray(temperatureUpdates)) {
        for (const update of temperatureUpdates) {
          const {
            modelId,
            temperature,
            temperatureGlossary,
            temperatureAnalyser,
          } = update;

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const updateData: any = {};
          if (temperature !== undefined) updateData.temperature = temperature;
          if (temperatureGlossary !== undefined)
            updateData.temperature_glossary = temperatureGlossary;
          if (temperatureAnalyser !== undefined)
            updateData.temperature_analyser = temperatureAnalyser;

          const { error: tempError } = await supabase
            .from("ai_model")
            .update(updateData)
            .eq("id", modelId);

          if (tempError) {
            console.error(
              "Error updating temperature for model:",
              modelId,
              tempError,
            );
            return NextResponse.json(
              { error: `Failed to update temperature for model ${modelId}` },
              { status: 500 },
            );
          }
        }
      }

      // Handle primary model selection if provided
      if (selectedModelKey) {
        const { data: modelCheck, error: modelError } = await supabase
          .from("ai_model")
          .select("is_active")
          .eq("keyname", selectedModelKey)
          .single();

        if (modelError || (modelCheck && !modelCheck.is_active)) {
          return NextResponse.json(
            { error: "Selected model is invalid or inactive" },
            { status: 400 },
          );
        }

        const { error: resetError } = await supabase
          .from("ai_model")
          .update({ is_primary: false })
          .neq("id", 0); // This condition ensures all rows are updated

        if (resetError) {
          console.error("Error resetting primary flags:", resetError);
          return NextResponse.json(
            { error: "Failed to update model settings" },
            { status: 500 },
          );
        }

        const { error: updateError } = await supabase
          .from("ai_model")
          .update({ is_primary: true })
          .eq("keyname", selectedModelKey);

        if (updateError) {
          console.error("Error setting primary model:", updateError);
          return NextResponse.json(
            { error: "Failed to set primary model" },
            { status: 500 },
          );
        }

        if (selectedModelKey.toLowerCase().includes("gpt")) {
          try {
            // Fetch the glossary prompt text
            const { data: glossaryPrompt, error: glossaryError } =
              await supabase
                .from("prompt")
                .select("prompt_text")
                .eq("key_name", "openai_glossary_prompt")
                .single();

            if (glossaryError || !glossaryPrompt) {
              console.error("Error fetching glossary prompt:", glossaryError);
            }
            // else {
            //   // Call the updateGlossaryAssistant function
            //   await updateGlossaryAssistant(supabase, glossaryPrompt.prompt_text, selectedModelKey);
            // }

            // Fetch the style guide prompt text
            const { data: styleGuidePrompt, error: styleGuideError } =
              await supabase
                .from("prompt")
                .select("prompt_text")
                .eq("key_name", "openai_style_guide_prompt")
                .single();

            if (styleGuideError || !styleGuidePrompt) {
              console.error(
                "Error fetching style guide prompt:",
                styleGuideError,
              );
            }
            // else {
            //   // Call the updateStyleGuideAssistant function
            //   await updateStyleGuideAssistant(supabase, styleGuidePrompt.prompt_text, selectedModelKey);
            // }
          } catch (assistantError) {
            console.error("Error updating assistants:", assistantError);
            // We don't want to fail the whole request if assistant updates fail
            // So we just log the error and continue
          }
        }
      }

      // Handle fallback model selection if provided. Scoped per provider —
      // setting a Claude fallback never touches Gemini's fallback and vice
      // versa (the DB trigger from the migration also enforces this, this
      // is belt-and-suspenders matching the existing primary-selection
      // style above).
      if (selectedFallbackModelKey && fallbackProviderId) {
        const { data: fallbackModelCheck, error: fallbackModelError } =
          await supabase
            .from("ai_model")
            .select("is_active")
            .eq("keyname", selectedFallbackModelKey)
            .eq("provider_id", fallbackProviderId)
            .single();

        if (
          fallbackModelError ||
          (fallbackModelCheck && !fallbackModelCheck.is_active)
        ) {
          return NextResponse.json(
            { error: "Selected fallback model is invalid or inactive" },
            { status: 400 },
          );
        }

        const { data: primaryForProvider } = await supabase
          .from("ai_model")
          .select("keyname")
          .eq("provider_id", fallbackProviderId)
          .eq("is_primary", true)
          .maybeSingle();

        if (primaryForProvider?.keyname === selectedFallbackModelKey) {
          return NextResponse.json(
            {
              error:
                "Fallback model must be different from the primary model for this provider",
            },
            { status: 400 },
          );
        }

        const { error: resetFallbackError } = await supabase
          .from("ai_model")
          .update({ is_fallback: false })
          .eq("provider_id", fallbackProviderId)
          .eq("is_fallback", true);

        if (resetFallbackError) {
          console.error("Error resetting fallback flags:", resetFallbackError);
          return NextResponse.json(
            { error: "Failed to update fallback model settings" },
            { status: 500 },
          );
        }

        const { error: updateFallbackError } = await supabase
          .from("ai_model")
          .update({ is_fallback: true })
          .eq("keyname", selectedFallbackModelKey)
          .eq("provider_id", fallbackProviderId);

        if (updateFallbackError) {
          console.error("Error setting fallback model:", updateFallbackError);
          return NextResponse.json(
            { error: "Failed to set fallback model" },
            { status: 500 },
          );
        }
      }

      return NextResponse.json({ success: true });
    } catch (error) {
      console.error("Unexpected error:", error);
      return NextResponse.json(
        { error: "An unexpected error occurred" },
        { status: 500 },
      );
    }
  });
}
