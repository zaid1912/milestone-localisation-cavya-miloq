import { NextResponse } from "next/server";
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
  createMultiFileChunkPlan,
  generateChunkMetadata,
  mergeGlossaries,
  type MultiFileChunkPlan,
} from "@/utils/pdfChunking";

export async function POST(request: NextRequest) {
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
        { status: 400 }
      );
    }

    // Check if this is a revision or initial creation
    const isRevision = Boolean(glossary_id && revision_prompt);
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const user_id = user?.id;
    if (!user_id) {
      return NextResponse.json(
        { error: "User ID is required for encryption" },
        { status: 400 }
      );
    }

    // STEP 1: DEDUCT CREDITS FIRST (for new glossary creation only)
    let glossaryId = glossary_id;
    let remainingCredits;

    if (!isRevision) {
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

      // For new glossary creation, create a placeholder entry and deduct credits immediately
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
          { status: 500 }
        );
      }

      glossaryId = placeholderData.id;

      // Now deduct credits using RPC - THIS HAPPENS BEFORE ANY AI GENERATION
      const adminClient = createAdminClient();
      const { error: creditError } = await adminClient.rpc(
        "deduct_credits_and_record_usage",
        {
          p_user_id: user_id,
          p_glossary_id: glossaryId,
          p_credits_to_deduct: 1,
        }
      );

      if (creditError) {
        console.error("Credit deduction error:", creditError);
        // Delete the placeholder glossary since credit deduction failed
        await supabase.from("glossaries").delete().eq("id", glossaryId);

        if (creditError.message.includes("insufficient credits")) {
          return NextResponse.json(
            {
              error:
                "You don't have enough credits to generate a glossary. Please purchase more credits.",
            },
            { status: 400 }
          );
        }

        return NextResponse.json(
          { error: "Failed to process credits. Please try again later." },
          { status: 500 }
        );
      }

      // Get updated credit balance
      const { data: userData } = await adminClient
        .from("user_meta")
        .select("credits")
        .eq("id", user_id)
        .single();

      remainingCredits = userData?.credits;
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
          { status: 500 }
        );
      }

      if (glossaryData.revision_count + 1 > MAX_NUMBER_OF_REVISIONS) {
        return NextResponse.json(
          { error: "Maximum number of revisions reached" },
          { status: 400 }
        );
      }
    }

    const docTypeDescription = await getDocDescriptionByValue(documentType);

    // STEP 2: CHECK IF CHUNKING IS NEEDED FOR LARGE PDFS
    // For multiple files, process each file separately and merge results
    // This avoids the 200k token limit issue with large Russian PDFs
    const fileMetadata = file_content.map((_, index) => ({
      index,
      fileName: file_names?.[index] || `File ${index + 1}`,
      fileType: file_types?.[index] || "",
      fileSizeBytes: totalFileSize / file_content.length, // Approximate per file
    }));

    const chunkPlan = createMultiFileChunkPlan(fileMetadata, source_language);

    // If we have multiple PDF files, process each one separately and merge
    const pdfCount = file_types.filter(
      (type: string) => type === "application/pdf"
    ).length;

    if (pdfCount > 1 && chunkPlan.requiresChunking) {
      console.log(
        `Processing ${pdfCount} PDF files separately to avoid token limits...`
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
        isRevision ? "revised_glossary_pdf_prompt" : "glossary_pdf_prompt"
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
        Object.entries(payload).map(([key, value]) => [key, value ?? ""])
      );

      const processedPrompt = isRevision
        ? processPromptTemplate(
            promptTemplate.preprompt_text,
            promptTemplate.prompt_text,
            sanitizedPayload
          )
        : processPromptTemplate(
            promptTemplate.preprompt_text,
            promptTemplate.prompt_text,
            sanitizedPayload,
            docTypeDescription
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
        systemPrompt()
      );
      input_tokens = completion?.usage?.input_tokens;
      output_tokens = completion?.usage?.output_tokens;
    } else {
      // For regular text files only
      const promptTemplate = await fetchPromptFromDB(
        supabase,
        isRevision ? "revised_glossary_prompt" : "glossary_prompt"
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
        Object.entries(payload).map(([key, value]) => [key, value ?? ""])
      );

      const processedPrompt = isRevision
        ? processPromptTemplate(
            promptTemplate.preprompt_text,
            promptTemplate.prompt_text,
            sanitizedPayload
          )
        : processPromptTemplate(
            promptTemplate.preprompt_text,
            promptTemplate.prompt_text,
            sanitizedPayload,
            docTypeDescription
          );

      completion = await generateCompletion(
        MODEL?.keyname,
        16384, // Increased token limit for multiple files
        [{ role: "user", content: processedPrompt }],
        MODEL.temperature_glossary,
        systemPrompt()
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
        user_id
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
          { status: 500 }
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
          { status: 500 }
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
        user_id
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
        return NextResponse.json(
          { error: "Failed to save generated glossary" },
          { status: 500 }
        );
      }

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
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate glossary from multiple files",
      },
      { status: 500 }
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
  } = params;

  console.log(`Processing ${file_content.length} files separately...`);

  const glossaryResults: string[] = [];
  let totalInputTokens = 0;
  let totalOutputTokens = 0;

  // Process each file individually
  for (let i = 0; i < file_content.length; i++) {
    const fileType = file_types[i];
    const fileName = file_names?.[i] || `File ${i + 1}`;
    const content = file_content[i];

    console.log(`Processing file ${i + 1}/${file_content.length}: ${fileName}`);

    // Only process PDF files individually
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

      glossaryResults.push(result.glossary);
      totalInputTokens += result.input_tokens;
      totalOutputTokens += result.output_tokens;

      console.log(
        `Completed ${fileName}: ${result.input_tokens} input tokens, ${result.output_tokens} output tokens`
      );
      console.log(
        `Glossary preview (first 500 chars): ${result.glossary.substring(
          0,
          500
        )}...`
      );
    }
  }

  // Merge all glossaries
  console.log(`Merging ${glossaryResults.length} glossaries...`);
  console.log(
    `Individual glossary lengths:`,
    glossaryResults.map((g) => g.length)
  );

  const mergedGlossary = mergeGlossaries(
    glossaryResults,
    source_language,
    target_languages
  );

  console.log(`Merged glossary length: ${mergedGlossary.length} characters`);
  console.log(
    `Merged glossary preview (first 1000 chars): ${mergedGlossary.substring(
      0,
      1000
    )}...`
  );

  // Encrypt and save
  const encryptedGlossary = encryptGlossaryOrStyleguide(
    mergedGlossary,
    user_id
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
      { status: 500 }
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
        filePlan.plan.totalChunks
      );

      for (const chunk of chunks) {
        console.log(
          `Processing ${filePlan.fileName} chunk ${chunk.chunkIndex + 1}/${
            chunk.totalChunks
          }...`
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
    target_languages
  );

  // Encrypt and save
  const encryptedGlossary = encryptGlossaryOrStyleguide(
    mergedGlossary,
    user_id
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
      { status: 500 }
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
 * Process a single chunk of a PDF
 */
async function processSingleChunk(params: {
  pdfUrl: string;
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

  // Fetch prompt template
  const promptTemplate = await fetchPromptFromDB(
    supabase,
    isRevision ? "revised_glossary_pdf_prompt" : "glossary_pdf_prompt"
  );

  // Build payload - don't include chunk note in content field as it's added to the message
  const payload = isRevision
    ? {
        documentType: String(documentType),
        previous_glossary: previous_glossary ? String(previous_glossary) : "",
        revision_prompt: revision_prompt ? String(revision_prompt) : "",
        target_languages: Array.isArray(target_languages)
          ? target_languages.join(", ")
          : String(target_languages),
        source_language: String(source_language),
        content: "",
      }
    : {
        documentType: String(documentType),
        content: "",
        source_language: String(source_language),
        target_languages: Array.isArray(target_languages)
          ? target_languages.join(", ")
          : String(target_languages),
      };

  const sanitizedPayload = Object.fromEntries(
    Object.entries(payload).map(([key, value]) => [key, value ?? ""])
  );

  const processedPrompt = isRevision
    ? processPromptTemplate(
        promptTemplate.preprompt_text,
        promptTemplate.prompt_text,
        sanitizedPayload
      )
    : processPromptTemplate(
        promptTemplate.preprompt_text,
        promptTemplate.prompt_text,
        sanitizedPayload,
        docTypeDescription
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
      text: chunkNote ? `${chunkNote}\n\n${processedPrompt}` : processedPrompt,
    },
  ];

  // Generate completion
  const completion = await generateCompletion(
    MODEL?.keyname,
    16384,
    [{ role: "user", content: messageContent }],
    MODEL.temperature_glossary,
    systemPrompt()
  );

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
