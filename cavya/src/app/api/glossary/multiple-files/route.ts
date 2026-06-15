import { NextResponse } from "next/server";
import { streamWithHeartbeat } from "@/lib/streamWithHeartbeat";
import { NextRequest } from "next/server";
import { MAX_NUMBER_OF_REVISIONS } from "@/utils/constants";
import { getActiveModel } from "@/utils/modelLoader";
import {
  fetchPromptFromDB,
  generateCompletion,
  processPromptTemplate,
} from "@/lib/sharedBackendFunctions";
import { systemPrompt } from "@/utils/prompts/glossary.prompt";
import { getDocDescriptionByValue } from "@/lib/actions/doctype-actions";
import { createClient } from "@/utils/supabase/server";
import {
  ecryptFileContent,
  encryptGlossaryOrStyleguide,
} from "@/utils/encryption";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  generateChunkMetadata,
  mergeGlossaries,
  shouldChunkTextContent,
  splitTextIntoChunks,
  type MultiFileChunkPlan,
} from "@/utils/pdfChunking";

export async function POST(request: NextRequest) {
  return streamWithHeartbeat(() => core(request));
}

async function core(request: NextRequest) {
  // Hoisted so the outer catch can clean up the placeholder row if the AI call throws.
  let placeholderGlossaryId: string | null = null;
  let supabaseForCleanup: Awaited<ReturnType<typeof createClient>> | null = null;

  try {
    const MODEL = await getActiveModel();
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
      glossary_id = "",
      previous_glossary,
      totalFileSize,
    } = await request.json();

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
            ai_provider: MODEL?.keyname || "",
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
        source_language,
        target_languages,
        documentType,
        docTypeDescription,
        isRevision,
        revision_prompt,
        previous_glossary,
        glossaryId,
        user_id,
        MODEL,
        supabase,
        deductGlossaryCredits,
        onSaveSuccess: () => {
          // Row now holds real content; don't clean it up on later failures.
          placeholderGlossaryId = null;
        },
        onSaveError: async () => {
          if (placeholderGlossaryId) {
            await supabase
              .from("glossaries")
              .delete()
              .eq("id", placeholderGlossaryId);
            placeholderGlossaryId = null;
          }
        },
      });
    }

    // Continue with normal processing if no chunking needed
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

    // If we have PDF files, we need to handle them differently
    if (pdfFiles.length > 0) {
      const promptTemplate = await fetchPromptFromDB(
        supabase,
        isRevision ? "revised_glossary_pdf_prompt" : "glossary_pdf_prompt",
      );

      const payload = isRevision
        ? {
            documentType: String(documentType),
            previous_glossary: previous_glossary
              ? String(previous_glossary)
              : "",
            revision_prompt: revision_prompt ? String(revision_prompt) : "",
            target_languages: Array.isArray(target_languages)
              ? target_languages.join(", ")
              : String(target_languages),
            source_language: String(source_language),
            content: combinedTextContent, // Include text file content in prompt
          }
        : {
            documentType: String(documentType),
            content: combinedTextContent,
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

      // Create message content with documents for PDFs
      const messageContent = [];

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

      // Add prompt text
      messageContent.push({ type: "text", text: processedPrompt });
      // Generate completion using documents format for PDFs
      completion = await generateCompletion(
        MODEL?.keyname,
        16384,
        [{ role: "user", content: messageContent }],
        MODEL.temperature_glossary,
        systemPrompt(),
        0, // No continuations for glossary
      );
      input_tokens = completion?.usage?.input_tokens;
      output_tokens = completion?.usage?.output_tokens;
    } else {
      // For regular text files only
      const promptTemplate = await fetchPromptFromDB(
        supabase,
        isRevision ? "revised_glossary_prompt" : "glossary_prompt",
      );

      const payload = isRevision
        ? {
            documentType: String(documentType),
            previous_glossary: previous_glossary
              ? String(previous_glossary)
              : "",
            revision_prompt: revision_prompt ? String(revision_prompt) : "",
            target_languages: Array.isArray(target_languages)
              ? target_languages.join(", ")
              : String(target_languages),
            source_language: String(source_language),
          }
        : {
            documentType: String(documentType),
            content: combinedTextContent,
            target_languages: Array.isArray(target_languages)
              ? target_languages.join(", ")
              : String(target_languages),
            source_language: source_language,
          };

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

      completion = await generateCompletion(
        MODEL?.keyname,
        16384,
        [{ role: "user", content: processedPrompt }],
        MODEL.temperature_glossary,
        systemPrompt(),
        0, // No continuations for glossary
      );
    }

    input_tokens = completion?.usage?.input_tokens;
    output_tokens = completion?.usage?.output_tokens;
    const resultText = completion?.content
      .map((block) => ("text" in block ? block.text : ""))
      .join("\n");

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
      // Directly increment the revision count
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
            : "Failed to generate glossary from multiple files",
      },
      { status: 500 },
    );
  }
}

