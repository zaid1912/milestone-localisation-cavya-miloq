/* eslint-disable prefer-const */
import { NextResponse } from "next/server";
import { streamWithHeartbeat } from "@/lib/streamWithHeartbeat";
import { NextRequest } from "next/server";
import { getActiveModel, MAX_NUMBER_OF_REVISIONS } from "@/utils/constants";
import {
  fetchPromptFromDB,
  processPromptTemplate,
} from "@/lib/sharedBackendFunctions";
import { systemPrompt } from "@/utils/prompts/glossary.prompt";
import { getDocDescriptionByValue } from "@/lib/actions/doctype-actions";
import { createClient } from "@/utils/supabase/server";
import {
  ecryptFileContent,
  encryptGlossaryOrStyleguide,
} from "@/utils/encryption";
import { generateGeminiCompletionForMultipleFiles } from "@/lib/sharedBackendFunctions";
import { createAdminClient } from "@/utils/supabase/admin";

export async function POST(request: NextRequest) {
  return streamWithHeartbeat(() => core(request));
}

async function core(request: NextRequest) {
  // Hoisted so the outer catch can clean up the placeholder row if the AI call throws.
  let placeholderGlossaryId: string | null = null;
  let supabaseForCleanup: Awaited<ReturnType<typeof createClient>> | null = null;

  try {
    let modelName = await getActiveModel();
    // Extract data from request
    const {
      file_content,
      file_urls,
      target_languages,
      source_language,
      documentType,
      revision_prompt = "",
      file_names,
      file_types,
      MODEL,
      glossary_id = "",
      previous_glossary,
      totalFileSize,
    } = await request.json();

    let input_tokens;
    let output_tokens;

    if (MODEL) {
      modelName = {
        keyname: MODEL,
        provider_id: 3,
        temperature: 0.7,
        temperature_glossary: modelName.temperature_glossary,
        temperature_analyser: 0.1,
      };
    }
    console.log("model", MODEL);
    console.log("modelName", modelName);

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
    const isRevision = Boolean(glossary_id && revision_prompt);
    const supabase = await createClient();
    supabaseForCleanup = supabase;
    const adminClient = createAdminClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const user_id = user?.id;
    if (!user_id) {
      return NextResponse.json(
        { error: "User ID is required for encryption" },
        { status: 400 },
      );
    }

    // STEP 1: Pre-flight credit check and placeholder creation (no deduction yet)
    let glossaryId = glossary_id;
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

      if ((balanceRow.credits ?? 0) < 1) {
        return NextResponse.json(
          {
            error:
              "You don't have enough credits to generate a glossary. Please purchase more credits.",
          },
          { status: 400 },
        );
      }

      // Pick the primary file to represent the glossary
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

      // For new glossary creation, create a placeholder entry; credits are deducted AFTER generation succeeds.
      const { data: placeholderData, error: placeholderError } = await supabase
        .from("glossaries")
        .insert([
          {
            user_id,
            fileUrl: primaryFileUrl,
            file_name: primaryFileName,
            file_type: primaryFileType,
            source_language: source_language || "",
            target_languages: target_languages || [],
            document_type: documentType || "",
            generated_glossary: "", // Will be updated after generation
            revision_count: 0,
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
        console.error("Error creating placeholder glossary:", placeholderError);
        return NextResponse.json(
          { error: "Failed to initialize glossary creation" },
          { status: 500 },
        );
      }

      glossaryId = placeholderData.id;
      placeholderGlossaryId = glossaryId;
    } else {
      // For revisions, check the revision count
      const { data: glossaryData, error: glossaryError } = await supabase
        .from("glossaries")
        .select("revision_count")
        .eq("id", glossary_id)
        .single();

      if (glossaryError) {
        console.error("Error fetching revision count:", glossaryError);
        return NextResponse.json(
          { error: glossaryError.message },
          { status: 500 },
        );
      }

      if (glossaryData.revision_count + 1 > MAX_NUMBER_OF_REVISIONS) {
        return NextResponse.json(
          { error: "Maximum number of revisions reached" },
          { status: 400 },
        );
      }
    }

    const deductGlossaryCredits = async (): Promise<{
      error: string | null;
      remainingCredits?: number;
    }> => {
      const { error: creditError } = await adminClient.rpc(
        "deduct_credits_and_record_usage",
        {
          p_user_id: user_id,
          p_glossary_id: glossaryId,
          p_credits_to_deduct: 1,
        },
      );
      if (creditError) {
        console.error("Post-generation credit deduction failed:", creditError);
        return {
          error: creditError.message.includes("insufficient credits")
            ? "You don't have enough credits to generate a glossary. Please purchase more credits."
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

    const docTypeDescription = await getDocDescriptionByValue(documentType);

    // Separate PDF files from text files
    const pdfFiles = [];
    const textFiles = [];
    const pdfUrls = [];

    // Separate files by type and collect PDF URLs
    for (let i = 0; i < file_content.length; i++) {
      const fileType = Array.isArray(file_types) ? file_types[i] : "";
      const fileName = Array.isArray(file_names)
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

    // Determine which prompt template to use
    let promptKey;
    if (pdfFiles.length > 0) {
      promptKey = isRevision
        ? "revised_glossary_pdf_prompt"
        : "glossary_pdf_prompt";
    } else {
      promptKey = isRevision ? "revised_glossary_prompt" : "glossary_prompt";
    }

    const promptTemplate = await fetchPromptFromDB(supabase, promptKey);

    if (!promptTemplate) {
      throw new Error(`Prompt not found for key: ${promptKey}`);
    }

    // Build payload for prompt processing
    const payload = isRevision
      ? {
          documentType: String(documentType),
          content: combinedTextContent,
          target_languages: Array.isArray(target_languages)
            ? target_languages.join(", ")
            : String(target_languages),
          source_language: String(source_language),
          ...(revision_prompt ? { revision_prompt } : {}),
          previous_glossary,
        }
      : {
          content: combinedTextContent,
          documentType: String(documentType),
          source_language: String(source_language),
          target_languages: Array.isArray(target_languages)
            ? target_languages.join(", ")
            : String(target_languages),
        };

    // Ensure all properties are strings
    const sanitizedPayload = Object.fromEntries(
      Object.entries(payload).map(([key, value]) => [key, value ?? ""]),
    );

    const processedPrompt = isRevision
      ? processPromptTemplate(
          promptTemplate.preprompt_text,
          promptTemplate.prompt_text,
          sanitizedPayload,
        )
      : processPromptTemplate(
          promptTemplate.preprompt_text,
          promptTemplate.prompt_text,
          sanitizedPayload,
          docTypeDescription,
        );

    // Generate completion using the shared function
    completion = await generateGeminiCompletionForMultipleFiles(
      modelName?.keyname,
      combinedTextContent,
      pdfUrls,
      systemPrompt(),
      processedPrompt,
      16384,
      modelName.temperature_glossary,
    );

    const resultText = completion?.content
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((block: { text: any }) => ("text" in block ? block.text : ""))
      .join("\n");

    input_tokens = completion?.usage?.input_tokens;
    output_tokens = completion?.usage?.output_tokens;

    // Handle database operations
    if (isRevision) {
      const encryptedRevisionText = encryptGlossaryOrStyleguide(
        resultText,
        user_id,
      );
      const { data: revisionData, error: revisionError } = await supabase
        .from("glossary_revisions")
        .insert([
          {
            glossary_id,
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
      const { data: updatedGlossary, error: updateError } = await supabase
        .from("glossaries")
        .select("revision_count")
        .eq("id", glossary_id)
        .single();

      if (updateError) {
        console.error("Error updating glossary revision count:", updateError);
        return NextResponse.json(
          { error: updateError.message },
          { status: 500 },
        );
      }

      const revisionCount = updatedGlossary?.revision_count ?? 0;

      return NextResponse.json({
        result: resultText,
        revision_count: revisionCount,
        glossaryRevision: revisionData,
      });
    } else {
      const encryptedGlossary = encryptGlossaryOrStyleguide(
        resultText,
        user_id,
      );

      // Update the placeholder glossary with actual generated content
      const { error: updateError } = await supabase
        .from("glossaries")
        .update({
          generated_glossary: encryptedGlossary,
          input_tokens,
          output_tokens,
        })
        .eq("id", glossaryId);

      if (updateError) {
        console.error("Error updating glossary:", updateError);
        if (placeholderGlossaryId) {
          await supabase
            .from("glossaries")
            .delete()
            .eq("id", placeholderGlossaryId);
          placeholderGlossaryId = null;
        }
        return NextResponse.json(
          { error: "Failed to save generated glossary" },
          { status: 500 },
        );
      }
      // Row now holds real content; don't clean it up on later failures.
      placeholderGlossaryId = null;

      const creditResult = await deductGlossaryCredits();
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
        const fileName = Array.isArray(file_names)
          ? file_names[i]
          : `File ${i + 1}`;
        const fileContent = file_content[i];

        const encryptedFileContent = ecryptFileContent(fileContent, glossaryId);

        fileEntries.push({
          glossary_id: glossaryId,
          file_name: fileName,
          file_type: fileType,
          file_url: file_urls[i], // URL for PDFs
          file_content:
            fileType !== "application/pdf" ? encryptedFileContent : "", // Content for text files
        });
      }

      if (fileEntries.length > 0) {
        const { error: filesError } = await supabase
          .from("glossary_files")
          .insert(fileEntries);

        if (filesError) {
          console.error("Error inserting file entries:", filesError);
          // We don't fail the request if these inserts fail, as the glossary is already created
        }
      }

      // Get the updated glossary data
      const { data: finalData } = await supabase
        .from("glossaries")
        .select()
        .eq("id", glossaryId)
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
    if (placeholderGlossaryId && supabaseForCleanup) {
      try {
        await supabaseForCleanup
          .from("glossaries")
          .delete()
          .eq("id", placeholderGlossaryId);
      } catch (cleanupErr) {
        console.error("Failed to clean up placeholder glossary:", cleanupErr);
      }
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate glossary from multiple files using Gemini",
      },
      { status: 500 },
    );
  }
}
