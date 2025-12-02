"use server";

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";

export async function getFileNamesByStyleGuideId() {
  const supabase = await createClient();

  // Fetch all style guide files
  const { data: styleGuideFiles, error } = await supabase
    .from("style_guide_files")
    .select("style_guide_id, file_name")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching style guide files:", error);
    throw new Error("Failed to fetch style guide files");
  }

  // Group file names by style_guide_id
  const groupedFiles = styleGuideFiles.reduce(
    (
      acc: Record<string, string[]>,
      file: { style_guide_id: string; file_name: string }
    ) => {
      if (!acc[file.style_guide_id]) {
        acc[file.style_guide_id] = [];
      }
      acc[file.style_guide_id].push(file.file_name);
      return acc;
    },
    {} as Record<string, string[]>
  );

  return groupedFiles;
}
export async function getStyleGuidesByUserId(page = 1, pageSize = 15) {
  const supabase = await createClient(); // ⬅️ Await the promise
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const userId = user?.id;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { count } = await supabase
    .from("style_guides")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId); // Filter by user_id

  const { data: styleGuides, error } = await supabase
    .from("style_guides")
    .select("*")
    .eq("user_id", userId) // Filter by user_id
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    console.error("Error fetching style guides:", error);
    throw new Error("Failed to fetch style guides");
  }

  return {
    data: styleGuides || [],
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
  };
}
export async function getStyleGuides(page = 1, pageSize = 15) {
  const supabase = await createClient(); // ⬅️ Await the promise

  const from = (page - 1) * pageSize;

  // Call the RPC function to get style guides
  const { data: styleGuides, error } = await supabase.rpc(
    "get_style_guides_with_user_info",
    {
      p_limit: pageSize,
      p_offset: from,
    }
  );  

  if (error) {
    console.error("Error fetching style guides:", error);
    throw new Error("Failed to fetch style guides");
  }

  // Get the total count of style guides
  const { count } = await supabase
    .from("style_guides")
    .select("*", { count: "exact", head: true });

  return {
    data: styleGuides || [],
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
  };
}
export async function getStyleGuideById(id: string) {
  const supabase = await createClient(); // ⬅️ Await the promise
  const supabaseAdmin = createAdminClient();

  // Fetch the style guide
  const { data: styleGuide, error } = await supabase
    .from("style_guides")
    .select("*")
    .eq("style_guide_id", id)
    .single();

  if (error) {
    console.error("Error fetching style guide:", error);
    throw new Error("Failed to fetch style guide");
  }

  // Fetch the style guide files
  const { data: styleGuideFiles, error: filesError } = await supabase
    .from("style_guide_files")
    .select("*")
    .eq("style_guide_id", id)
    .order("created_at", { ascending: false });

  if (filesError) {
    console.error("Error fetching style guide files:", filesError);
    throw new Error("Failed to fetch style guide files");
  }

  // Fetch the style guide revisions
  const { data: revisions, error: revisionsError } = await supabase
    .from("style_guide_revisions")
    .select("*")
    .eq("style_guide_id", id)
    .order("created_at", { ascending: false });

  if (revisionsError) {
    console.error("Error fetching style guide revisions:", revisionsError);
    throw new Error("Failed to fetch style guide revisions");
  }

  const { data: userData, error: userError } =
    await supabaseAdmin.auth.admin.getUserById(styleGuide.user_id);

  if (userError) {
    console.error("Error fetching username:", userError);
    throw new Error("Failed to fetch username");
  }

  const { data: feedback, error: feedbackError } = await supabase
    .from("style_guide_feedback")
    .select("rating, feedback")
    .eq("style_guide_id", id)
    .maybeSingle();

  if (feedbackError) {
    console.error("Error fetching style guide feedback:", feedbackError);
  }

  let files;
  if (!styleGuide.is_multiple_files)
    files = [
      {
        id: styleGuide.style_guide_id, // Using style_guide_id as the ID for the main file
        style_guide_id: styleGuide.style_guide_id,
        file_name: styleGuide.file_name,
        file_type: styleGuide.file_name.split(".").pop() || "txt", // Extract file type from extension
        file_url: styleGuide.fileUrl,
        created_at: styleGuide.created_at,
      },
    ];
  else files = [...(styleGuideFiles || [])];

  return {
    ...styleGuide,
    revisions: revisions || [],
    feedback: feedback,
    email: userData.user.email || "",
    files: files, // Add the files array to the returned object
    hasMultipleFiles: files.length > 1, // Add a helper flag for the frontend
  };
}
