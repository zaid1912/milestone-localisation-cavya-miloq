import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export async function POST(request: NextRequest) {
  try {
    const { user_id, analyser_id, rating, feedback } = await request.json();

    // Validate inputs
    if (!user_id || !analyser_id || rating === undefined) {
      return NextResponse.json(
        { error: "Missing required fields: user_id, analyser_id, and rating are required" },
        { status: 400 }
      );
    }

    if (rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: "Rating must be between 1 and 5" },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Insert feedback into analyser_feedback table
    const { data, error } = await supabase
      .from("analyser_feedback")
      .insert([
        {
          user_id,
          analyser_id,
          rating,
          feedback: feedback || null, // feedback is optional
        },
      ])
      .select();

    if (error) {
      console.error("Error inserting analyser feedback:", error);
      return NextResponse.json(
        { error: "Failed to save feedback" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      data: data[0],
      message: "Feedback saved successfully"
    });

  } catch (error) {
    console.error("Error in analyser feedback endpoint:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Internal server error",
      },
      { status: 500 }
    );
  }
}