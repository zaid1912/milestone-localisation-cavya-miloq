"use server";

import { createAdminClient } from "@/utils/supabase/admin";

export async function updateUserBooleanField(
  userId: string,
  field: "isAdmin" | "marketingEnabled",
  value: boolean
) {
  const supabase = createAdminClient();

  if (field === "isAdmin") {
    // Step 1: Fetch the correct role_id based on the boolean value
    const targetRole = value ? "superadmin" : "user";
    const { data: role, error: roleError } = await supabase
      .from("roles")
      .select("role_id")
      .eq("role_type", targetRole)
      .single();

    if (roleError || !role) {
      console.error("Error fetching role:", roleError);
      throw new Error("Failed to find role");
    }

    // Step 2: Update the user's role_id in the user_roles table
    const { error: updateError } = await supabase
      .from("user_roles")
      .update({ role_id: role.role_id })
      .eq("user_id", userId);

    if (updateError) {
      console.error("Error updating user role:", updateError);
      throw new Error("Failed to update user role");
    }
  } else if (field === "marketingEnabled") {
    const { error } = await supabase
      .from("user_meta")
      .update({ email_opt_in: value })
      .eq("id", userId);

    if (error) {
      console.error("Error updating marketing opt-in:", error);
      throw new Error("Failed to update user field");
    }
  }
}
