import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";

// Password validation function
function validatePassword(password: string): {
  isValid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push("Password must be at least 8 characters long");
  }

  if (!/[a-z]/.test(password)) {
    errors.push("Password must contain at least one lowercase letter");
  }

  if (!/[A-Z]/.test(password)) {
    errors.push("Password must contain at least one uppercase letter");
  }

  if (!/[0-9]/.test(password)) {
    errors.push("Password must contain at least one number");
  }

  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|<>?,.\/]/.test(password)) {
    errors.push(
      "Password must contain at least one symbol (!@#$%^&*()_+-=[]{};':\"\\|<>?,./)",
    );
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { token, password } = body;

    if (!token || !password) {
      return NextResponse.json(
        { error: "Token and password are required" },
        { status: 400 },
      );
    }

    // Validate password with detailed requirements
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.isValid) {
      return NextResponse.json(
        {
          error: "Password does not meet requirements",
          details: passwordValidation.errors,
        },
        { status: 400 },
      );
    }

    const supabase = await createAdminClient();

    // Validate the token first
    const { data: tokenData, error: tokenError } = await supabase
      .from("password_reset_tokens")
      .select("email, expires_at, used")
      .eq("token", token)
      .single();

    if (tokenError || !tokenData) {
      return NextResponse.json(
        { error: "Invalid reset token" },
        { status: 400 },
      );
    }

    // Check if token is expired
    if (new Date(tokenData.expires_at) < new Date()) {
      return NextResponse.json(
        { error: "Reset token has expired" },
        { status: 400 },
      );
    }

    // Check if token was already used
    if (tokenData.used) {
      return NextResponse.json(
        { error: "Reset token has already been used" },
        { status: 400 },
      );
    }

    let allUsers: { id: string; email?: string }[] = [];
    let page = 1;
    const perPage = 1000;

    while (true) {
      const {
        data: { users },
        error: usersError,
      } = await supabase.auth.admin.listUsers({
        page: page,
        perPage: perPage,
      });

      if (usersError) {
        console.error("Error fetching users:", usersError);
        return NextResponse.json(
          { error: "Failed to validate user" },
          { status: 500 },
        );
      }

      allUsers = allUsers.concat(users);

      if (users.length < perPage) {
        break;
      }
      page++;
    }

    const user = allUsers.find((u) => u.email === tokenData.email);

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 400 });
    }

    // Update the user's password using Supabase Admin API
    const { error: updateError } = await supabase.auth.admin.updateUserById(
      user.id,
      { password: password },
    );

    if (updateError) {
      return NextResponse.json(
        { error: "Failed to update password" },
        { status: 500 },
      );
    }

    // Mark the token as used
    const { error: markUsedError } = await supabase
      .from("password_reset_tokens")
      .update({ used: true, updated_at: new Date().toISOString() })
      .eq("token", token);

    if (markUsedError) {
      console.error("Error marking token as used:", markUsedError);
      // Don't fail the request for this, just log it
    }

    return NextResponse.json({
      success: true,
      message: "Password updated successfully",
    });
  } catch (error) {
    console.error("💥 Update password API error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Add a GET handler to test if the route is accessible
export async function GET() {
  console.log("🔍 GET request to update-password route");
  return NextResponse.json({ message: "Update password API route is working" });
}
