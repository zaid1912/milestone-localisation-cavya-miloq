import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import sgMail from "@sendgrid/mail";

// Initialize SendGrid
sgMail.setApiKey(process.env.SENDGRID_API_KEY!);

export async function POST(request: NextRequest) {
  try {
    const { token, email } = await request.json();

    if (!token || !email) {
      return NextResponse.json(
        { error: "Token and email are required" },
        { status: 400 },
      );
    }

    const supabase = await createClient();

    // Check if token exists and is not already confirmed
    const { data: confirmationData, error: confirmationError } = await supabase
      .from("email_confirmations")
      .select("*")
      .eq("token", token)
      .eq("email", email)
      .single();

    if (confirmationError || !confirmationData) {
      return NextResponse.json(
        { error: "Invalid confirmation token" },
        { status: 400 },
      );
    }

    const isAlreadyConfirmed = Boolean(confirmationData.confirmed_at);
    const isExpired = new Date(confirmationData.expires_at) < new Date();

    // Reject only a FRESH token that has expired. An already-confirmed token is
    // still honored so we can backfill email_confirmed for accounts that were
    // confirmed before this flag was actually being written.
    if (!isAlreadyConfirmed && isExpired) {
      return NextResponse.json(
        { error: "Confirmation token has expired" },
        { status: 400 },
      );
    }

    // Mark the user confirmed — this is the flag login enforcement reads.
    const admin = createAdminClient();
    await admin.auth.admin.updateUserById(confirmationData.user_id, {
      email_confirm: true,
    });
    await admin
      .from("user_meta")
      .update({ email_confirmed: true })
      .eq("id", confirmationData.user_id);

    if (isAlreadyConfirmed) {
      return NextResponse.json({
        success: true,
        message: "Email already confirmed",
        alreadyConfirmed: true,
      });
    }

    const { error: updateError } = await supabase
      .from("email_confirmations")
      .update({ confirmed_at: new Date().toISOString() })
      .eq("token", token)
      .eq("email", email);

    if (updateError) {
      console.error("Failed to update confirmation status:", updateError);
      throw new Error("Failed to update confirmation status");
    }

    // Send welcome email
    const welcomeEmailSent = await sendWelcomeEmail(email);

    if (!welcomeEmailSent) {
      console.error("Failed to send welcome email to:", email);
    }

    return NextResponse.json({
      success: true,
      message: "Email confirmed successfully",
      welcomeEmailSent,
    });
  } catch (error) {
    console.error("Email confirmation error:", error);
    return NextResponse.json(
      { error: "Failed to confirm email" },
      { status: 500 },
    );
  }
}

async function sendWelcomeEmail(email: string): Promise<boolean> {
  try {
    const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Cavya AI Email Templates</title>
        <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600&family=Manrope:wght@400;500&display=swap" rel="stylesheet">
        <style>
            body {
                font-family: Arial, sans-serif;
                background: #f5f5f5;
                margin: 0;
                padding: 20px;
            }
            .email-container {
                max-width: 600px;
                margin: 0 auto 40px auto;
                background: white;
                border-radius: 8px;
                overflow: hidden;
                box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            }
            .email-header {
                background: #F9C22E;
                padding: 30px 40px;
                text-align: center;
            }
            .logo {
                width: 120px;
                height: auto;
            }
            .email-body {
                padding: 40px;
                font-family: 'Manrope', Arial, sans-serif;
            }
            .email-title {
                font-family: 'Poppins', Arial, sans-serif;
                font-size: 24px;
                font-weight: 600;
                color: #333556;
                margin: 0 0 20px 0;
            }
            .email-text {
                font-size: 16px;
                line-height: 1.6;
                color: #333556;
                margin: 0 0 25px 0;
            }
            .email-button {
                display: inline-block;
                background: #32746D;
                color: white !important;
                text-decoration: none;
                padding: 14px 30px;
                border-radius: 6px;
                font-family: 'Manrope', Arial, sans-serif;
                font-weight: 500;
                font-size: 16px;
                margin: 10px 0 25px 0;
            }
            .email-footer {
                background: #FFFDED;
                padding: 30px 40px;
                text-align: center;
                font-size: 14px;
                color: #333556;
                font-family: 'Manrope', Arial, sans-serif;
            }
        </style>
    </head>
    <body>
    <div class="email-container">
        <div class="email-header">
            <img src="https://app.cavya.ai/cavya-ai-cropped-bgremoved.png" width="150" border='0' alt='cavya-ai-cropped-bgremoved'/>
        </div>
        <div class="email-body">
            <h2 class="email-title">Welcome to Cavya.ai! 🎉</h2>
            <p class="email-text">Hi there!</p>
            <p class="email-text">Your account is now active and you've got <strong>10 free credits</strong> to get started. Create glossaries and style guides in seconds!</p>
            <p class="email-text"><strong>What you can do:</strong></p>
            <p class="email-text">• Extract key terms with our Glossary tool<br>
            • Generate professional Style Guides<br>
            • Support for 120+ languages<br>
            • Your data stays secure and private</p>
            <a href="https://app.cavya.ai" class="email-button">Start Creating</a>
            <p class="email-text">Need help? Just reply to this email - we're here to help!</p>
        </div>
        <div class="email-footer">
            <p>Thanks for choosing Cavya.ai<br>
            Smart Tools, Built for Translation Teams</p>
        </div>
    </div>
    </body>
    </html>
    `;

    const text = `
Welcome to Cavya.ai!

Hi there!

Your account is now active and you've got 10 free credits to get started.

What you can do:
• Extract key terms with our Glossary tool
• Generate professional Style Guides
• Support for 120+ languages
• Your data stays secure and private

Start creating at: https://app.cavya.ai

Need help? Just reply to this email - we're here to help!

Thanks for choosing Cavya.ai
Smart Tools, Built for Translation Teams
    `;

    const msg = {
      to: email,
      from: process.env.SENDGRID_FROM_EMAIL!,
      subject: "Welcome to Cavya.ai! 🎉",
      html,
      text,
    };

    await sgMail.send(msg);
    console.log("Welcome email sent to:", email);
    return true;
  } catch (error) {
    console.error("SendGrid error:", error);
    return false;
  }
}
