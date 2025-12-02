// File: /app/api/stripe/get-session/route.ts
import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";

// Initialize Stripe with your secret key
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const session_id = searchParams.get("session_id");

  if (!session_id) {
    return NextResponse.json(
      { message: "Missing session_id parameter" },
      { status: 400 }
    );
  }

  try {
    // Retrieve session information
    const session = await stripe.checkout.sessions.retrieve(session_id);

    // Return limited session data for security
    return NextResponse.json({
      id: session.id,
      customer: session.customer,
      payment_status: session.payment_status,
      amount_total: session.amount_total,
      metadata: session.metadata,
    });
  } catch (error) {
    console.error("Error retrieving session:", error);
    return NextResponse.json(
      {
        message: "Error retrieving session",
        error: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
