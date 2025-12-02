import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    // Initialize the Supabase client with cookies
    const supabase = await createClient();

    // Get the user from the session
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    // Handle authentication errors
    if (authError || !user) {
      console.error("Authentication error:", authError);
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    const userId = user.id;

    // Query the user_meta table to get the user's credits
    const { data, error } = await supabase
      .from("user_meta")
      .select("credits")
      .eq("id", userId)
      .maybeSingle();

    // Handle database query errors
    if (error) {
      console.error("Error fetching user credits:", error);
      return NextResponse.json(
        { error: "Failed to fetch credits" },
        { status: 500 }
      );
    }

    // Return the credits data
    return NextResponse.json({ credits: data?.credits || 0 });
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}
