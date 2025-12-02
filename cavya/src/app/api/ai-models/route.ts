import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const supabase = await createClient();

    // Fetch all AI models from the ai_model table
    const { data, error } = await supabase
      .from("ai_model")
      .select("*")
      .eq("is_active", true)
      .order("is_primary", { ascending: false })
      .order("label");

    if (error) {
      console.error("Error fetching AI models:", error);
      return NextResponse.json(
        { error: "Failed to fetch AI models" },
        { status: 500 }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}
