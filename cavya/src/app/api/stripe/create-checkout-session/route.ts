import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");

interface CheckoutSessionRequestBody {
  packageName: string;
  amount: number;
  credits: number;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    // Get the authenticated user using your supabase client
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    const adminSupabase = createAdminClient();

    if (authError || !user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    // Parse request body
    const body: CheckoutSessionRequestBody = await req.json();
    const { packageName, amount, credits } = body;

    // Get or create Stripe customer ID for the use
    const { data: userData, error: adminUserError } = await adminSupabase
      .from("user_meta") // Using auth.users schema
      .select("stripe_customer_id")
      .eq("id", user.id)
      .single();

    if (adminUserError && adminUserError.code !== "PGRST116") {
      console.error("Error fetching user:", adminUserError);
      return NextResponse.json(
        { message: "Error fetching user" },
        { status: 500 }
      );
    }

    let customerId = userData?.stripe_customer_id;

    // If user doesn't have a Stripe customer ID yet, create one
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: {
          userId: user.id,
        },
      });

      // Save the Stripe customer ID to the user record
      const { error: updateError } = await adminSupabase
        .from("user_meta") // Using auth.users schema
        .update({ stripe_customer_id: customer.id })
        .eq("id", user.id);

      if (updateError) {
        console.error(
          "Error updating user with Stripe customer ID:",
          updateError
        );
      }

      customerId = customer.id;
    }

    // Create a Checkout Session with the customer ID
    const checkoutSession = await stripe.checkout.sessions.create({
      customer: customerId, // This is the key addition!
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: packageName,
              description: `${credits} Credits`,
            },
            unit_amount: amount, // Amount in cents
          },
          quantity: 1,
        },
      ],
      mode: "payment",
      success_url: `${process.env.NEXT_PUBLIC_SITE_URL}/payment-success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.NEXT_PUBLIC_SITE_URL}/pricing`,
      metadata: {
        credits: credits.toString(),
        package: packageName,
        userId: user.id, // Adding user ID as backup
      },
    });

    // Return the session ID
    return NextResponse.json({ id: checkoutSession.id });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (error: any) {
    console.error("Error creating checkout session:", error);
    return NextResponse.json(
      { message: "Error creating checkout session", error: error.message },
      { status: 500 }
    );
  }
}
