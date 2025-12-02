import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";
import { NextRequest } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { style_guide_id, rating, feedback } = await req.json();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const user_id = user?.id;
    if (!user_id) {
      return NextResponse.json(
        { error: "User ID is required" },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("style_guide_feedback")
      .insert([
        {
          user_id,
          style_guide_id,
          rating,
          feedback,
        },
      ])
      .select();

    if (error) {
      console.error("Database insertion error:", error);
      return NextResponse.json(
        { error: "Failed to save feedback to database" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        data,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Unexpected error:", err);
    return NextResponse.json(
      { error: "Something went wrong" },
      { status: 500 }
    );
  }
}