/**
 * Process multiple PDF files separately to avoid token limit issues
 * Each PDF is processed individually and results are merged
 */
async function processMultiplePDFsSeparately(params: {
  file_content: string[];
  file_types: string[];
  file_names?: string[];
  file_urls: string[];
  source_language: string;
  target_languages: string[];
  documentType: string;
  docTypeDescription: string;
  isRevision: boolean;
  revision_prompt?: string;
  previous_glossary?: string;
  glossaryId: string;
  user_id: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  MODEL: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  deductGlossaryCredits: () => Promise<{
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
    source_language,
    target_languages,
    documentType,
    docTypeDescription,
    isRevision,
    revision_prompt,
    previous_glossary,
    glossaryId,
    user_id,
    MODEL,
    supabase,
    deductGlossaryCredits,
    onSaveSuccess,
    onSaveError,
  } = params;

  console.log(`Processing ${file_content.length} files in parallel...`);

  // Build an array of promises — one per file. Large files are split into chunks
  // internally but each file's chunks run sequentially (to avoid too many parallel calls).
  const filePromises = file_content.map(async (content, i) => {
    const fileType = file_types[i];
    const fileName = file_names?.[i] || `File ${i + 1}`;

    console.log(`Processing file ${i + 1}/${file_content.length}: ${fileName}`);

    if (fileType === "application/pdf") {
      const result = await processSingleChunk({
        pdfUrl: content,
        fileName,
        chunkIndex: i,
        totalChunks: file_content.length,
        source_language,
        target_languages,
        documentType,
        docTypeDescription,
        isRevision,
        revision_prompt,
        previous_glossary,
        MODEL,
        supabase,
        chunkNote: `Extract a comprehensive glossary from this document: ${fileName}. This is file ${
          i + 1
        } of ${file_content.length} total files.`,
      });

      console.log(
        `Completed ${fileName}: ${result.input_tokens} input tokens, ${result.output_tokens} output tokens`,
      );
      return [result];
    }

    // Text file (DOCX, TXT, CSV, etc.) — chunk if large
    const chunkCheck = shouldChunkTextContent(content, source_language);

    if (chunkCheck.shouldChunk) {
      console.log(
        `  File "${fileName}" is large (${chunkCheck.estimatedTokens} tokens), splitting into ${chunkCheck.totalChunks} chunks...`,
      );

      const textChunks = splitTextIntoChunks(
        content,
        source_language,
        chunkCheck.totalChunks,
      );

      // Process chunks of this file sequentially (to avoid too many parallel API calls)
      const chunkResults = [];
      for (let j = 0; j < textChunks.length; j++) {
        const chunkResult = await processSingleChunk({
          textContent: textChunks[j],
          fileName,
          chunkIndex: j,
          totalChunks: textChunks.length,
          source_language,
          target_languages,
          documentType,
          docTypeDescription,
          isRevision,
          revision_prompt,
          previous_glossary,
          MODEL,
          supabase,
          chunkNote: `Extract glossary terms from this section of "${fileName}". This is part ${
            j + 1
          } of ${textChunks.length}.`,
        });
        chunkResults.push(chunkResult);
      }

      console.log(`Completed ${fileName} (${chunkResults.length} chunks)`);
      return chunkResults;
    }

    // Small text file — single call
    const result = await processSingleChunk({
      textContent: content,
      fileName,
      chunkIndex: i,
      totalChunks: file_content.length,
      source_language,
      target_languages,
      documentType,
      docTypeDescription,
      isRevision,
      revision_prompt,
      previous_glossary,
      MODEL,
      supabase,
      chunkNote: `Extract a comprehensive glossary from this document: ${fileName}. This is file ${
        i + 1
      } of ${file_content.length} total files.`,
    });

    console.log(
      `Completed ${fileName}: ${result.input_tokens} input tokens, ${result.output_tokens} output tokens`,
    );
    return [result];
  });

  // Run all files in parallel, flatten results
  const fileResults = await Promise.all(filePromises);
  const allResults = fileResults.flat();

  const glossaryResults = allResults.map((r) => r.glossary);
  const totalInputTokens = allResults.reduce(
    (sum, r) => sum + r.input_tokens,
    0,
  );
  const totalOutputTokens = allResults.reduce(
    (sum, r) => sum + r.output_tokens,
    0,
  );

  // Merge all glossaries
  console.log(`Merging ${glossaryResults.length} glossaries...`);
  console.log(
    `Individual glossary lengths:`,
    glossaryResults.map((g) => g.length),
  );

  const mergedGlossary = mergeGlossaries(
    glossaryResults,
    source_language,
    target_languages,
  );

  console.log(`Merged glossary length: ${mergedGlossary.length} characters`);
  console.log(
    `Merged glossary preview (first 1000 chars): ${mergedGlossary.substring(
      0,
      1000,
    )}...`,
  );

  // Encrypt and save
  const encryptedGlossary = encryptGlossaryOrStyleguide(
    mergedGlossary,
    user_id,
  );

  const { error: updateError } = await supabase
    .from("glossaries")
    .update({
      generated_glossary: encryptedGlossary,
      input_tokens: totalInputTokens,
      output_tokens: totalOutputTokens,
    })
    .eq("id", glossaryId);

  if (updateError) {
    console.error("Error updating glossary:", updateError);
    await onSaveError();
    return NextResponse.json(
      { error: "Failed to save generated glossary" },
      { status: 500 },
    );
  }
  onSaveSuccess();

  const creditResult = await deductGlossaryCredits();
  if (creditResult.error) {
    return NextResponse.json(
      { error: creditResult.error },
      { status: 500 },
    );
  }

  // Get the updated glossary data
  const { data: finalData } = await supabase
    .from("glossaries")
    .select()
    .eq("id", glossaryId)
    .single();

  return NextResponse.json({
    result: mergedGlossary,
    data: [finalData],
    revision_count: 0,
    remainingCredits: creditResult.remainingCredits,
    chunking: {
      totalFiles: file_content.length,
      mergedFrom: glossaryResults.length,
      summary: `Processed ${glossaryResults.length} files separately and merged results`,
    },
  });
}

/**
 * Process a chunked PDF request by splitting large PDFs and merging results
 * NOTE: Currently not used - we process multiple PDFs separately instead
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function processChunkedRequest(params: {
  chunkPlan: MultiFileChunkPlan;
  file_content: string[];
  file_types: string[];
  file_names?: string[];
  file_urls: string[];
  source_language: string;
  target_languages: string[];
  documentType: string;
  docTypeDescription: string;
  isRevision: boolean;
  revision_prompt?: string;
  previous_glossary?: string;
  glossaryId: string;
  user_id: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  MODEL: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
}): Promise<NextResponse> {
  const {
    chunkPlan,
    file_content,
    file_types,
    source_language,
    target_languages,
    documentType,
    docTypeDescription,
    isRevision,
    revision_prompt,
    previous_glossary,
    glossaryId,
    user_id,
    MODEL,
    supabase,
  } = params;

  console.log(`Processing ${chunkPlan.totalChunks} chunks...`);

  const glossaryChunks: string[] = [];
  let totalInputTokens = 0;
  let totalOutputTokens = 0;

  // Process each file that needs chunking
  for (const filePlan of chunkPlan.files) {
    if (!filePlan.plan.shouldChunk) {
      // Process non-chunked files normally (text files)
      const fileIndex = filePlan.index;
      const content = file_content[fileIndex];

      // If it's a PDF that doesn't need chunking, process it whole
      if (file_types[fileIndex] === "application/pdf") {
        const chunkResult = await processSingleChunk({
          pdfUrl: content,
          fileName: filePlan.fileName,
          chunkIndex: 0,
          totalChunks: 1,
          source_language,
          target_languages,
          documentType,
          docTypeDescription,
          isRevision,
          revision_prompt,
          previous_glossary,
          MODEL,
          supabase,
        });

        glossaryChunks.push(chunkResult.glossary);
        totalInputTokens += chunkResult.input_tokens;
        totalOutputTokens += chunkResult.output_tokens;
      }
    } else {
      // Process chunked PDFs
      const chunks = generateChunkMetadata(
        filePlan.index,
        filePlan.fileName,
        filePlan.fileSizeBytes,
        filePlan.plan.totalChunks,
      );

      for (const chunk of chunks) {
        console.log(
          `Processing ${filePlan.fileName} chunk ${chunk.chunkIndex + 1}/${
            chunk.totalChunks
          }...`,
        );

        // For now, we'll process the whole PDF but indicate it's chunked
        // In a full implementation, you'd use byte ranges with the PDF API
        const pdfUrl = file_content[chunk.fileIndex];

        const chunkResult = await processSingleChunk({
          pdfUrl,
          fileName: chunk.fileName,
          chunkIndex: chunk.chunkIndex,
          totalChunks: chunk.totalChunks,
          source_language,
          target_languages,
          documentType,
          docTypeDescription,
          isRevision,
          revision_prompt,
          previous_glossary,
          MODEL,
          supabase,
          // Add chunk-specific prompt instructions
          chunkNote: chunk.isLastChunk
            ? `This is the final section (${chunk.chunkIndex + 1}/${
                chunk.totalChunks
              }) of ${
                chunk.fileName
              }. Extract ALL glossary terms from this section.`
            : `This is section ${chunk.chunkIndex + 1}/${
                chunk.totalChunks
              } of ${
                chunk.fileName
              }. Extract ALL glossary terms from this section. More sections will follow.`,
        });

        glossaryChunks.push(chunkResult.glossary);
        totalInputTokens += chunkResult.input_tokens;
        totalOutputTokens += chunkResult.output_tokens;
      }
    }
  }

  // Merge all glossary chunks
  console.log(`Merging ${glossaryChunks.length} glossary chunks...`);
  const mergedGlossary = mergeGlossaries(
    glossaryChunks,
    source_language,
    target_languages,
  );

  // Encrypt and save
  const encryptedGlossary = encryptGlossaryOrStyleguide(
    mergedGlossary,
    user_id,
  );

  const { error: updateError } = await supabase
    .from("glossaries")
    .update({
      generated_glossary: encryptedGlossary,
      input_tokens: totalInputTokens,
      output_tokens: totalOutputTokens,
    })
    .eq("id", glossaryId);

  if (updateError) {
    console.error("Error updating glossary:", updateError);
    return NextResponse.json(
      { error: "Failed to save generated glossary" },
      { status: 500 },
    );
  }

  // Get the updated glossary data
  const { data: finalData } = await supabase
    .from("glossaries")
    .select()
    .eq("id", glossaryId)
    .single();

  // Get updated credit balance
  const adminClient = createAdminClient();
  const { data: userData } = await adminClient
    .from("user_meta")
    .select("credits")
    .eq("id", user_id)
    .single();

  return NextResponse.json({
    result: mergedGlossary,
    data: [finalData],
    revision_count: 0,
    remainingCredits: userData?.credits,
    chunking: {
      totalChunks: chunkPlan.totalChunks,
      mergedFrom: glossaryChunks.length,
      summary: chunkPlan.summary,
    },
  });
}

/**
 * Process a single chunk (PDF or text content)
 */
async function processSingleChunk(params: {
  pdfUrl?: string;
  textContent?: string;
  fileName: string;
  chunkIndex: number;
  totalChunks: number;
  source_language: string;
  target_languages: string[];
  documentType: string;
  docTypeDescription: string;
  isRevision: boolean;
  revision_prompt?: string;
  previous_glossary?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  MODEL: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  chunkNote?: string;
}): Promise<{
  glossary: string;
  input_tokens: number;
  output_tokens: number;
}> {
  const {
    pdfUrl,
    textContent,
    source_language,
    target_languages,
    documentType,
    docTypeDescription,
    isRevision,
    revision_prompt,
    previous_glossary,
    MODEL,
    supabase,
    chunkNote,
  } = params;

  // Determine prompt key based on file type and revision status
  const isPdf = Boolean(pdfUrl);
  const promptKey = isRevision
    ? isPdf
      ? "revised_glossary_pdf_prompt"
      : "revised_glossary_prompt"
    : isPdf
      ? "glossary_pdf_prompt"
      : "glossary_prompt";

  const promptTemplate = await fetchPromptFromDB(supabase, promptKey);

  // Build payload
  const payload = isRevision
    ? {
        documentType: String(documentType),
        previous_glossary: previous_glossary ? String(previous_glossary) : "",
        revision_prompt: revision_prompt ? String(revision_prompt) : "",
        target_languages: Array.isArray(target_languages)
          ? target_languages.join(", ")
          : String(target_languages),
        source_language: String(source_language),
        content: textContent || "",
      }
    : {
        documentType: String(documentType),
        content: textContent || "",
        source_language: String(source_language),
        target_languages: Array.isArray(target_languages)
          ? target_languages.join(", ")
          : String(target_languages),
      };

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

  const promptWithNote = chunkNote
    ? `${chunkNote}\n\n${processedPrompt}`
    : processedPrompt;

  let completion;

  if (isPdf) {
    // PDF: use document URL format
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
        text: promptWithNote,
      },
    ];

    completion = await generateCompletion(
      MODEL?.keyname,
      16384,
      [{ role: "user", content: messageContent }],
      MODEL.temperature_glossary,
      systemPrompt(),
      0, // No continuations for glossary
    );
  } else {
    // Text: content is already embedded in the prompt via ${content} variable
    completion = await generateCompletion(
      MODEL?.keyname,
      16384,
      [{ role: "user", content: promptWithNote }],
      MODEL.temperature_glossary,
      systemPrompt(),
      0, // No continuations for glossary
    );
  }

  const resultText = completion?.content
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((block: any) => ("text" in block ? block.text : ""))
    .join("\n");

  return {
    glossary: resultText,
    input_tokens: completion?.usage?.input_tokens || 0,
    output_tokens: completion?.usage?.output_tokens || 0,
  };
}
