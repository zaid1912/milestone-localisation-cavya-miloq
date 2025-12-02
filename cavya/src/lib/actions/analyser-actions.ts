"use server";

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";

export async function getFileNamesByAnalyserId() {
  const supabase = await createClient();

  // Fetch all analyser files
  const { data: analyserFiles, error } = await supabase
    .from("analyser_files")
    .select("analyser_id, file_name")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching analyser files:", error);
    throw new Error("Failed to fetch analyser files");
  }

  // Group file names by analyser_id
  const groupedFiles = analyserFiles.reduce(
    (
      acc: Record<string, string[]>,
      file: { analyser_id: string; file_name: string }
    ) => {
      if (!acc[file.analyser_id]) {
        acc[file.analyser_id] = [];
      }
      acc[file.analyser_id].push(file.file_name);
      return acc;
    },
    {} as Record<string, string[]>
  );

  return groupedFiles;
}

export async function getAnalysersByUserId(page = 1, pageSize = 15) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const userId = user?.id;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { count } = await supabase
    .from("analysers")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId);

  // Get paginated data
  const { data, error } = await supabase
    .from("analysers")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    console.error("Error fetching analysers:", error);
    throw new Error("Failed to fetch analysers");
  }

  return {
    data: data || [],
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
  };
}

export async function getAnalysers(page = 1, pageSize = 15) {
  const supabase = await createClient();

  const from = (page - 1) * pageSize;

  const { data, error } = await supabase.rpc("get_analysers_with_user_info", {
    p_limit: pageSize,
    p_offset: from,
  });

  if (error) {
    console.error("Error fetching analysers:", error);
    throw new Error("Failed to fetch analysers");
  }

  // Get total count
  const { count, error: countError } = await supabase
    .from("analysers")
    .select("*", { count: "exact", head: true });

  if (countError) {
    console.error("Error counting analysers:", countError);
    throw new Error("Failed to get analyser count");
  }
  return {
    data: data || [],
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
  };
}

export async function getAnalyserById(id: string) {
  const supabase = await createClient();
  const supabaseAdmin = createAdminClient();

  const { data: analyser, error } = await supabase
    .from("analysers")
    .select("*")
    .eq("analyser_id", id)
    .single();

  if (error) {
    console.error("Error fetching analyser:", error);
    throw new Error("Failed to fetch analyser");
  }

  const { data: userData, error: userError } =
    await supabaseAdmin.auth.admin.getUserById(analyser.user_id);

  if (userError) {
    console.error("Error fetching username:", userError);
    throw new Error("Failed to fetch username");
  }
  
  // Fetch the analyser files
  const { data: analyserFiles, error: filesError } = await supabase
    .from("analyser_files")
    .select("*")
    .eq("analyser_id", id)
    .order("created_at", { ascending: false });

  if (filesError) {
    console.error("Error fetching analyser files:", filesError);
    throw new Error("Failed to fetch analyser files");
  }

  // Fetch the analyser revisions
  const { data: revisions, error: revisionsError } = await supabase
    .from("analyser_revisions")
    .select("*")
    .eq("analyser_id", id)
    .order("created_at", { ascending: false });

  if (revisionsError) {
    console.error("Error fetching analyser revisions:", revisionsError);
    throw new Error("Failed to fetch analyser revisions");
  }

  const { data: feedback, error: feedbackError } = await supabase
    .from("analyser_feedback")
    .select("rating, feedback")
    .eq("analyser_id", id)
    .maybeSingle();

  if (feedbackError) {
    console.error("Error fetching analyser feedback:", feedbackError);
  }

  // Transform files array to include the main file at the beginning
  const files = [...(analyserFiles || [])];

  return {
    ...analyser,
    revisions: revisions || [],
    feedback: feedback,
    email: userData.user.email || "",
    files: files,
    hasMultipleFiles: files.length > 1,
  };
}