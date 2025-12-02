import { NextRequest, NextResponse } from "next/server";
import { withAdminAuth } from "@/utils/auth";
import { createAdminClient } from "@/utils/supabase/admin";

interface DeleteUserRequest {
  userId: string;
}

export async function DELETE(request: NextRequest) {
  return withAdminAuth(request, async (req) => {
    try {
      const body: DeleteUserRequest = await req.json();
      const { userId } = body;

      if (!userId) {
        return NextResponse.json(
          { error: "User ID is required" },
          { status: 400 }
        );
      }

      const supabase = createAdminClient();

      // Verify the user exists before deletion
      const { data: userExists, error: userCheckError } = await supabase.auth.admin.getUserById(userId);
      
      if (userCheckError || !userExists.user) {
        return NextResponse.json(
          { error: "User not found" },
          { status: 404 }
        );
      }

      // Start a transaction by deleting in the correct order (child tables first)
      console.log(`Starting deletion process for user: ${userId}`);

      // 1. Delete feedback tables first (they reference parent tables)
      console.log("Deleting feedback data...");
      await supabase.from("analyser_feedback").delete().eq("user_id", userId);
      await supabase.from("glossary_feedback").delete().eq("user_id", userId);  
      await supabase.from("style_guide_feedback").delete().eq("user_id", userId);

      // 2. Delete revision tables
      console.log("Deleting revision data...");
      const { data: analysers } = await supabase.from("analysers").select("analyser_id").eq("user_id", userId);
      const { data: glossaries } = await supabase.from("glossaries").select("id").eq("user_id", userId);
      const { data: styleGuides } = await supabase.from("style_guides").select("style_guide_id").eq("user_id", userId);

      if (analysers && analysers.length > 0) {
        const analyserIds = analysers.map(a => a.analyser_id);
        await supabase.from("analyser_revisions").delete().in("analyser_id", analyserIds);
      }

      if (glossaries && glossaries.length > 0) {
        const glossaryIds = glossaries.map(g => g.id);
        await supabase.from("glossary_revisions").delete().in("glossary_id", glossaryIds);
      }

      if (styleGuides && styleGuides.length > 0) {
        const styleGuideIds = styleGuides.map(s => s.style_guide_id);
        await supabase.from("style_guide_revisions").delete().in("style_guide_id", styleGuideIds);
      }

      // 3. Delete file tables
      console.log("Deleting file data...");
      if (analysers && analysers.length > 0) {
        const analyserIds = analysers.map(a => a.analyser_id);
        await supabase.from("analyser_files").delete().in("analyser_id", analyserIds);
      }

      if (glossaries && glossaries.length > 0) {
        const glossaryIds = glossaries.map(g => g.id);
        await supabase.from("glossary_files").delete().in("glossary_id", glossaryIds);
      }

      if (styleGuides && styleGuides.length > 0) {
        const styleGuideIds = styleGuides.map(s => s.style_guide_id);
        await supabase.from("style_guide_files").delete().in("style_guide_id", styleGuideIds);
      }

      // 4. Delete main content tables
      console.log("Deleting main content data...");
      await supabase.from("analysers").delete().eq("user_id", userId);
      await supabase.from("glossaries").delete().eq("user_id", userId);
      await supabase.from("style_guides").delete().eq("user_id", userId);

      // 5. Delete usage and transaction data
      console.log("Deleting usage and transaction data...");
      await supabase.from("credit_usage_history").delete().eq("user_id", userId);
      await supabase.from("transactions").delete().eq("user_id", userId);

      // 6. Delete user roles
      console.log("Deleting user roles...");
      await supabase.from("user_roles").delete().eq("user_id", userId);

      // 7. Delete user metadata (this will also trigger any associated cleanup)
      console.log("Deleting user metadata...");
      await supabase.from("user_meta").delete().eq("id", userId);

      // 8. Finally, delete the user from auth.users (this is the main user record)
      console.log("Deleting user from auth.users...");
      const { error: deleteAuthError } = await supabase.auth.admin.deleteUser(userId);
      
      if (deleteAuthError) {
        console.error("Error deleting user from auth:", deleteAuthError);
        return NextResponse.json(
          { error: "Failed to delete user from authentication system" },
          { status: 500 }
        );
      }

      console.log(`Successfully deleted user: ${userId}`);

      return NextResponse.json(
        { 
          message: "User and all associated data deleted successfully",
          deletedUserId: userId 
        },
        { status: 200 }
      );

    } catch (error) {
      console.error("Error deleting user:", error);
      return NextResponse.json(
        { 
          error: "Failed to delete user", 
          details: error instanceof Error ? error.message : "Unknown error"
        },
        { status: 500 }
      );
    }
  });
}