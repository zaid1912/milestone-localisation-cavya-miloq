"use server";

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { getIp } from "@/utils/getIps";
import { isSignupBlocked } from "@/utils/signupBlocklist";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const returnTo = requestUrl.searchParams.get("returnTo");

  if (!code) {
    return NextResponse.redirect(
      new URL(
        `/login?error=Something went wrong with the authentication`,
        requestUrl,
      ),
    );
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    console.error("Error exchanging code for session:", error);
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(error.message)}`, requestUrl),
    );
  }

  // ✅ Get the authenticated user
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user?.id) {
    console.error("Error fetching user:", userError?.message);
    return NextResponse.redirect(
      new URL(`/login?error=Failed to fetch user`, requestUrl),
    );
  }

  // ✅ Extract IP from the request
  const ip = getIp(request);

  // Silently deny known abusers via Google: end session, bounce to login.
  if (isSignupBlocked({ email: user.email, ip })) {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/", requestUrl));
  }

  try {
    const admin = createAdminClient();

    // Check if user_meta record exists, if not create it
    const { data: existingMeta } = await admin
      .from("user_meta")
      .select("id")
      .eq("id", user.id)
      .single();

    if (!existingMeta) {
      // Create user_meta record for Google OAuth users
      const { error: insertError } = await admin.from("user_meta").insert({
        id: user.id,
        last_login_ip: ip,
        email_opt_in: false,
        email_confirmed: true, // Google OAuth users are pre-confirmed
        user_role_label: null,
      });

      if (insertError) {
        console.error("Error creating user_meta record:", insertError.message);
      }
    } else {
      // Update existing record
      const { error: updateError } = await admin
        .from("user_meta")
        .update({ last_login_ip: ip })
        .eq("id", user.id);

      if (updateError) {
        console.error("Error saving IP address:", updateError.message);
      }
    }
  } catch (err) {
    console.error("Unexpected error saving IP:", err);
  }

  // Redirect to the intended destination or welcome page
  const redirectUrl =
    returnTo && returnTo !== "/welcome" ? returnTo : "/welcome";
  return NextResponse.redirect(new URL(redirectUrl, requestUrl));
}
