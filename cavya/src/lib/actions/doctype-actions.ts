import { createAdminClient } from "@/utils/supabase/admin";

export async function getDocDescriptionByValue(value: string): Promise<string> {
  if (!value) {
    console.error("Error: Missing document value parameter");
    throw new Error("Missing document value parameter");
  }

  try {
    const supabaseAdmin = createAdminClient();

    // Fetch the style guide
    const { data, error } = await supabaseAdmin
      .from("glossary_doc_types")
      .select("description")
      .eq("value", value)
      .single();

    if (error) {
      console.error("Error fetching document description:", error.message);
      throw new Error(`Failed to fetch document description: ${error.message}`);
    }

    if (!data || !data.description) {
      console.warn(`No document description found for value: ${value}`);
      throw new Error(`No document description found for value: ${value}`);
    }

    return data.description;
  } catch (error) {
    // Handle any unexpected errors during the process
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(
      "Unexpected error in getDocDescriptionByValue:",
      errorMessage
    );
    throw new Error(
      `Unexpected error when fetching document description: ${errorMessage}`
    );
  }
}
export async function getAllDocDescriptions(): Promise<string> {
  try {
    const supabaseAdmin = createAdminClient();

    // Fetch all document descriptions
    const { data, error } = await supabaseAdmin
      .from("glossary_doc_types")
      .select("description")
      .order("display_label");

    if (error) {
      console.error("Error fetching document descriptions:", error.message);
      throw new Error(
        `Failed to fetch document descriptions: ${error.message}`
      );
    }

    if (!data || data.length === 0) {
      console.warn("No document descriptions found");
      throw new Error("No document descriptions found");
    }

    // Filter out any null descriptions and join the rest with separator
    const descriptions = data
      .filter((item) => item.description) // Remove any null descriptions
      .map((item) => item.description)
      .join("\n-----\n");

    return descriptions;
  } catch (error) {
    // Handle any unexpected errors during the process
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("Unexpected error in getAllDocDescriptions:", errorMessage);
    throw new Error(
      `Unexpected error when fetching document descriptions: ${errorMessage}`
    );
  }
}
