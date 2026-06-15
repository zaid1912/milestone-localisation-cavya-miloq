import { NextRequest, NextResponse } from "next/server";
import { streamWithHeartbeat } from "@/lib/streamWithHeartbeat";

import { createClient } from "@/utils/supabase/server";
import { MAX_NUMBER_OF_REVISIONS } from "@/utils/constants";
import { getActiveModel } from "@/utils/modelLoader";
import {
  fetchPromptFromDB,
  generateCompletion,
  processPromptTemplate,
} from "@/lib/sharedBackendFunctions";
import { systemPrompt } from "@/utils/prompts/styleguide.prompt";
import {
  ecryptFileContent,
  encryptGlossaryOrStyleguide,
} from "@/utils/encryption";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  shouldChunkTextContent,
  splitTextIntoChunks,
} from "@/utils/pdfChunking";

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
  totalFileSize?: number;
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
    const MODEL = await getActiveModel();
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
      style_guide_id = "",
      previous_style_guide,
      totalFileSize,
    } = body;

    console.log(
      "request received multiple files endpoint using sonnet: ",
      body,
    );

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
            ai_provider: MODEL?.keyname || "",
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

    // STEP 2: Process multiple files separately (in parallel) when there are 2+ files.
    // This avoids combining all content into one massive prompt that hits token limits
    // and causes timeouts. Each file gets its own Claude API call, running in parallel.
    if (file_content.length > 1 && !isRevision) {
      console.log(
        `Processing ${file_content.length} files separately in parallel to avoid timeout...`,
      );
      return await processMultiplePDFsSeparately({
        file_content,
        file_types,
        file_names,
        file_urls,
        target_languages,
        source_language,
        documentType,
        client,
        audience,
        isRevision,
        revision_prompt,
        previous_style_guide,
        styleGuideId,
        user_id,
        MODEL,
        supabase,
        deductStyleGuideCredits,
        onSaveSuccess: () => {
          // Row now holds real content; don't clean it up on later failures.
          placeholderStyleGuideId = null;
        },
        onSaveError: async () => {
          if (placeholderStyleGuideId) {
            await supabase
              .from("style_guides")
              .delete()
              .eq("style_guide_id", placeholderStyleGuideId);
            placeholderStyleGuideId = null;
          }
        },
      });
    }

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

    const estimatedTokens = Math.ceil(combinedTextContent.length * 0.25);
    console.log(
      `Style Guide (multiple-files) - ${textFiles.length} text file(s), ${pdfFiles.length} PDF(s), combined text: ${combinedTextContent.length} chars, ~${estimatedTokens} tokens, target languages: ${target_languages.join(", ")}`,
    );

    let completion;
    const styleGuideTemplate = await fetchPromptFromDB(
      supabase,
      "style_guide_template",
    );
    // const styleGuideDefinition = await fetchPromptFromDB(
    //   supabase,
    //   "style_guide_definition"
    // );

    // If we have PDF files, we need to handle them differently
    if (pdfFiles.length > 0) {
      const promptTemplate = await fetchPromptFromDB(
        supabase,
        isRevision
          ? "style_guide_revision_pdf_prompt"
          : "style_guide_pdf_prompt",
      );

      if (!promptTemplate) {
        throw new Error(
          `Prompt not found for key: ${
            isRevision
              ? "style_guide_revision_pdf_prompt"
              : "style_guide_pdf_prompt"
          }`,
        );
      }

      const payload = isRevision
        ? {
            target_languages: Array.isArray(target_languages)
              ? target_languages.join(", ")
              : String(target_languages),
            documentType,
            client,
            audience,
            ...(revision_prompt ? { revision_prompt } : {}),
            previous_style_guide,
            content: combinedTextContent, // Include text file content in prompt,
            source_language: source_language,
          }
        : {
            target_languages: Array.isArray(target_languages)
              ? target_languages.join(", ")
              : String(target_languages),
            documentType,
            source_language: source_language,
            client,
            audience,
            content: combinedTextContent,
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

      // Create message content with documents for PDFs
      const messageContent = [];
      // const textContentSection = combinedTextContent
      //   ? `\n\nIMPORTANT: In addition to the PDF documents above, please also analyze the following text file content:\n\n${combinedTextContent}\n\n`
      //   : "";
      // Add PDF documents first
      for (const pdfUrl of pdfUrls) {
        messageContent.push({
          type: "document",
          source: {
            type: "url",
            url: pdfUrl,
          },
        });
      }

      if (combinedTextContent) {
        messageContent.push({
          type: "text",
          text: `TEXT FILE CONTENT TO ANALYZE:\n\n${combinedTextContent}`,
        });
      }

      // Add prompt text
      messageContent.push({
        type: "text",
        text:
          // styleGuideDefinition.ai_summary +
          processedPrompt +
          // textContentSection +
          styleGuideTemplate.prompt_text,
      });

      // Generate completion using documents format for PDFs
      completion = await generateCompletion(
        MODEL.keyname,
        16384,
        [{ role: "user", content: messageContent }],
        MODEL.temperature,
        systemPrompt(),
        1, // Allow 1 continuation max for multi-file style guides (prevents 500s timeout)
      );
      input_tokens = completion?.usage?.input_tokens;
      output_tokens = completion?.usage?.output_tokens;
    } else {
      // For regular text files only
      const promptTemplate = await fetchPromptFromDB(
        supabase,
        isRevision ? "style_guide_revision_prompt" : "style_guide_prompt",
      );

      if (!promptTemplate) {
        throw new Error(
          `Prompt not found for key: ${
            isRevision ? "style_guide_revision_prompt" : "style_guide_prompt"
          }`,
        );
      }

      const payload = isRevision
        ? {
            target_languages: Array.isArray(target_languages)
              ? target_languages.join(", ")
              : String(target_languages),
            documentType,
            client,
            audience,
            source_language: source_language,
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
            source_language: source_language,
            client,
            audience,
          };

      const sanitizedPayload = Object.fromEntries(
        Object.entries(payload).map(([key, value]) => [key, value ?? ""]),
      );

      const processedPrompt = processPromptTemplate(
        promptTemplate.preprompt_text,
        promptTemplate.prompt_text,
        sanitizedPayload,
      );

      completion = await generateCompletion(
        MODEL.keyname,
        16384,
        [
          {
            role: "user",
            content:
              // styleGuideDefinition.ai_summary +
              processedPrompt + styleGuideTemplate.prompt_text,
          },
        ],
        MODEL.temperature,
        systemPrompt(),
        1, // Allow 1 continuation max for multi-file style guides (prevents 500s timeout)
      );
    }

    const resultText = completion?.content
      .map((block) => ("text" in block ? block.text : ""))
      .join("\n");

    input_tokens = completion?.usage?.input_tokens;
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

      // Directly increment the revision count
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
            : "Failed to generate style guide from multiple files",
      },
      { status: 500 },
    );
  }
}

