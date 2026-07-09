import { createAdminClient } from "@/utils/supabase/admin";
import { NextRequest, NextResponse } from "next/server";
import { withAdminAuth } from "@/utils/auth";

// Deactivates a model (is_active = false) rather than deleting it — the row
// (and its usage history, referenced elsewhere by keyname as plain text, not
// FK) stays intact; every read path already filters on is_active, so a
// deactivated model simply stops showing up as selectable.
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  return withAdminAuth(request, async () => {
    try {
      const { id } = await context.params;
      const modelId = Number(id);
      if (!Number.isInteger(modelId)) {
        return NextResponse.json(
          { error: "Invalid model id" },
          { status: 400 },
        );
      }

      const adminClient = createAdminClient();
      const { data: model, error: fetchError } = await adminClient
        .from("ai_model")
        .select("is_primary, is_fallback")
        .eq("id", modelId)
        .single();

      if (fetchError || !model) {
        return NextResponse.json({ error: "Model not found" }, { status: 404 });
      }

      if (model.is_primary) {
        return NextResponse.json(
          {
            error:
              "This model is currently set as primary — choose a different primary model before deactivating it.",
          },
          { status: 400 },
        );
      }

      if (model.is_fallback) {
        return NextResponse.json(
          {
            error:
              "This model is currently set as the fallback — choose a different fallback (or clear it) before deactivating it.",
          },
          { status: 400 },
        );
      }

      const { error: updateError } = await adminClient
        .from("ai_model")
        .update({ is_active: false })
        .eq("id", modelId);

      if (updateError) {
        console.error("Error deactivating ai_model row:", updateError);
        return NextResponse.json(
          { error: "Failed to deactivate the model" },
          { status: 500 },
        );
      }

      return NextResponse.json({ success: true });
    } catch (error) {
      console.error("Unexpected error deactivating AI model:", error);
      return NextResponse.json(
        { error: "An unexpected error occurred" },
        { status: 500 },
      );
    }
  });
}
