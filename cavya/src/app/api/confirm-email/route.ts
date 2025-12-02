// app/api/confirm-email/route.ts
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");
  const email = searchParams.get("email");

  if (!token || !email) {
    return NextResponse.redirect(
      new URL("/login?error=invalid-confirmation-link", request.url)
    );
  }

  try {
    const supabase = await createAdminClient();

    // Find the confirmation token
    const { data: confirmation, error: findError } = await supabase
      .from("email_confirmations")
      .select("*")
      .eq("token", token)
      .eq("email", email)
      .single();

    if (findError || !confirmation) {
      return NextResponse.redirect(
        new URL("/login?error=invalid-confirmation-link", request.url)
      );
    }

    // Check if token has expired
    if (new Date() > new Date(confirmation.expires_at)) {
      return NextResponse.redirect(
        new URL("/login?error=confirmation-link-expired", request.url)
      );
    }

    // Check if already confirmed
    if (confirmation.confirmed_at) {
      return NextResponse.redirect(
        new URL("/login?message=email-already-confirmed", request.url)
      );
    }

    // Update the user's email_confirmed status in Supabase Auth
    const { error: updateAuthError } = await supabase.auth.admin.updateUserById(
      confirmation.user_id,
      { email_confirm: true }
    );

    if (updateAuthError) {
      console.error("Failed to confirm user in auth:", updateAuthError);
      return NextResponse.redirect(
        new URL("/login?error=confirmation-failed", request.url)
      );
    }

    // Update user_meta table
    const { error: updateMetaError } = await supabase
      .from("user_meta")
      .update({ email_confirmed: true })
      .eq("id", confirmation.user_id);

    if (updateMetaError) {
      console.error("Failed to update user meta:", updateMetaError);
    }

    // Mark confirmation as complete
    const { error: confirmError } = await supabase
      .from("email_confirmations")
      .update({ confirmed_at: new Date().toISOString() })
      .eq("id", confirmation.id);

    if (confirmError) {
      console.error("Failed to mark confirmation as complete:", confirmError);
    }

    // Redirect to login with success message
    return NextResponse.redirect(
      new URL("/login?message=email-confirmed", request.url)
    );
  } catch (error) {
    console.error("Email confirmation error:", error);
    return NextResponse.redirect(
      new URL("/login?error=confirmation-failed", request.url)
    );
  }
}
