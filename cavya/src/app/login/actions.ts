"use server";

import { createAdminClient } from "@/utils/supabase/admin";
import { sendEmail, generateConfirmationEmail } from "@/lib/sendgrid";
import { randomBytes } from "crypto";
import sgMail from "@sendgrid/mail";
import { nanoid } from "nanoid";
import { RESET_PASSWORD_EMAIL_HTML } from "@/utils/constants";
import { isEmailBlocked } from "@/utils/signupBlocklist";
import { isAwaitingEmailConfirmation } from "@/utils/emailConfirmation";

sgMail.setApiKey(process.env.SENDGRID_API_KEY!);

import { createClient } from "@/utils/supabase/server";

export async function login(formData: FormData) {
  const supabase = await createClient();

  const data = {
    email: formData.get("email") as string,
    password: formData.get("password") as string,
  };

  const { data: authData, error } =
    await supabase.auth.signInWithPassword(data);

  if (error) {
    return { error: error.message }; // Return error instead of redirecting
  }

  // Block sign-in until the email is confirmed. Existing users were
  // grandfathered to confirmed, so this only stops new unconfirmed signups.
  const userId = authData.user?.id;
  if (userId && (await isAwaitingEmailConfirmation(userId))) {
    await supabase.auth.signOut();
    return {
      error:
        "Please confirm your email address first — check your inbox for the confirmation link.",
    };
  }

  return { success: true };
}

export async function signup(formData: FormData) {
  const supabase = await createAdminClient();

  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const firstName = formData.get("firstName") as string;
  const lastName = formData.get("lastName") as string;
  const marketingOptIn = formData.get("marketingOptIn") === "true";
  const userRoleLabel = formData.get("userRoleLabel") as string;

  try {
    // Silently deny known abusers: fake the success response, create nothing.
    if (isEmailBlocked(email)) {
      return {
        success: true,
        message: "Check your email to confirm your account.",
      };
    }

    // Create user with email confirmation disabled
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          first_name: firstName,
          last_name: lastName,
        },
        emailRedirectTo: undefined, // Disable Supabase email confirmation
      },
    });

    if (authError) {
      if (authError.message.includes("Password should contain")) {
        console.error("Password error:", authError.message);
        return {
          error:
            "Password must include at least one lowercase letter, uppercase letter, number, and special character.",
        };
      }

      if (authError.message.includes("User already registered")) {
        return { error: "An account with this email already exists." };
      }

      return {
        error: authError.message,
      };
    }

    const userId = authData.user?.id;

    if (userId) {
      // Generate confirmation token
      const confirmationToken = randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

      // Store confirmation token in database
      const { error: tokenError } = await supabase
        .from("email_confirmations")
        .insert({
          user_id: userId,
          email: email,
          token: confirmationToken,
          expires_at: expiresAt.toISOString(),
          created_at: new Date().toISOString(),
        });

      if (tokenError) {
        console.error("Token storage error:", tokenError);
        return { error: "Failed to create confirmation token" };
      }

      // Update user_meta table
      await new Promise((resolve) => setTimeout(resolve, 300));
      const { error: updateError } = await supabase
        .from("user_meta")
        .update({
          email_opt_in: marketingOptIn,
          email_confirmed: false, // Track confirmation status
          user_role_label: userRoleLabel || null,
        })
        .eq("id", userId);

      if (updateError) {
        console.error("User meta update error:", updateError);
        return {
          error: `User created but failed to update marketing opt-in: ${updateError.message}`,
        };
      }

      // Send confirmation email via SendGrid
      const { html, text } = generateConfirmationEmail(
        email,
        confirmationToken,
      );
      const emailResult = await sendEmail({
        to: email,
        subject: "Confirm Your Email Address - Cavya AI",
        html,
        text,
      });

      if (!emailResult.success) {
        console.error("Failed to send confirmation email");
        return {
          error: "Account created but failed to send confirmation email",
        };
      }
    }

    return {
      success: true,
      message: "Check your email to confirm your account.",
    };
  } catch (error) {
    console.error("Signup error:", error);
    return {
      error: "An unexpected error occurred during signup",
    };
  }
}

export async function signInWithGoogle(returnTo?: string | null) {
  const supabase = await createClient();

  const origin = process.env.NEXT_PUBLIC_SITE_URL || "";
  let redirectTo = `${origin}/auth/callback`;

  // Add returnTo parameter to callback URL if provided
  if (returnTo) {
    redirectTo += `?returnTo=${encodeURIComponent(returnTo)}`;
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      // scopes: 'email profile',
    },
  });

  if (error) {
    console.error("OAuth error:", error);
    return { error: error.message };
  }

  return { url: data.url };
}

export async function resetPassword(formData: FormData) {
  const email = formData.get("email") as string;

  if (!email) {
    return { error: "Email is required" };
  }

  const supabase = await createClient();

  try {
    // Generate a secure reset token
    const resetToken = nanoid(32);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours from now

    // Store the reset token in your database (we'll validate user exists during password update)
    const { error: tokenError } = await supabase
      .from("password_reset_tokens")
      .insert({
        email: email,
        token: resetToken,
        expires_at: expiresAt.toISOString(),
        used: false,
      });

    if (tokenError) {
      console.error("Error storing reset token:", tokenError);
      return { error: "Failed to initiate password reset" };
    }

    // Create the reset link
    const resetLink = `${process.env.NEXT_PUBLIC_SITE_URL}/reset-password?token=${resetToken}`;

    // Send email using SendGrid (always send, don't reveal if user exists)
    const msg = {
      to: email,
      from: process.env.SENDGRID_FROM_EMAIL!,
      subject: "Reset Your Password",
      html: RESET_PASSWORD_EMAIL_HTML(resetLink),
    };

    await sgMail.send(msg);

    return {
      success: true,
      message:
        "If an account with that email exists, we've sent a password reset link!",
    };
  } catch (error) {
    console.error("Password reset error:", error);
    return { error: "Failed to send password reset email" };
  }
}
