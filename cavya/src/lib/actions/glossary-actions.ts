"use server";

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";

export async function getFileNamesByGlossaryId() {
  const supabase = await createClient();

  // Fetch all style guide files
  const { data: glossaryFiles, error } = await supabase
    .from("glossary_files")
    .select("glossary_id, file_name")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching style guide files:", error);
    throw new Error("Failed to fetch style guide files");
  }

  // Group file names by style_guide_id
  const groupedFiles = glossaryFiles.reduce(
    (
      acc: Record<string, string[]>,
      file: { glossary_id: string; file_name: string }
    ) => {
      if (!acc[file.glossary_id]) {
        acc[file.glossary_id] = [];
      }
      acc[file.glossary_id].push(file.file_name);
      return acc;
    },
    {} as Record<string, string[]>
  );

  return groupedFiles;
}
export async function getGlossariesByUserId(page = 1, pageSize = 15) {
  const supabase = await createClient(); // ⬅️ Await the promise
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const userId = user?.id;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { count } = await supabase
    .from("glossaries")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId); // Filter by user_id

  // Get paginated data
  const { data, error } = await supabase
    .from("glossaries")
    .select("*")
    .eq("user_id", userId) // Filter by user_id
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    console.error("Error fetching glossaries:", error);
    throw new Error("Failed to fetch glossaries");
  }

  return {
    data: data || [],
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
  };
}

export async function getGlossaries(page = 1, pageSize = 15) {
  const supabase = await createClient();

  const from = (page - 1) * pageSize;

  const { data, error } = await supabase.rpc("get_glossaries_with_user_info", {
    p_limit: pageSize,
    p_offset: from,
  });

  if (error) {
    console.error("Error fetching glossaries:", error);
    throw new Error("Failed to fetch glossaries");
  }

  // Get total count
  const { count, error: countError } = await supabase
    .from("glossaries")
    .select("*", { count: "exact", head: true });

  if (countError) {
    console.error("Error counting glossaries:", countError);
    throw new Error("Failed to get glossary count");
  }
  return {
    data: data || [],
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
  };
}


export async function getGlossaryById(id: string) {
  const supabase = await createClient(); // ⬅️ Await the promise
  const supabaseAdmin = createAdminClient();

  const { data: glossary, error } = await supabase
    .from("glossaries")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    console.error("Error fetching glossary:", error);
    throw new Error("Failed to fetch glossary");
  }

  const { data: userData, error: userError } =
    await supabaseAdmin.auth.admin.getUserById(glossary.user_id);

  if (userError) {
    console.error("Error fetching username:", userError);
    throw new Error("Failed to fetch username");
  }
  // Fetch the glossary files
  const { data: glossaryFiles, error: filesError } = await supabase
    .from("glossary_files")
    .select("*")
    .eq("glossary_id", id)
    .order("created_at", { ascending: false });

  if (filesError) {
    console.error("Error fetching glossary files:", filesError);
    throw new Error("Failed to fetch glossary files");
  }

  // Fetch the glossary revisions
  const { data: revisions, error: revisionsError } = await supabase
    .from("glossary_revisions")
    .select("*")
    .eq("glossary_id", id)
    .order("created_at", { ascending: false });

  if (revisionsError) {
    console.error("Error fetching glossary revisions:", revisionsError);
    throw new Error("Failed to fetch glossary revisions");
  }

  const { data: feedback, error: feedbackError } = await supabase
    .from("glossary_feedback")
    .select("rating, feedback")
    .eq("glossary_id", id)
    .maybeSingle();

  if (feedbackError) {
    console.error("Error fetching glossary feedback:", feedbackError);
  }

  // Transform files array to include the main file at the beginning
  const files = [...(glossaryFiles || [])];

  return {
    ...glossary,
    revisions: revisions || [],
    feedback: feedback,
    email: userData.user.email || "",
    files: files, // Add the files array to the returned object
    hasMultipleFiles: files.length > 1, // Add a helper flag for the frontend
  };
}