/**
 * Process multiple PDF files separately to avoid token limit issues
 * Each PDF is processed individually and results are combined
 */
async function processMultiplePDFsSeparately(params: {
  file_content: string[];
  file_types: string[];
  file_names?: string[];
  file_urls: string[];
  target_languages: string[];
  source_language: string;
  documentType: string;
  client: string;
  audience: string;
  isRevision: boolean;
  revision_prompt?: string;
  previous_style_guide?: string;
  styleGuideId: string;
  user_id: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  MODEL: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  deductStyleGuideCredits: () => Promise<{
    error: string | null;
    remainingCredits?: number;
  }>;
  onSaveSuccess: () => void;
  onSaveError: () => Promise<void>;
}): Promise<NextResponse> {
  const {
    file_content,
    file_types,
    file_names,
    target_languages,
    source_language,
    documentType,
    client,
    audience,
    isRevision,
    revision_prompt,
    previous_style_guide,
    styleGuideId,
    user_id,
    MODEL,
    supabase,
    deductStyleGuideCredits,
    onSaveSuccess,
    onSaveError,
  } = params;

  console.log(
    `Processing ${file_content.length} files separately (in parallel)...`,
  );

  // Process all files in parallel to stay within Vercel's 300s timeout
  const results = await Promise.all(
    file_content.map((content, i) => {
      const fileType = file_types[i];
      const fileName = file_names?.[i] || `File ${i + 1}`;
      const fileNote = `Generate style guide for this document: ${fileName}. This is file ${i + 1} of ${file_content.length} total files.`;

      console.log(
        `Processing file ${i + 1}/${file_content.length}: ${fileName}`,
      );

      if (fileType === "application/pdf") {
        return processSingleFile({
          pdfUrl: content,
          fileName,
          fileIndex: i,
          totalFiles: file_content.length,
          target_languages,
          source_language,
          documentType,
          client,
          audience,
          isRevision,
          revision_prompt,
          previous_style_guide,
          MODEL,
          supabase,
          fileNote,
        });
      } else {
        return processSingleFile({
          textContent: content,
          fileName,
          fileIndex: i,
          totalFiles: file_content.length,
          target_languages,
          source_language,
          documentType,
          client,
          audience,
          isRevision,
          revision_prompt,
          previous_style_guide,
          MODEL,
          supabase,
          fileNote,
        });
      }
    }),
  );

  const styleGuideResults = results.map((r) => r.styleGuide);
  const totalInputTokens = results.reduce((sum, r) => sum + r.input_tokens, 0);
  const totalOutputTokens = results.reduce(
    (sum, r) => sum + r.output_tokens,
    0,
  );

  results.forEach((r, i) => {
    const fileName = file_names?.[i] || `File ${i + 1}`;
    console.log(
      `Completed ${fileName}: ${r.input_tokens} input tokens, ${r.output_tokens} output tokens`,
    );
  });

  // Combine all style guides
  console.log(`Combining ${styleGuideResults.length} style guides...`);

  const combinedStyleGuide = styleGuideResults
    .map((styleGuide, index) => {
      const fileName = file_names?.[index] || `File ${index + 1}`;
      return `### Style Guide from ${fileName}\n\n${styleGuide}\n\n---\n`;
    })
    .join("\n");

  console.log(
    `Combined style guide length: ${combinedStyleGuide.length} characters`,
  );

  // Encrypt and save
  const encryptedStyleGuide = encryptGlossaryOrStyleguide(
    combinedStyleGuide,
    user_id,
  );

  const { error: updateError } = await supabase
    .from("style_guides")
    .update({
      generated_text: encryptedStyleGuide,
      input_tokens: totalInputTokens,
      output_tokens: totalOutputTokens,
    })
    .eq("style_guide_id", styleGuideId);

  if (updateError) {
    console.error("Error updating style guide:", updateError);
    await onSaveError();
    return NextResponse.json(
      { error: "Failed to save generated style guide" },
      { status: 500 },
    );
  }
  onSaveSuccess();

  const creditResult = await deductStyleGuideCredits();
  if (creditResult.error) {
    return NextResponse.json({ error: creditResult.error }, { status: 500 });
  }

  // Get the updated style guide data
  const { data: finalData } = await supabase
    .from("style_guides")
    .select()
    .eq("style_guide_id", styleGuideId)
    .single();

  return NextResponse.json({
    result: combinedStyleGuide,
    data: [finalData],
    revision_count: 0,
    remainingCredits: creditResult.remainingCredits,
    chunking: {
      totalFiles: file_content.length,
      processedSeparately: styleGuideResults.length,
      summary: `Processed ${styleGuideResults.length} files separately and combined results`,
    },
  });
}

