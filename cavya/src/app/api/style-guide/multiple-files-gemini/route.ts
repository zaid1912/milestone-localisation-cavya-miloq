import { NextRequest, NextResponse } from "next/server";
import { streamWithHeartbeat } from "@/lib/streamWithHeartbeat";

import { createClient } from "@/utils/supabase/server";
import { MAX_NUMBER_OF_REVISIONS } from "@/utils/constants";
import { getActiveModel } from "@/utils/modelLoader";
import {
  fetchPromptFromDB,
  processPromptTemplate,
  generateGeminiCompletionForMultipleFiles,
} from "@/lib/sharedBackendFunctions";
import { systemPrompt } from "@/utils/prompts/styleguide.prompt";
import {
  ecryptFileContent,
  encryptGlossaryOrStyleguide,
} from "@/utils/encryption";
import { createAdminClient } from "@/utils/supabase/admin";

interface StyleGuideMultipleFilesRequest {
  file_content: string[];
  target_languages: string[];
  source_language: string;
  documentType: string;
  client: string;
  audience: string;
  revision_prompt?: string;
  user_id: string;
  file_names?: string[];
  file_types: string[];
  style_guide_id?: string;
  previous_style_guide: string;
  file_urls?: string[];
  MODEL: string;
  totalFileSize: number;
}

// Match Vercel project-level Function Max Duration setting
export const maxDuration = 800;

export async function POST(request: NextRequest) {
  return streamWithHeartbeat(() => core(request));
}

