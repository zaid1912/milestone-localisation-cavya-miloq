import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";
import { NextRequest } from "next/server";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("prompt")
      .select("*")
      .eq("viewable", true);

    if (error) {
      console.error("Error fetching prompts:", error);
      return NextResponse.json(
        { error: "Failed to fetch prompts" },
        { status: 500 }
      );
    }

    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    console.error("Unexpected error:", err);
    return NextResponse.json(
      { error: "Something went wrong" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { promptID, prompt_text, description, ai_summary } = await req.json();

    if (!promptID || !prompt_text || !description) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    // Get the key_name of the prompt being updated
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { data: promptData, error: promptError } = await supabase
      .from("prompt")
      .select("key_name")
      .eq("id", promptID)
      .single();

    if (promptError) {
      console.error("Error fetching prompt details:", promptError);
      return NextResponse.json(
        { error: "Failed to fetch prompt details" },
        { status: 500 }
      );
    }

    const { data, error } = await supabase
      .from("prompt")
      .update({ prompt_text, description, ai_summary })
      .eq("id", promptID)
      .select();

    if (error) {
      console.error("Error updating prompt:", error);
      return NextResponse.json(
        { error: "Failed to update prompt" },
        { status: 500 }
      );
    }

    /*const { error: modelError } = await supabase
      .from("ai_model")
      .select("keyname")
      .eq("provider_id", 1)
      .limit(1)
      .single();
    if (modelError) {
      console.error("Error fetching model keyname:", modelError);
      return NextResponse.json(
        { error: "Failed to fetch model keyname" },
        { status: 500 }
      );
    }*/

    // for assistants api use gpt-4o
    // const modelKeyname = DefaultGPTAssistantsModel;

    // if (promptData?.key_name === "openai_glossary_prompt")
    //   await updateGlossaryAssistant(supabase, prompt_text, modelKeyname);

    // if (promptData?.key_name === "openai_style_guide_prompt") {
    //   await updateStyleGuideAssistant(supabase, prompt_text, modelKeyname);
    // }

    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    console.error("Unexpected error:", err);
    return NextResponse.json(
      { error: "Something went wrong" },
      { status: 500 }
    );
  }
}