/**
 * Process a single file (PDF or text)
 */
async function processSingleFile(params: {
  pdfUrl?: string;
  textContent?: string;
  fileName: string;
  fileIndex: number;
  totalFiles: number;
  target_languages: string[];
  source_language: string;
  documentType: string;
  client: string;
  audience: string;
  isRevision: boolean;
  revision_prompt?: string;
  previous_style_guide?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  MODEL: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  fileNote?: string;
}): Promise<{
  styleGuide: string;
  input_tokens: number;
  output_tokens: number;
}> {
  const {
    pdfUrl,
    textContent,
    target_languages,
    source_language,
    documentType,
    client,
    audience,
    isRevision,
    revision_prompt,
    previous_style_guide,
    MODEL,
    supabase,
    fileNote,
  } = params;

  // Fetch style guide template
  const styleGuideTemplate = await fetchPromptFromDB(
    supabase,
    "style_guide_template",
  );

  let completion;

  if (pdfUrl) {
    // Process PDF file
    const promptTemplate = await fetchPromptFromDB(
      supabase,
      isRevision ? "style_guide_revision_pdf_prompt" : "style_guide_pdf_prompt",
    );

    const payload = isRevision
      ? {
          target_languages: Array.isArray(target_languages)
            ? target_languages.join(", ")
            : String(target_languages),
          documentType,
          client,
          audience,
          ...(revision_prompt ? { revision_prompt } : {}),
          previous_style_guide: previous_style_guide || "",
          content: "",
          source_language,
        }
      : {
          target_languages: Array.isArray(target_languages)
            ? target_languages.join(", ")
            : String(target_languages),
          documentType,
          source_language,
          client,
          audience,
          content: "",
        };

    const sanitizedPayload = Object.fromEntries(
      Object.entries(payload).map(([key, value]) => [key, String(value ?? "")]),
    );

    const processedPrompt = processPromptTemplate(
      promptTemplate.preprompt_text,
      promptTemplate.prompt_text,
      sanitizedPayload,
    );

    // Create message content with PDF document
    const messageContent = [
      {
        type: "document",
        source: {
          type: "url",
          url: pdfUrl,
        },
      },
      {
        type: "text",
        text: fileNote
          ? `${fileNote}\n\n${processedPrompt}\n\n${styleGuideTemplate.prompt_text}`
          : `${processedPrompt}\n\n${styleGuideTemplate.prompt_text}`,
      },
    ];

    completion = await generateCompletion(
      MODEL.keyname,
      16384,
      [{ role: "user", content: messageContent }],
      MODEL.temperature,
      systemPrompt(),
      1, // Max 1 continuation per file
    );
  } else if (textContent) {
    // Process text file — chunk if it's too large
    const chunkCheck = shouldChunkTextContent(textContent, source_language);

    if (chunkCheck.shouldChunk) {
      console.log(
        `  File "${params.fileName}" is large (${chunkCheck.estimatedTokens} tokens), splitting into ${chunkCheck.totalChunks} chunks...`,
      );

      const textChunks = splitTextIntoChunks(
        textContent,
        source_language,
        chunkCheck.totalChunks,
      );

      const chunkResults: string[] = [];
      let totalIn = 0;
      let totalOut = 0;

      for (let i = 0; i < textChunks.length; i++) {
        const promptTemplate = await fetchPromptFromDB(
          supabase,
          "style_guide_prompt",
        );

        const chunkPayload: Record<string, string> = {
          content: textChunks[i],
          source_language: source_language || "",
          target_languages: Array.isArray(target_languages)
            ? target_languages.join(", ")
            : String(target_languages),
          documentType: documentType || "",
          client: client || "",
          audience: audience || "",
        };

        const processedPrompt = processPromptTemplate(
          promptTemplate.preprompt_text,
          promptTemplate.prompt_text,
          chunkPayload,
        );

        const chunkNote = `Note: This is part ${i + 1} of ${textChunks.length} of the file "${params.fileName}". Generate style guide recommendations for this section.`;

        const chunkCompletion = await generateCompletion(
          MODEL.keyname,
          16384,
          [
            {
              role: "user",
              content:
                chunkNote +
                "\n\n" +
                processedPrompt +
                styleGuideTemplate.prompt_text,
            },
          ],
          MODEL.temperature,
          systemPrompt(),
          1, // Max 1 continuation per chunk
        );

        const chunkText = chunkCompletion?.content
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((block: any) => ("text" in block ? block.text : ""))
          .join("\n");
        chunkResults.push(chunkText);
        totalIn += chunkCompletion?.usage?.input_tokens || 0;
        totalOut += chunkCompletion?.usage?.output_tokens || 0;
      }

      return {
        styleGuide: chunkResults.join("\n\n---\n\n"),
        input_tokens: totalIn,
        output_tokens: totalOut,
      };
    }

    // Normal (non-chunked) text file
    const promptTemplate = await fetchPromptFromDB(
      supabase,
      isRevision ? "style_guide_revision_prompt" : "style_guide_prompt",
    );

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
          previous_style_guide: previous_style_guide || "",
          content: textContent,
        }
      : {
          content: textContent,
          target_languages: Array.isArray(target_languages)
            ? target_languages.join(", ")
            : String(target_languages),
          documentType,
          source_language,
          client,
          audience,
        };

    const sanitizedPayload = Object.fromEntries(
      Object.entries(payload).map(([key, value]) => [key, String(value ?? "")]),
    );

    const processedPrompt = processPromptTemplate(
      promptTemplate.preprompt_text,
      promptTemplate.prompt_text,
      sanitizedPayload,
    );

    const finalPrompt = fileNote
      ? `${fileNote}\n\n${processedPrompt}\n\n${styleGuideTemplate.prompt_text}`
      : `${processedPrompt}\n\n${styleGuideTemplate.prompt_text}`;

    completion = await generateCompletion(
      MODEL.keyname,
      16384,
      [{ role: "user", content: finalPrompt }],
      MODEL.temperature,
      systemPrompt(),
      1, // Max 1 continuation per file
    );
  } else {
    throw new Error("Either pdfUrl or textContent must be provided");
  }

  const resultText = completion?.content
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((block: any) => ("text" in block ? block.text : ""))
    .join("\n");

  return {
    styleGuide: resultText,
    input_tokens: completion?.usage?.input_tokens || 0,
    output_tokens: completion?.usage?.output_tokens || 0,
  };
}
