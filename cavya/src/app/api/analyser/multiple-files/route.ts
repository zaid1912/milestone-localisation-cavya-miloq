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
import { systemPrompt } from "@/utils/prompts/analyser.prompt";
import {
  ecryptFileContent,
  encryptGlossaryOrStyleguide,
} from "@/utils/encryption";
import { createAdminClient } from "@/utils/supabase/admin";
import { createMultiFileChunkPlan } from "@/utils/pdfChunking";

interface AnalyserMultipleFilesRequest {
  file_content: string[];
  revision_prompt?: string;
  user_id: string;
  file_names?: string[];
  file_types: string[];
  analyser_id?: string;
  previous_analyser: string;
  file_urls?: string[];
  MODEL: string;
  totalFileSize?: number;
}

export async function POST(request: NextRequest) {
  return streamWithHeartbeat(() => core(request));
}

async function core(request: NextRequest) {
  // Hoisted so the outer catch can clean up the placeholder row if the AI call throws.
  let placeholderAnalyserId: string | null = null;
  let supabaseForCleanup: Awaited<ReturnType<typeof createClient>> | null = null;

  try {
    const MODEL = await getActiveModel();
    const body: AnalyserMultipleFilesRequest = await request.json();

    const {
      file_content,
      revision_prompt = "",
      user_id,
      file_urls = [],
      file_names = [],
      file_types,
      analyser_id = "",
      previous_analyser,
      totalFileSize,
    } = body;

    console.log(
      "request received multiple files endpoint using sonnet for analyser: ",
      body
    );

    let input_tokens: number;
    let output_tokens: number;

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
    const isRevision = Boolean(analyser_id && revision_prompt);
    const supabase = await createClient();
    supabaseForCleanup = supabase;
    const adminClient = createAdminClient();

    // STEP 1: Pre-flight credit check and placeholder creation (no deduction yet)
    let analyserId = analyser_id;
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
          { status: 500 }
        );
      }

      if ((balanceRow.credits ?? 0) < 1) {
        return NextResponse.json(
          {
            error:
              "You don't have enough credits to generate an analysis. Please purchase more credits.",
          },
          { status: 400 }
        );
      }

      // Pick the primary file to represent the analyser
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

      // For new analyser creation, create a placeholder entry; credits are deducted AFTER generation succeeds.
      const { data: placeholderData, error: placeholderError } = await supabase
        .from("analysers")
        .insert([
          {
            user_id,
            file_name: primaryFileName,
            file_type: primaryFileType,
            fileUrl: primaryFileUrl,
            generated_text: "", // Will be updated after generation
            input_tokens: 0,
            output_tokens: 0,
            ai_provider: MODEL?.keyname || "",
            total_file_size: totalFileSize || 0,
            is_multiple_files: true,
            file_count: file_content.length,
          },
        ])
        .select()
        .single();

      if (placeholderError || !placeholderData) {
        console.error("Error creating placeholder analyser:", placeholderError);
        return NextResponse.json(
          { error: "Failed to initialize analyser creation" },
          { status: 500 }
        );
      }

      analyserId = placeholderData.analyser_id;
      placeholderAnalyserId = analyserId;

      // Store individual file contents in analyser_files table
      for (let i = 0; i < file_content.length; i++) {
        const encryptedFileContent = ecryptFileContent(
          file_content[i],
          user_id
        );

        await supabase.from("analyser_files").insert({
          analyser_id: analyserId,
          file_name: file_names[i] || `file_${i + 1}`,
          file_type: file_types[i] || "text/plain",
          file_url: file_urls[i] || null,
          file_content: encryptedFileContent,
        });
      }
    } else {
      // For revisions, check the revision count
      const { data: analyserData, error: analyserError } = await supabase
        .from("analysers")
        .select("revision_count")
        .eq("analyser_id", analyser_id)
        .single();

      if (analyserError) {
        console.error("Error fetching revision count:", analyserError);
        return NextResponse.json(
          { error: analyserError.message },
          { status: 500 }
        );
      }

      if (analyserData.revision_count + 1 > MAX_NUMBER_OF_REVISIONS) {
        return NextResponse.json(
          { error: "Maximum number of revisions reached" },
          { status: 400 }
        );
      }
    }

    const deductAnalyserCredits = async (): Promise<{
      error: string | null;
      remainingCredits?: number;
    }> => {
      const { error: creditError } = await adminClient.rpc(
        "deduct_credits_and_record_analyser_usage",
        {
          p_user_id: user_id,
          p_analyser_id: analyserId,
          p_credits_to_deduct: 1,
        }
      );
      if (creditError) {
        console.error("Post-generation credit deduction failed:", creditError);
        return {
          error: creditError.message.includes("insufficient credits")
            ? "You don't have enough credits to generate an analysis. Please purchase more credits."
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

    // STEP 2: CHECK IF CHUNKING IS NEEDED FOR LARGE PDFS
    // For multiple files, process each file separately and merge results
    // This avoids the 200k token limit issue with large PDFs
    const fileMetadata = file_content.map((_, index) => ({
      index,
      fileName: file_names?.[index] || `File ${index + 1}`,
      fileType: file_types?.[index] || "",
      fileSizeBytes: (totalFileSize || 0) / file_content.length, // Approximate per file
    }));

    const chunkPlan = createMultiFileChunkPlan(fileMetadata, "English");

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
        isRevision,
        revision_prompt,
        previous_analyser,
        analyserId,
        user_id,
        MODEL,
        supabase,
        deductAnalyserCredits,
        onSaveSuccess: () => {
          // Row now holds real content; don't clean it up on later failures.
          placeholderAnalyserId = null;
        },
        onSaveError: async () => {
          if (placeholderAnalyserId) {
            await supabase
              .from("analysers")
              .delete()
              .eq("analyser_id", placeholderAnalyserId);
            placeholderAnalyserId = null;
          }
        },
      });
    }

    const analyserTemplate = await fetchPromptFromDB(
      supabase,
      "analyser_template"
    );

    // Build the content string for all files
    const combinedContent = file_content
      .map((content, index) => {
        const fileName = file_names[index] || `File ${index + 1}`;
        return `=== ${fileName} ===\n\n${content}\n\n`;
      })
      .join("");

    // Check if any files are PDFs
    const hasPDFs = file_types.some((type) => type === "application/pdf");
    let resultText: string;

    if (hasPDFs) {
      // For PDF files, we'll use the PDF prompt but combine all content
      const promptTemplate = await fetchPromptFromDB(
        supabase,
        isRevision ? "analyser_revision_pdf_prompt" : "analyser_pdf_prompt"
      );

      if (!promptTemplate) {
        throw new Error(
          `Prompt not found for key: ${
            isRevision ? "analyser_revision_pdf_prompt" : "analyser_pdf_prompt"
          }`
        );
      }

      const payload = isRevision
        ? {
            ...(revision_prompt ? { revision_prompt } : {}),
            previous_analyser,
          }
        : {};

      const sanitizedPayload = Object.fromEntries(
        Object.entries(payload).map(([key, value]) => [
          key,
          String(value ?? ""),
        ])
      );
      const processedPrompt = processPromptTemplate(
        promptTemplate.preprompt_text,
        promptTemplate.prompt_text,
        sanitizedPayload
      );

      // For PDFs, we need to handle each file separately in the content array
      const contentArray = file_content.map((content, index) => {
        const fileName = file_names[index] || `File ${index + 1}`;
        if (file_types[index] === "application/pdf") {
          return {
            type: "document",
            source: {
              type: "url",
              url: content, // This should be the URL for PDF
            },
          };
        } else {
          return {
            type: "text",
            text: `=== ${fileName} ===\n\n${content}\n\n`,
          };
        }
      });

      // Add the prompt as the final text content
      contentArray.push({
        type: "text",
        text: processedPrompt + analyserTemplate.prompt_text,
      });

      const completion = await generateCompletion(
        MODEL?.keyname,
        8192,
        [
          {
            content: contentArray,
            role: "user",
          },
        ],
        MODEL.temperature_analyser || 0.1,
        systemPrompt()
      );

      resultText = completion?.content
        .map((block) => ("text" in block ? block.text : ""))
        .join("\n");

      input_tokens = completion?.usage?.input_tokens;
      output_tokens = completion?.usage?.output_tokens;
    } else {
      // For non-PDF files
      const promptTemplate = await fetchPromptFromDB(
        supabase,
        isRevision ? "analyser_revision_prompt" : "analyser_prompt"
      );

      const payload = isRevision
        ? {
            content: combinedContent,
            ...(revision_prompt ? { revision_prompt } : {}),
            previous_analyser,
          }
        : {
            content: combinedContent,
          };
      const sanitizedPayload = Object.fromEntries(
        Object.entries(payload).map(([key, value]) => [
          key,
          String(value ?? ""),
        ])
      );
      const processedPrompt = processPromptTemplate(
        promptTemplate.preprompt_text,
        promptTemplate.prompt_text,
        sanitizedPayload
      );

      const completion = await generateCompletion(
        MODEL?.keyname,
        8192,
        [
          {
            role: "user",
            content: processedPrompt + analyserTemplate.prompt_text,
          },
        ],
        MODEL.temperature_analyser || 0.1,
        systemPrompt()
      );

      resultText = completion?.content
        .map((block) => ("text" in block ? block.text : ""))
        .join("\n");

      input_tokens = completion?.usage?.input_tokens;
      output_tokens = completion?.usage?.output_tokens;
    }

    // Handle database operations
    if (isRevision) {
      // Insert revision record
      const encryptedAnalyserRevision = encryptGlossaryOrStyleguide(
        resultText,
        user_id
      );
      const { data: revisionData, error: revisionError } = await supabase
        .from("analyser_revisions")
        .insert([
          {
            analyser_id,
            user_id,
            revision_prompt,
            revision_generated_text: encryptedAnalyserRevision,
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

      // Get the updated revision count
      const { data: updatedAnalyser } = await supabase
        .from("analysers")
        .select("revision_count")
        .eq("analyser_id", analyser_id)
        .single();

      return NextResponse.json({
        result: resultText,
        revision_count: updatedAnalyser?.revision_count || 0,
        analyserRevision: revisionData,
      });
    } else {
      const encryptedAnalyser = encryptGlossaryOrStyleguide(
        resultText,
        user_id
      );

      // Update the placeholder analyser with actual generated content
      const { error: updateError } = await supabase
        .from("analysers")
        .update({
          generated_text: encryptedAnalyser,
          input_tokens,
          output_tokens,
        })
        .eq("analyser_id", analyserId);

      if (updateError) {
        console.error("Error updating analyser:", updateError);
        if (placeholderAnalyserId) {
          await supabase
            .from("analysers")
            .delete()
            .eq("analyser_id", placeholderAnalyserId);
          placeholderAnalyserId = null;
        }
        return NextResponse.json(
          { error: "Failed to save generated analysis" },
          { status: 500 }
        );
      }
      // Row now holds real content; don't clean it up on later failures.
      placeholderAnalyserId = null;

      const creditResult = await deductAnalyserCredits();
      if (creditResult.error) {
        return NextResponse.json(
          { error: creditResult.error },
          { status: 500 }
        );
      }
      remainingCredits = creditResult.remainingCredits;

      // Get the updated analyser data
      const { data: finalData } = await supabase
        .from("analysers")
        .select()
        .eq("analyser_id", analyserId)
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
    if (placeholderAnalyserId && supabaseForCleanup) {
      try {
        await supabaseForCleanup
          .from("analysers")
          .delete()
          .eq("analyser_id", placeholderAnalyserId);
      } catch (cleanupErr) {
        console.error("Failed to clean up placeholder analyser:", cleanupErr);
      }
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate analysis",
      },
      { status: 500 }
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
  isRevision: boolean;
  revision_prompt?: string;
  previous_analyser?: string;
  analyserId: string;
  user_id: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  MODEL: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  deductAnalyserCredits: () => Promise<{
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
    isRevision,
    revision_prompt,
    previous_analyser,
    analyserId,
    user_id,
    MODEL,
    supabase,
    deductAnalyserCredits,
    onSaveSuccess,
    onSaveError,
  } = params;

  console.log(`Processing ${file_content.length} files separately...`);

  const analysisResults: string[] = [];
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
      const result = await processSingleFile({
        pdfUrl: content,
        fileName,
        fileIndex: i,
        totalFiles: file_content.length,
        isRevision,
        revision_prompt,
        previous_analyser,
        MODEL,
        supabase,
        fileNote: `Analyze this document: ${fileName}. This is file ${
          i + 1
        } of ${file_content.length} total files.`,
      });

      analysisResults.push(result.analysis);
      totalInputTokens += result.input_tokens;
      totalOutputTokens += result.output_tokens;

      console.log(
        `Completed ${fileName}: ${result.input_tokens} input tokens, ${result.output_tokens} output tokens`
      );
    } else {
      // Process non-PDF files
      const result = await processSingleFile({
        textContent: content,
        fileName,
        fileIndex: i,
        totalFiles: file_content.length,
        isRevision,
        revision_prompt,
        previous_analyser,
        MODEL,
        supabase,
        fileNote: `Analyze this document: ${fileName}. This is file ${
          i + 1
        } of ${file_content.length} total files.`,
      });

      analysisResults.push(result.analysis);
      totalInputTokens += result.input_tokens;
      totalOutputTokens += result.output_tokens;
    }
  }

  // Combine all analyses
  console.log(`Combining ${analysisResults.length} analyses...`);

  const combinedAnalysis = analysisResults
    .map((analysis, index) => {
      const fileName = file_names?.[index] || `File ${index + 1}`;
      return `### Analysis of ${fileName}\n\n${analysis}\n\n---\n`;
    })
    .join("\n");

  console.log(`Combined analysis length: ${combinedAnalysis.length} characters`);

  // Encrypt and save
  const encryptedAnalysis = encryptGlossaryOrStyleguide(
    combinedAnalysis,
    user_id
  );

  const { error: updateError } = await supabase
    .from("analysers")
    .update({
      generated_text: encryptedAnalysis,
      input_tokens: totalInputTokens,
      output_tokens: totalOutputTokens,
    })
    .eq("analyser_id", analyserId);

  if (updateError) {
    console.error("Error updating analyser:", updateError);
    await onSaveError();
    return NextResponse.json(
      { error: "Failed to save generated analysis" },
      { status: 500 }
    );
  }
  onSaveSuccess();

  const creditResult = await deductAnalyserCredits();
  if (creditResult.error) {
    return NextResponse.json(
      { error: creditResult.error },
      { status: 500 }
    );
  }

  // Get the updated analyser data
  const { data: finalData } = await supabase
    .from("analysers")
    .select()
    .eq("analyser_id", analyserId)
    .single();

  return NextResponse.json({
    result: combinedAnalysis,
    data: [finalData],
    revision_count: 0,
    remainingCredits: creditResult.remainingCredits,
    chunking: {
      totalFiles: file_content.length,
      processedSeparately: analysisResults.length,
      summary: `Processed ${analysisResults.length} files separately and combined results`,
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
  isRevision: boolean;
  revision_prompt?: string;
  previous_analyser?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  MODEL: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  fileNote?: string;
}): Promise<{
  analysis: string;
  input_tokens: number;
  output_tokens: number;
}> {
  const {
    pdfUrl,
    textContent,
    isRevision,
    revision_prompt,
    previous_analyser,
    MODEL,
    supabase,
    fileNote,
  } = params;

  // Fetch analyser template
  const analyserTemplate = await fetchPromptFromDB(
    supabase,
    "analyser_template"
  );

  let completion;

  if (pdfUrl) {
    // Process PDF file
    const promptTemplate = await fetchPromptFromDB(
      supabase,
      isRevision ? "analyser_revision_pdf_prompt" : "analyser_pdf_prompt"
    );

    const payload = isRevision
      ? {
          ...(revision_prompt ? { revision_prompt } : {}),
          previous_analyser: previous_analyser || "",
        }
      : {};

    const sanitizedPayload = Object.fromEntries(
      Object.entries(payload).map(([key, value]) => [key, String(value ?? "")])
    );

    const processedPrompt = processPromptTemplate(
      promptTemplate.preprompt_text,
      promptTemplate.prompt_text,
      sanitizedPayload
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
          ? `${fileNote}\n\n${processedPrompt}\n\n${analyserTemplate.prompt_text}`
          : `${processedPrompt}\n\n${analyserTemplate.prompt_text}`,
      },
    ];

    completion = await generateCompletion(
      MODEL?.keyname,
      8192,
      [{ role: "user", content: messageContent }],
      MODEL.temperature_analyser || 0.1,
      systemPrompt()
    );
  } else if (textContent) {
    // Process text file
    const promptTemplate = await fetchPromptFromDB(
      supabase,
      isRevision ? "analyser_revision_prompt" : "analyser_prompt"
    );

    const payload = isRevision
      ? {
          content: textContent,
          ...(revision_prompt ? { revision_prompt } : {}),
          previous_analyser: previous_analyser || "",
        }
      : {
          content: textContent,
        };

    const sanitizedPayload = Object.fromEntries(
      Object.entries(payload).map(([key, value]) => [key, String(value ?? "")])
    );

    const processedPrompt = processPromptTemplate(
      promptTemplate.preprompt_text,
      promptTemplate.prompt_text,
      sanitizedPayload
    );

    const finalPrompt = fileNote
      ? `${fileNote}\n\n${processedPrompt}\n\n${analyserTemplate.prompt_text}`
      : `${processedPrompt}\n\n${analyserTemplate.prompt_text}`;

    completion = await generateCompletion(
      MODEL?.keyname,
      8192,
      [{ role: "user", content: finalPrompt }],
      MODEL.temperature_analyser || 0.1,
      systemPrompt()
    );
  } else {
    throw new Error("Either pdfUrl or textContent must be provided");
  }

  const resultText = completion?.content
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((block: any) => ("text" in block ? block.text : ""))
    .join("\n");

  return {
    analysis: resultText,
    input_tokens: completion?.usage?.input_tokens || 0,
    output_tokens: completion?.usage?.output_tokens || 0,
  };
}
