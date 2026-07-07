import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { NextRequest, NextResponse } from "next/server";
import { withAdminAuth } from "@/utils/auth";
import { validateModelKeyname } from "@/lib/validateModel";

export async function GET(request: NextRequest) {
  return withAdminAuth(request, async () => {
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
          { status: 500 },
        );
      }

      return NextResponse.json(data);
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
      const body = await request.json();
      const {
        provider_id,
        keyname,
        label,
        temperature,
        temperature_glossary,
        temperature_analyser,
      } = body;

      if (!provider_id || !keyname || !label) {
        return NextResponse.json(
          { error: "provider_id, keyname, and label are required" },
          { status: 400 },
        );
      }

      const validation = await validateModelKeyname(provider_id, keyname);
      if (!validation.valid) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }

      const adminClient = createAdminClient();
      const { data, error } = await adminClient
        .from("ai_model")
        .insert([
          {
            provider_id,
            keyname,
            label,
            is_active: true,
            is_primary: false,
            is_fallback: false,
            temperature: temperature ?? 0.7,
            temperature_glossary: temperature_glossary ?? 1,
            temperature_analyser: temperature_analyser ?? 0.1,
          },
        ])
        .select()
        .single();

      if (error) {
        // Only the (provider_id, keyname) unique constraint means "this
        // model is already configured" — ai_model has other unique
        // constraints (e.g. the id primary key) whose 23505 doesn't mean
        // that at all. Checking the constraint name avoids telling an
        // admin "already configured" when the real cause is unrelated
        // (e.g. an out-of-sync id sequence colliding on the primary key).
        if (
          error.code === "23505" &&
          error.message?.includes("ai_model_provider_id_keyname_key")
        ) {
          return NextResponse.json(
            { error: "This model is already configured for this provider." },
            { status: 409 },
          );
        }
        console.error("Error inserting ai_model row:", error);
        return NextResponse.json(
          { error: "Failed to save the new model" },
          { status: 500 },
        );
      }

      return NextResponse.json({ model: data }, { status: 201 });
    } catch (error) {
      console.error("Unexpected error adding AI model:", error);
      return NextResponse.json(
        { error: "An unexpected error occurred" },
        { status: 500 },
      );
    }
  });
}
