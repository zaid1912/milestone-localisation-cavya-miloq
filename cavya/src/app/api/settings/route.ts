import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

export async function GET() {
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
        selectedModelKey: "claude-3-7-sonnet-20250219",
      }); // Fallback to a default
    }

    return NextResponse.json({
      selectedModelKey: data?.keyname || "claude-3-7-sonnet-20250219",
    });
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { selectedModelKey, temperatureUpdates } = await request.json();
    console.log("Selected model key:", selectedModelKey);
    console.log("Temperature updates:", temperatureUpdates);
    
    const supabase = await createClient();

    // Handle temperature updates if provided
    if (temperatureUpdates && Array.isArray(temperatureUpdates)) {
      for (const update of temperatureUpdates) {
        const { modelId, temperature, temperatureGlossary, temperatureAnalyser } = update;
        
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const updateData: any = {};
        if (temperature !== undefined) updateData.temperature = temperature;
        if (temperatureGlossary !== undefined) updateData.temperature_glossary = temperatureGlossary;
        if (temperatureAnalyser !== undefined) updateData.temperature_analyser = temperatureAnalyser;
        
        const { error: tempError } = await supabase
          .from("ai_model")
          .update(updateData)
          .eq("id", modelId);
          
        if (tempError) {
          console.error("Error updating temperature for model:", modelId, tempError);
          return NextResponse.json(
            { error: `Failed to update temperature for model ${modelId}` },
            { status: 500 }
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
          { status: 400 }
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
          { status: 500 }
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
          { status: 500 }
        );
      }

      if (selectedModelKey.toLowerCase().includes("gpt")) {
        try {
          // Fetch the glossary prompt text
          const { data: glossaryPrompt, error: glossaryError } = await supabase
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
          const { data: styleGuidePrompt, error: styleGuideError } = await supabase
            .from("prompt")
            .select("prompt_text")
            .eq("key_name", "openai_style_guide_prompt")
            .single();

          if (styleGuideError || !styleGuidePrompt) {
            console.error("Error fetching style guide prompt:", styleGuideError);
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

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}