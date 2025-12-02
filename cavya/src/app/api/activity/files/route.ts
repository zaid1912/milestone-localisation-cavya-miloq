import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export async function GET() {
  const supabase = await createClient();
  // Get the user from the session
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  // Handle authentication errors
  if (authError || !user) {
    console.error("Authentication error:", authError);
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  const user_id = user.id;

  try {
    // Fetch primary files from glossaries table
    const { data: primaryGlossaries, error: primaryGlossaryError } =
      await supabase
        .from("glossaries")
        .select(
          `
        id,
        file_name,
        "fileUrl",
        created_at
      `
        )
        .eq("user_id", user_id)
        .not("fileUrl", "is", null)
        .order("created_at", { ascending: false });

    if (primaryGlossaryError) {
      console.error(
        "Error fetching primary glossary files:",
        primaryGlossaryError
      );
      throw primaryGlossaryError;
    }

    // Fetch primary files from style_guides table
    const { data: primaryStyleGuides, error: primaryStyleGuideError } =
      await supabase
        .from("style_guides")
        .select(
          `
        style_guide_id,
        file_name,
        "fileUrl",
        created_at
      `
        )
        .eq("user_id", user_id)
        .not("fileUrl", "is", null)
        .order("created_at", { ascending: false });

    if (primaryStyleGuideError) {
      console.error(
        "Error fetching primary style guide files:",
        primaryStyleGuideError
      );
      throw primaryStyleGuideError;
    }

    // Fetch primary files from analysers table
    const { data: primaryAnalysers, error: primaryAnalyserError } =
      await supabase
        .from("analysers")
        .select(
          `
        analyser_id,
        file_name,
        "fileUrl",
        created_at
      `
        )
        .eq("user_id", user_id)
        .not("fileUrl", "is", null)
        .order("created_at", { ascending: false });

    if (primaryAnalyserError) {
      console.error(
        "Error fetching primary analyser files:",
        primaryAnalyserError
      );
      throw primaryAnalyserError;
    }

    // Fetch additional files from glossary_files with proper join
    const { data: glossaryFiles, error: glossaryError } = await supabase
      .from("glossary_files")
      .select(
        `
        id,
        file_name,
        file_url,
        created_at,
        glossary_id,
        glossaries!inner(user_id)
      `
      )
      .eq("glossaries.user_id", user_id)
      .order("created_at", { ascending: false });

    if (glossaryError) {
      console.error("Error fetching glossary additional files:", glossaryError);
      throw glossaryError;
    }

    // Fetch additional files from style_guide_files with proper join
    const { data: styleGuideFiles, error: styleGuideError } = await supabase
      .from("style_guide_files")
      .select(
        `
        id,
        file_name,
        file_url,
        created_at,
        style_guide_id,
        style_guides!inner(user_id)
      `
      )
      .eq("style_guides.user_id", user_id)
      .order("created_at", { ascending: false });

    if (styleGuideError) {
      console.error(
        "Error fetching style guide additional files:",
        styleGuideError
      );
      throw styleGuideError;
    }

    // Fetch additional files from analyser_files with proper join
    const { data: analyserFiles, error: analyserError } = await supabase
      .from("analyser_files")
      .select(
        `
        id,
        file_name,
        file_url,
        created_at,
        analyser_id,
        analysers!inner(user_id)
      `
      )
      .eq("analysers.user_id", user_id)
      .order("created_at", { ascending: false });

    if (analyserError) {
      console.error(
        "Error fetching analyser additional files:",
        analyserError
      );
      throw analyserError;
    }

    // Format primary glossary files
    const formattedPrimaryGlossaries = (primaryGlossaries || []).map(
      (glossary) => ({
        file_name: glossary.file_name,
        file_url: glossary.fileUrl,
        created_at: glossary.created_at,
        source: "glossary",
        is_primary: true,
      })
    );

    // Format primary style guide files
    const formattedPrimaryStyleGuides = (primaryStyleGuides || []).map(
      (styleGuide) => ({
        file_name: styleGuide.file_name,
        file_url: styleGuide.fileUrl,
        created_at: styleGuide.created_at,
        source: "style_guide",
        is_primary: true,
      })
    );

    // Format primary analyser files
    const formattedPrimaryAnalysers = (primaryAnalysers || []).map(
      (analyser) => ({
        file_name: analyser.file_name,
        file_url: analyser.fileUrl,
        created_at: analyser.created_at,
        source: "analyser",
        is_primary: true,
      })
    );

    // Format additional glossary files
    const formattedGlossaryFiles = (glossaryFiles || []).map((file) => ({
      file_name: file.file_name,
      file_url: file.file_url,
      created_at: file.created_at,
      source: "glossary",
      is_primary: false,
    }));

    // Format additional style guide files
    const formattedStyleGuideFiles = (styleGuideFiles || []).map((file) => ({
      file_name: file.file_name,
      file_url: file.file_url,
      created_at: file.created_at,
      source: "style_guide",
      is_primary: false,
    }));

    // Format additional analyser files
    const formattedAnalyserFiles = (analyserFiles || []).map((file) => ({
      file_name: file.file_name,
      file_url: file.file_url,
      created_at: file.created_at,
      source: "analyser",
      is_primary: false,
    }));

    // Combine all files
    const combinedFiles = [
      ...formattedPrimaryGlossaries,
      ...formattedPrimaryStyleGuides,
      ...formattedPrimaryAnalysers,
      ...formattedGlossaryFiles,
      ...formattedStyleGuideFiles,
      ...formattedAnalyserFiles,
    ].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    return NextResponse.json(combinedFiles);
  } catch (error) {
    console.error("Error fetching files:", error);
    return NextResponse.json(
      { error: "Failed to fetch files", details: error },
      { status: 500 }
    );
  }
}