async function core(request: NextRequest) {
  // Hoisted so the outer catch can clean up the placeholder row if the AI call throws.
  let placeholderStyleGuideId: string | null = null;
  let supabaseForCleanup: Awaited<ReturnType<typeof createClient>> | null =
    null;

  try {
    let modelName = await getActiveModel();
    const body: StyleGuideMultipleFilesRequest = await request.json();

    const {
      file_content,
      target_languages,
      documentType,
      client,
      source_language,
      audience,
      revision_prompt = "",
      user_id,
      file_urls = [],
      file_names = [],
      file_types,
      MODEL,
      style_guide_id = "",
      previous_style_guide,
      totalFileSize,
    } = body;

    if (modelName) {
      modelName = {
        keyname: MODEL,
        provider_id: 3,
        temperature: modelName.temperature,
        temperature_glossary: 1,
        temperature_analyser: 0.1,
      };
    }
    console.log("model", MODEL);
    console.log("modelName", modelName);

    let input_tokens;
    let output_tokens;

    // Validate input - ensure we have file content
    if (
      !file_content ||
      !Array.isArray(file_content) ||
      file_content.length === 0
    ) {
      return NextResponse.json(
        { error: "File content is required and must be an array" },
        { status: 400 },
      );
    }

    // Check if this is a revision or initial creation
    const isRevision = Boolean(style_guide_id && revision_prompt);
    const supabase = await createClient();
    supabaseForCleanup = supabase;
    const adminClient = createAdminClient();

    // STEP 1: Pre-flight credit check and placeholder creation (no deduction yet)
    let styleGuideId = style_guide_id;
    let remainingCredits;

    if (!isRevision) {
      // Pre-flight balance check before creating the placeholder row.
      const { data: balanceRow, error: balanceError } = await adminClient
        .from("user_meta")
        .select("credits")
        .eq("id", user_id)
        .single();

      if (balanceError || !balanceRow) {
        console.error("Error verifying credits:", balanceError);
        return NextResponse.json(
          { error: "Failed to verify credits" },
          { status: 500 },
        );
      }

      if ((balanceRow.credits ?? 0) < 2) {
        return NextResponse.json(
          {
            error:
              "You don't have enough credits to generate a style guide. Please purchase more credits.",
          },
          { status: 400 },
        );
      }

      // Pick the primary file to represent the style guide
      const primaryFileName =
        Array.isArray(file_names) && file_names.length > 0
          ? file_names[0]
          : "multiple-files";
      const primaryFileType =
        Array.isArray(file_types) && file_types.length > 0
          ? file_types[0]
          : "text/plain";
      const primaryFileUrl =
        file_urls && file_urls.length > 0 ? file_urls[0] : "";

      // For new style guide creation, create a placeholder entry; credits are deducted AFTER generation succeeds.
      const { data: placeholderData, error: placeholderError } = await supabase
        .from("style_guides")
        .insert([
          {
            user_id,
            fileUrl: primaryFileUrl,
            file_name: primaryFileName,
            file_type: primaryFileType,
            target_languages: target_languages || [],
            source_language: source_language || "",
            document_type: documentType || "",
            client: client || "",
            target_audience: audience || "",
            generated_text: "", // Will be updated after generation
            input_tokens: 0,
            output_tokens: 0,
            is_multiple_files: file_content.length > 1,
            file_count: file_content.length,
            ai_provider: modelName?.keyname || "",
            total_file_size: totalFileSize || 0,
          },
        ])
        .select()
        .single();

      if (placeholderError || !placeholderData) {
        console.error(
          "Error creating placeholder style guide:",
          placeholderError,
        );
        return NextResponse.json(
          { error: "Failed to initialize style guide creation" },
          { status: 500 },
        );
      }

      styleGuideId = placeholderData.style_guide_id;
      placeholderStyleGuideId = styleGuideId;
    } else {
      // For revisions, check the revision count
      const { data: styleGuideData, error: styleGuideError } = await supabase
        .from("style_guides")
        .select("revision_count")
        .eq("style_guide_id", style_guide_id)
        .single();

      if (styleGuideError) {
        console.error("Error fetching revision count:", styleGuideError);
        return NextResponse.json(
          { error: styleGuideError.message },
          { status: 500 },
        );
      }

      if (styleGuideData.revision_count + 1 > MAX_NUMBER_OF_REVISIONS) {
        return NextResponse.json(
          { error: "Maximum number of revisions reached" },
          { status: 400 },
        );
      }
    }

    const deductStyleGuideCredits = async (): Promise<{
      error: string | null;
      remainingCredits?: number;
    }> => {
      const { error: creditError } = await adminClient.rpc(
        "deduct_credits_and_record_style_guide_usage",
        {
          p_user_id: user_id,
          p_style_guide_id: styleGuideId,
          p_credits_to_deduct: 2,
        },
      );
      if (creditError) {
        console.error("Post-generation credit deduction failed:", creditError);
        return {
          error: creditError.message.includes("insufficient credits")
            ? "You don't have enough credits to generate a style guide. Please purchase more credits."
            : "Generation completed but credit processing failed. Please contact support.",
        };
      }
      const { data: userData } = await adminClient
        .from("user_meta")
        .select("credits")
        .eq("id", user_id)
        .single();
      return { error: null, remainingCredits: userData?.credits };
    };

    // Separate PDF files from text files
    const pdfFiles = [];
    const textFiles = [];
    const pdfUrls = [];

    // Separate files by type and collect PDF URLs
    for (let i = 0; i < file_content.length; i++) {
      const fileType = Array.isArray(file_types) ? file_types[i] : "";
      const fileName =
        Array.isArray(file_names) && file_names[i]
          ? file_names[i]
          : `File ${i + 1}`;

      if (fileType === "application/pdf") {
        // For PDFs, file_content should contain the URLs
        pdfFiles.push({
          name: fileName,
          url: file_content[i],
          type: fileType,
        });
        pdfUrls.push(file_content[i]);
      } else {
        // For text files, file_content contains the actual content
        textFiles.push({
          name: fileName,
          content: file_content[i],
          type: fileType,
        });
      }
    }

    // Combine all text file content with clear separators
    const combinedTextContent = textFiles
      .map((file) => `===== FILE: ${file.name} =====\n\n${file.content}\n\n`)
      .join("\n");

    let completion;
    const styleGuideTemplate = await fetchPromptFromDB(
      supabase,
      "style_guide_template",
    );
    // const styleGuideDefinition = await fetchPromptFromDB(
    //   supabase,
    //   "style_guide_definition"
    // );

    // Determine which prompt template to use
    let promptKey;
    if (pdfFiles.length > 0) {
      promptKey = isRevision
        ? "style_guide_revision_pdf_prompt"
        : "style_guide_pdf_prompt";
    } else {
      promptKey = isRevision
        ? "style_guide_revision_prompt"
        : "style_guide_prompt";
    }

    const promptTemplate = await fetchPromptFromDB(supabase, promptKey);

    if (!promptTemplate) {
      throw new Error(`Prompt not found for key: ${promptKey}`);
    }

    // Build payload for prompt processing
    const payload = isRevision
      ? {
          target_languages: Array.isArray(target_languages)
            ? target_languages.join(", ")
            : String(target_languages),
          documentType,
          client,
          audience,
          source_language,
          ...(revision_prompt ? { revision_prompt } : {}),
          previous_style_guide,
          content: combinedTextContent,
        }
      : {
          content: combinedTextContent,
          target_languages: Array.isArray(target_languages)
            ? target_languages.join(", ")
            : String(target_languages),
          documentType,
          source_language,
          client,
          audience,
        };

    // Ensure all properties are strings
    const sanitizedPayload = Object.fromEntries(
      Object.entries(payload).map(([key, value]) => [key, value ?? ""]),
    );

    const processedPrompt = processPromptTemplate(
      promptTemplate.preprompt_text,
      promptTemplate.prompt_text,
      sanitizedPayload,
    );

    // Build the complete user prompt
    const completeUserPrompt =
      // styleGuideDefinition.ai_summary +
      processedPrompt + styleGuideTemplate.prompt_text;

    // Generate completion using Gemini
    // eslint-disable-next-line prefer-const
    completion = await generateGeminiCompletionForMultipleFiles(
      modelName.keyname,
      combinedTextContent,
      pdfUrls,
      systemPrompt(),
      completeUserPrompt,
      16384, // Increased for Gemini 2.5 which supports up to 65536 tokens
      modelName.temperature,
    );

    const resultText = completion?.content
      .map((block) => ("text" in block ? block.text : ""))
      .join("\n");

    // eslint-disable-next-line prefer-const
    input_tokens = completion?.usage?.input_tokens;
    // eslint-disable-next-line prefer-const
    output_tokens = completion?.usage?.output_tokens;

    // Handle database operations
    if (isRevision) {
      const encryptedRevisionText = encryptGlossaryOrStyleguide(
        resultText,
        user_id,
      );
      // Insert revision record
      const { data: revisionData, error: revisionError } = await supabase
        .from("style_guide_revisions")
        .insert([
          {
            style_guide_id,
            user_id,
            revision_prompt,
            revision_generated_text: encryptedRevisionText,
            input_tokens,
            output_tokens,
          },
        ])
        .select();

      if (revisionError) {
        console.error("Error inserting revision:", revisionError);
        return NextResponse.json(
          { error: revisionError.message },
          { status: 500 },
        );
      }

      // Get current revision count
      const { data: updatedGuide, error: updateError } = await supabase
        .from("style_guides")
        .select("revision_count")
        .eq("style_guide_id", style_guide_id)
        .single();

      if (updateError) {
        console.error(
          "Error updating style guide revision count:",
          updateError,
        );
        return NextResponse.json(
          { error: updateError.message },
          { status: 500 },
        );
      }

      const revisionCount = updatedGuide?.revision_count ?? 0;

      return NextResponse.json({
        result: resultText,
        revision_count: revisionCount,
        styleGuideRevision: revisionData,
      });
    } else {
      const encryptedStyleguide = encryptGlossaryOrStyleguide(
        resultText,
        user_id,
      );

      // Update the placeholder style guide with actual generated content
      const { error: updateError } = await supabase
        .from("style_guides")
        .update({
          generated_text: encryptedStyleguide,
          input_tokens,
          output_tokens,
        })
        .eq("style_guide_id", styleGuideId);

      if (updateError) {
        console.error("Error updating style guide:", updateError);
        if (placeholderStyleGuideId) {
          await supabase
            .from("style_guides")
            .delete()
            .eq("style_guide_id", placeholderStyleGuideId);
          placeholderStyleGuideId = null;
        }
        return NextResponse.json(
          { error: "Failed to save generated style guide" },
          { status: 500 },
        );
      }
      // Row now holds real content; don't clean it up on later failures.
      placeholderStyleGuideId = null;

      const creditResult = await deductStyleGuideCredits();
      if (creditResult.error) {
        return NextResponse.json(
          { error: creditResult.error },
          { status: 500 },
        );
      }
      remainingCredits = creditResult.remainingCredits;

      // Insert file entries for each file
      const fileEntries = [];
      for (let i = 0; i < file_content.length; i++) {
        const fileType = Array.isArray(file_types)
          ? file_types[i]
          : "text/plain";
        const fileName =
          Array.isArray(file_names) && file_names[i]
            ? file_names[i]
            : `File ${i + 1}`;
        const fileContent = file_content[i];

        const encryptedFileContent = ecryptFileContent(
          fileContent,
          styleGuideId,
        );

        fileEntries.push({
          style_guide_id: styleGuideId,
          file_name: fileName,
          file_type: fileType,
          file_url: file_urls[i], // URL for PDFs
          file_content:
            fileType !== "application/pdf" ? encryptedFileContent : "", // Content for text files
        });
      }

      if (fileEntries.length > 0) {
        const { error: filesError } = await supabase
          .from("style_guide_files")
          .insert(fileEntries);

        if (filesError) {
          console.error("Error inserting file entries:", filesError);
          // We don't fail the request if these inserts fail, as the style guide is already created
        }
      }

      // Get the updated style guide data
      const { data: finalData } = await supabase
        .from("style_guides")
        .select()
        .eq("style_guide_id", styleGuideId)
        .single();

      return NextResponse.json({
        result: resultText,
        data: [finalData], // Return as array to match existing format
        revision_count: 0,
        remainingCredits,
      });
    }
  } catch (error) {
    console.error("Error:", error);
    // Clean up orphan placeholder row when AI generation or save throws.
    // Credits have NOT been deducted yet in this flow, so nothing to refund.
    if (placeholderStyleGuideId && supabaseForCleanup) {
      try {
        await supabaseForCleanup
          .from("style_guides")
          .delete()
          .eq("style_guide_id", placeholderStyleGuideId);
      } catch (cleanupErr) {
        console.error(
          "Failed to clean up placeholder style guide:",
          cleanupErr,
        );
      }
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate style guide from multiple files using Gemini",
      },
      { status: 500 },
    );
  }
}
