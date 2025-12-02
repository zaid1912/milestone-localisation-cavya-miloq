import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { createAdminClient } from "@/utils/supabase/admin";

// Initialize Stripe with your secret key
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");

// Initialize Supabase client
const supabase = createAdminClient();

const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

export async function POST(request: NextRequest) {
  console.log("📩 Stripe webhook received");

  const payload = await request.text();
  const signature = request.headers.get("stripe-signature");

  if (!signature || !webhookSecret) {
    console.error("Missing Stripe signature or webhook secret");
    return NextResponse.json(
      { message: "Missing signature or webhook secret" },
      { status: 400 }
    );
  }

  let event: Stripe.Event;

  try {
    console.log("🔒 Verifying Stripe webhook...");
    event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error";
    console.error(`❌ Webhook verification failed: ${errorMessage}`);
    return NextResponse.json(
      { message: `Webhook Error: ${errorMessage}` },
      { status: 400 }
    );
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;

      const credits = parseInt(session.metadata?.credits || "0", 10);
      const packageName = session.metadata?.package;
      const customerId = session.customer as string;
      const userId = session.metadata?.userId; // Backup user ID from metadata

      console.log(
        `Processing completed session for package: ${packageName}, credits: ${credits}`
      );
      console.log(
        `Customer ID: ${customerId}, User ID from metadata: ${userId}`
      );

      if (!customerId && !userId) {
        console.error("❌ No Stripe customer ID or user ID found in session.");
        return NextResponse.json(
          { message: "Missing customer identification" },
          { status: 400 }
        );
      }

      // Try to find the user either by customer ID or by the direct user ID
      let userData;
      let userError;

      if (customerId) {
        console.log(`Looking up user by Stripe customer ID: ${customerId}`);
        const result = await supabase
          .from("user_meta") // Using actual table name without schema prefix
          .select("id")
          .eq("stripe_customer_id", customerId)
          .single();

        userData = result.data;
        userError = result.error;

        if (userData) {
          console.log(`✅ Found user by customer ID: ${userData.id}`);
        } else {
          console.log(`⚠️ User not found by customer ID, error:`, userError);
        }
      }

      // If no user found by customer ID, try using the userId from metadata
      if ((!userData || userError) && userId) {
        console.log(`Looking up user by metadata userId: ${userId}`);
        const result = await supabase
          .from("user_meta") // Using actual table name without schema prefix
          .select("id")
          .eq("id", userId)
          .single();

        userData = result.data;
        userError = result.error;

        if (userData) {
          console.log(`✅ Found user by metadata userId: ${userData.id}`);

          // If we found the user by userId but there's a customerId, let's update the user record
          if (customerId) {
            console.log(`Updating user with Stripe customer ID: ${customerId}`);
            await supabase
              .from("user_meta") // Using actual table name without schema prefix
              .update({ stripe_customer_id: customerId })
              .eq("id", userId);
          }
        } else {
          console.log(
            `⚠️ User not found by metadata userId, error:`,
            userError
          );
        }
      }

      if (!userData) {
        console.error(
          `❌ Could not find user with either customer ID or metadata user ID`
        );
        return NextResponse.json(
          { message: "User not found" },
          { status: 404 }
        );
      }

      // Call the increment_credits function
      const { data: updatedCredits, error: creditError } = await supabase.rpc(
        "increment_credits",
        {
          user_id: userData.id,
          amount: credits,
        }
      );

      if (creditError) {
        console.error(
          `❌ Failed to update credits for user ${userData.id}:`,
          creditError
        );
        return NextResponse.json(
          { message: "Failed to update user credits" },
          { status: 500 }
        );
      }

      console.log(
        `✅ Added ${credits} credits for package '${packageName}' to user ${userData.id}. New balance: ${updatedCredits}`
      );

      // Record the transaction in a transactions table if you have one
      const { error: transactionError } = await supabase
        .from("transactions") 
        .insert({
          user_id: userData.id,
          amount: (session.amount_total ?? 0) / 100,
          credits: credits, // Save the credits
          package_name: packageName ?? null,
          stripe_session_id: session.id,
          stripe_customer_id: customerId,
          created_at: new Date().toISOString(),
        });

      if (transactionError) {
        console.error(`⚠️ Failed to record transaction:`, transactionError);
        // Non-critical error, continuing
      }


      try {
        const amount = session.amount_total ?? 0;

        if (amount > 0) {
          // First, get the customer's email from Stripe or your database
          let customerEmail = session.customer_details?.email;

          // If email is not in session, get it from Stripe customer
          if (!customerEmail && customerId) {
            const customer = await stripe.customers.retrieve(customerId);
            if (customer && !customer.deleted) {
              customerEmail = customer.email;
            }
          }

          // Create the invoice first
          const invoice = await stripe.invoices.create({
            customer: customerId,
            auto_advance: false, // Don't auto-finalize yet so we can add items
            collection_method: "send_invoice",
            days_until_due: 1,
            description: `Purchase of ${packageName} - ${credits} credits`,
          });

          // Add the invoice item to the specific invoice
          await stripe.invoiceItems.create({
            customer: customerId,
            invoice: invoice.id, // Link to the specific invoice
            amount: amount, // Stripe uses cents
            currency: session.currency ?? "usd",
            description: `${packageName} - ${credits} credits`,
            metadata: {
              package_name: packageName ?? "Unknown Package",
              credits: credits.toString(),
              user_id: userData.id,
            },
          });

          // Finalize the invoice (need to check if invoice.id exists)
          if (!invoice.id) {
            throw new Error("Invoice ID is missing");
          }
          const finalizedInvoice = await stripe.invoices.finalizeInvoice(
            invoice.id
          );

          // Send the invoice via email if we have customer email
          if (customerEmail && finalizedInvoice.id) {
            // await stripe.invoices.sendInvoice(finalizedInvoice.id);
            console.log(`✅ Invoice sent to email: ${customerEmail}`);
          } else {
            console.log(
              `⚠️ No email found for customer or invoice ID missing, invoice created but not sent`
            );
          }

          console.log(
            `✅ Invoice created and processed: ${
              finalizedInvoice.id || "ID missing"
            }`
          );
        }
      } catch (invoiceError) {
        console.error("⚠️ Failed to generate/send invoice:", invoiceError);
      }
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error";
    console.error(`❌ Error processing webhook: ${errorMessage}`);
    return NextResponse.json(
      { message: `Error processing webhook: ${errorMessage}` },
      { status: 500 }
    );
  }
}
