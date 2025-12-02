// lib/sendgrid.ts
import sgMail from "@sendgrid/mail";

sgMail.setApiKey(process.env.SENDGRID_API_KEY!);

export interface EmailTemplate {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export async function sendEmail({ to, subject, html, text }: EmailTemplate) {
  try {
    const msg = {
      to,
      from: process.env.SENDGRID_FROM_EMAIL!,
      subject,
      html,
      text,
    };

    await sgMail.send(msg);
    return { success: true };
  } catch (error) {
    console.error("SendGrid error:", error);
    return { success: false, error: "Failed to send email" };
  }
}

export function generateConfirmationEmail(email: string, token: string) {
  const confirmUrl = `${
    process.env.NEXT_PUBLIC_SITE_URL
  }/confirm-email?token=${token}&email=${encodeURIComponent(email)}`;

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Confirm Your Email - Cavya AI</title>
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
                <img src="https://app.cavya.ai/cavya-ai-cropped-bgremoved.png" width="120" border='0' alt='cavya-ai-cropped-bgremoved'/>
            </div>
            <div class="email-body">
                <h2 class="email-title">Confirm your email address</h2>
                <p class="email-text">Hi there!</p>
                <p class="email-text">Welcome to Cavya.ai! Please confirm your email address to get started with your free credits and begin creating glossaries and style guides.</p>
                <div style="text-align: center;">
                    <a href="${confirmUrl}" class="email-button">Confirm and Log In</a>
                </div>
                <p class="email-text">If the button doesn't work, you can copy and paste this link into your browser:</p>
                <p class="email-text" style="word-break: break-word; color: #32746D;">${confirmUrl}</p>
                <p class="email-text">If you didn't create an account with Cavya.ai, you can safely ignore this email.</p>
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
Welcome to Cavya AI!

Hi there,

Please confirm your email address to get started with your free credits and begin creating glossaries and style guides.

Click the link below to confirm and log in:
${confirmUrl}

If you didn't create an account with Cavya.ai, you can safely ignore this email.

Thanks for choosing Cavya.ai
Smart Tools, Built for Translation Teams
  `;

  return { html, text };
}
