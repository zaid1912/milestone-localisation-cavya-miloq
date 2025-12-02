"use server";

import { createAdminClient } from "@/utils/supabase/admin";

export async function deductCreditsForStyleGuide(
  userId: string,
  styleGuideId: string,
  creditsToDeduct: number = 2
): Promise<{ success: boolean; message: string; remainingCredits?: number }> {
  try {
    // Create admin client to bypass RLS policies
    const adminClient = createAdminClient();

    // Start a transaction to ensure both operations succeed or fail together
    const { error: transactionError } = await adminClient.rpc(
      "deduct_credits_and_record_style_guide_usage",
      {
        p_user_id: userId,
        p_style_guide_id: styleGuideId,
        p_credits_to_deduct: creditsToDeduct,
      }
    );

    if (transactionError) {
      console.error("Transaction error:", transactionError);

      // Handle insufficient credits specifically
      if (transactionError.message.includes("insufficient credits")) {
        return {
          success: false,
          message:
            "You don't have enough credits to generate this style guide. Please purchase more credits.",
        };
      }

      return {
        success: false,
        message: "Failed to process credits. Please try again later.",
      };
    }

    // Get updated credit balance to return to the caller
    const { data: userData, error: userError } = await adminClient
      .from("user_meta")
      .select("credits")
      .eq("id", userId)
      .single();

    if (userError) {
      console.error("Error fetching updated credit balance:", userError);
    }

    return {
      success: true,
      message: `Successfully deducted ${creditsToDeduct} credit(s) for style guide generation.`,
      remainingCredits: userData?.credits,
    };
  } catch (error) {
    console.error("Error in deductCreditsForStyleGuide:", error);
    return {
      success: false,
      message: "An unexpected error occurred while processing credits.",
    };
  }
}

/**
 * Deducts credits from a user and records the usage in the credit history
 *
 * @param userId - The ID of the user
 * @param glossaryId - The ID of the generated glossary
 * @param creditsToDeduct - Number of credits to deduct (defaults to 1)
 * @returns Object containing success status and message
 */
export async function deductCreditsForGlossary(
  userId: string,
  glossaryId: string,
  creditsToDeduct: number = 1
): Promise<{ success: boolean; message: string; remainingCredits?: number }> {
  try {
    // Create admin client to bypass RLS policies
    const adminClient = createAdminClient();

    // Start a transaction to ensure both operations succeed or fail together
    const { error: transactionError } = await adminClient.rpc(
      "deduct_credits_and_record_usage",
      {
        p_user_id: userId,
        p_glossary_id: glossaryId,
        p_credits_to_deduct: creditsToDeduct,
      }
    );

    if (transactionError) {
      console.error("Transaction error:", transactionError);

      // Handle insufficient credits specifically
      if (transactionError.message.includes("insufficient credits")) {
        return {
          success: false,
          message:
            "You don't have enough credits to generate this glossary. Please purchase more credits.",
        };
      }

      return {
        success: false,
        message: "Failed to process credits. Please try again later.",
      };
    }

    // Get updated credit balance to return to the caller
    const { data: userData, error: userError } = await adminClient
      .from("user_meta")
      .select("credits")
      .eq("id", userId)
      .single();

    if (userError) {
      console.error("Error fetching updated credit balance:", userError);
    }

    return {
      success: true,
      message: `Successfully deducted ${creditsToDeduct} credit(s) for glossary generation.`,
      remainingCredits: userData?.credits,
    };
  } catch (error) {
    console.error("Error in deductCreditsForGlossary:", error);
    return {
      success: false,
      message: "An unexpected error occurred while processing credits.",
    };
  }
}

/**
 * Checks if a user has sufficient credits for glossary generation
 *
 * @param userId - The ID of the user
 * @param requiredCredits - Number of credits needed (defaults to 1)
 * @returns Object containing whether user has sufficient credits and current balance
 */
export async function checkUserCredits(
  userId: string,
  requiredCredits: number = 1
): Promise<{ hasEnoughCredits: boolean; currentCredits: number }> {
  try {
    // Use admin client to bypass RLS
    const adminClient = createAdminClient();

    const { data, error } = await adminClient
      .from("user_meta")
      .select("credits")
      .eq("id", userId)
      .single();

    if (error) {
      console.error("Error checking user credits:", error);
      return { hasEnoughCredits: false, currentCredits: 0 };
    }

    const currentCredits = data?.credits || 0;

    return {
      hasEnoughCredits: currentCredits >= requiredCredits,
      currentCredits,
    };
  } catch (error) {
    console.error("Error in checkUserCredits:", error);
    return { hasEnoughCredits: false, currentCredits: 0 };
  }
}
