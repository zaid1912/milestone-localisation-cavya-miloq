import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { MAX_NUMBER_OF_REVISIONS } from "@/utils/constants";
import { SupabaseClient } from "@supabase/supabase-js";
import { StyleGuideData } from "@/types/styleguide.types";
import {
  fetchPromptFromDB,
  getAssistant,
  processPromptTemplate,
} from "@/lib/sharedBackendFunctions";
import OpenAI from "openai";
import { customLog } from "@/utils/customlog";
import fs from "fs";
import { createReadStream } from "fs";
import path from "path";
import axios from "axios";
import {
  ecryptFileContent,
  encryptGlossaryOrStyleguide,
} from "@/utils/encryption";
const openai = new OpenAI({ apiKey: process.env.NEXT_PUBLIC_OPENAI_API_KEY });

async function saveStyleGuideToDB(
  supabase: SupabaseClient,
  data: StyleGuideData
) {
  const { data: dbData, error } = await supabase
    .from("style_guides")
    .insert([data])
    .select();
  if (error) console.error("Database error:", error);
  return dbData;
}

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
  file_urls?: string[];
  thread_id?: string; // Add thread_id to request interface
  MODEL: string;
}

async function uploadFileWithRetry(
  openai: OpenAI,
  filePath: string,
  maxRetries = 3,
  baseDelay = 2000
): Promise<OpenAI.Files.FileObject | null> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      customLog(
        `📤 Upload attempt ${attempt}/${maxRetries} for file: ${filePath}`
      );

      const uploadedFile = await openai.files.create({
        file: createReadStream(filePath),
        purpose: "assistants",
      });

      customLog(
        `✅ File uploaded successfully on attempt ${attempt}, id: ${uploadedFile.id}`
      );
      return uploadedFile;
    } catch (error) {
      customLog(`❌ Upload attempt ${attempt} failed:`, error);

      if (attempt === maxRetries) {
        customLog(
          `❌ All ${maxRetries} upload attempts failed for file: ${filePath}`
        );
        return null;
      }

      // Exponential backoff with jitter
      const delay = baseDelay * Math.pow(2, attempt - 1) + Math.random() * 1000;
      customLog(`⏳ Waiting ${delay}ms before retry...`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return null;
}

// Improved file download with better error handling
async function downloadFileWithRetry(
  url: string,
  maxRetries = 3,
  timeout = 30000
): Promise<Buffer | null> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      customLog(`📥 Download attempt ${attempt}/${maxRetries} for URL: ${url}`);

      const response = await axios.get(url, {
        responseType: "arraybuffer",
        timeout: timeout,
        maxContentLength: 50 * 1024 * 1024, // 50MB limit
        maxBodyLength: 50 * 1024 * 1024,
      });

      customLog(
        `✅ File downloaded successfully on attempt ${attempt}, size: ${response.data.length} bytes`
      );
      return Buffer.from(response.data);
    } catch (error) {
      customLog(`❌ Download attempt ${attempt} failed:`, error);

      if (attempt === maxRetries) {
        customLog(
          `❌ All ${maxRetries} download attempts failed for URL: ${url}`
        );
        return null;
      }

      const delay = 2000 * attempt + Math.random() * 1000;
      customLog(`⏳ Waiting ${delay}ms before retry...`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return null;
}

export async function POST(request: NextRequest) {
  const startTime = Date.now();

  try {
    customLog("📄 Parsing request body");
    const body: StyleGuideMultipleFilesRequest = await request.json();

    const {
      file_content,
      target_languages,
      source_language,
      documentType,
      client,
      audience,
      revision_prompt = "",
      user_id,
      file_names = [],
      file_types,
      style_guide_id = "",
      file_urls = [],
      thread_id = "", // Get thread_id if provided
      MODEL,
    } = body;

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
    const isRevision = Boolean(style_guide_id && revision_prompt);
    customLog(
      `Request params: documentType=${documentType}, isRevision=${isRevision}, thread_id=${
        thread_id || "none"
      }`
    );

    customLog("🔄 Creating Supabase client");
    const supabase = await createClient();

    // For revision, check revision count limit and retrieve thread_id
    if (isRevision) {
      customLog(`🔄 Revision requested for style_guide_id: ${style_guide_id}`);
      customLog("Checking revision count limit");

      const { data: styleGuideData, error: styleGuideError } = await supabase
        .from("style_guides")
        .select("revision_count, thread_id") // Also fetch thread_id
        .eq("style_guide_id", style_guide_id)
        .single();

      if (styleGuideError) {
        console.error("❌ Error fetching style guide data:", styleGuideError);
        return NextResponse.json(
          { error: styleGuideError.message },
          { status: 500 }
        );
      }

      customLog(
        `Current revision count: ${styleGuideData.revision_count}, Max allowed: ${MAX_NUMBER_OF_REVISIONS}`
      );

      if (styleGuideData.revision_count + 1 > MAX_NUMBER_OF_REVISIONS) {
        customLog("❌ Maximum number of revisions reached");
        return NextResponse.json(
          { error: "Maximum number of revisions reached" },
          { status: 400 }
        );
      }

      // Use the stored thread_id from database if available
      if (styleGuideData.thread_id) {
        customLog(`Found stored thread_id: ${styleGuideData.thread_id}`);
      }
    }

    // Get or create the assistant
    customLog(`🤖 Getting or creating style guide assistant`);
    const assistantStartTime = Date.now();
    const assistant = await getAssistant(supabase, "style-guide");
    customLog(
      `✅ Assistant ready in ${Date.now() - assistantStartTime}ms, id: ${
        assistant.id
      }`
    );

    // Thread management
    let thread;
    const threadStartTime = Date.now();

    if (isRevision && thread_id) {
      // For revisions, try to use the existing thread if provided
      customLog(`🧵 Using existing thread id: ${thread_id}`);
      try {
        thread = await openai.beta.threads.retrieve(thread_id);
        customLog(`✅ Retrieved existing thread: ${thread.id}`);
      } catch (error) {
        if (error instanceof Error) {
          customLog(`⚠️ Error retrieving thread: ${error.message}`);
        } else {
          customLog("⚠️ Error retrieving thread: Unknown error");
        }
        customLog(`🧵 Creating new thread instead`);
        thread = await openai.beta.threads.create();
        customLog(`✅ Created new thread: ${thread.id}`);
      }
    } else {
      // For new style guides or if thread_id is missing, create a new thread
      customLog("🧵 Creating new thread");
      thread = await openai.beta.threads.create();
      customLog(
        `✅ Thread created in ${Date.now() - threadStartTime}ms, id: ${
          thread.id
        }`
      );
    }

    // Separate PDF files from text files
    customLog("📄 Processing file content");
    const pdfFiles = [];
    const textFiles = [];

    // Separate files by type
    for (let i = 0; i < file_content.length; i++) {
      const fileType = Array.isArray(file_types) ? file_types[i] : "";
      const fileName =
        Array.isArray(file_names) && file_names[i]
          ? file_names[i]
          : `File ${i + 1}`;
      const fileUrl =
        Array.isArray(file_urls) && file_urls[i] ? file_urls[i] : null;

      if (fileType === "application/pdf") {
        // For PDFs, file_content should contain the URLs or the content
        pdfFiles.push({
          name: fileName,
          content: file_content[i],
          url: fileUrl || file_content[i], // Use URL if provided, otherwise use content as URL
          type: fileType,
        });
      } else {
        // For text files, file_content contains the actual content
        textFiles.push({
          name: fileName,
          content: file_content[i],
          type: fileType,
        });
      }
    }

    customLog(
      `Found ${pdfFiles.length} PDF files and ${textFiles.length} text files`
    );

    // Upload PDF files to OpenAI
    customLog("🔍 Processing PDF files");
    const uploadedFiles = [];
    const fileIds = [];

    for (const pdfFile of pdfFiles) {
      customLog(`Processing PDF file: ${pdfFile.name}`);
      const fileDownloadStartTime = Date.now();
      try {
        // Download the PDF file with retry logic
        const fileBuffer = await downloadFileWithRetry(pdfFile.url, 3, 30000);

        if (!fileBuffer) {
          customLog(
            `❌ Failed to download PDF file: ${pdfFile.name}, skipping...`
          );
          continue;
        }

        customLog(
          `✅ File downloaded in ${
            Date.now() - fileDownloadStartTime
          }ms, size: ${fileBuffer.length} bytes`
        );

        // Validate file size (OpenAI has limits)
        const maxFileSize = 512 * 1024 * 1024; // 512MB
        if (fileBuffer.length > maxFileSize) {
          customLog(
            `❌ File too large: ${pdfFile.name} (${fileBuffer.length} bytes), skipping...`
          );
          continue;
        }

        // Create a temp file path with better naming
        const sanitizedName = pdfFile.name.replace(/[^a-zA-Z0-9.-]/g, "_");
        const tempFilePath = path.join(
          "/tmp",
          `${sanitizedName}-${Date.now()}.pdf`
        );

        // Write the file to disk
        fs.writeFileSync(tempFilePath, fileBuffer);

        // Upload to OpenAI with retry logic
        const fileUploadStartTime = Date.now();
        const uploadedFile = await uploadFileWithRetry(
          openai,
          tempFilePath,
          3,
          2000
        );

        if (uploadedFile) {
          customLog(
            `✅ File uploaded in ${Date.now() - fileUploadStartTime}ms, id: ${
              uploadedFile.id
            }`
          );
          fileIds.push(uploadedFile.id);
          uploadedFiles.push(uploadedFile);
        } else {
          customLog(
            `❌ Failed to upload PDF file: ${pdfFile.name} after all retries`
          );
        }

        // Clean up temp file regardless of upload success/failure
        try {
          fs.unlinkSync(tempFilePath);
          customLog(`🗑️ Cleaned up temp file: ${tempFilePath}`);
        } catch (cleanupError) {
          customLog(
            `⚠️ Failed to clean up temp file: ${tempFilePath}`,
            cleanupError
          );
        }
      } catch (error) {
        console.error(`❌ Error processing PDF file ${pdfFile.name}:`, error);
        // Continue with other files
      }
    }
    if (fileIds.length > 0) {
      customLog(
        `⏳ Waiting for ${fileIds.length} files to be processed by OpenAI`
      );

      const fileProcessingPromises = fileIds.map(async (fileId) => {
        let fileProcessed = false;
        let attempts = 0;
        const maxAttempts = 15; // Increased from 10
        const checkInterval = 2000; // 2 seconds

        while (!fileProcessed && attempts < maxAttempts) {
          try {
            const fileStatus = await openai.files.retrieve(fileId);

            if (fileStatus.status === "processed") {
              fileProcessed = true;
              customLog(`✅ File ${fileId} processed successfully`);
              return true;
            } else if (fileStatus.status === "error") {
              customLog(`❌ File ${fileId} processing failed with error`);
              return false;
            } else {
              attempts++;
              customLog(
                `⏳ File ${fileId} processing: ${fileStatus.status}, attempt ${attempts}/${maxAttempts}`
              );
              await new Promise((resolve) =>
                setTimeout(resolve, checkInterval)
              );
            }
          } catch (error) {
            customLog(`⚠️ Error checking file ${fileId} status:`, error);
            attempts++;
            await new Promise((resolve) => setTimeout(resolve, checkInterval));
          }
        }

        if (!fileProcessed) {
          customLog(
            `⚠️ File ${fileId} processing timed out after ${maxAttempts} attempts`
          );
          return false;
        }
        return true;
      });

      // Wait for all files to process (or timeout)
      const processingResults = await Promise.allSettled(
        fileProcessingPromises
      );
      const successfulFiles = processingResults.filter(
        (result) => result.status === "fulfilled" && result.value === true
      ).length;

      customLog(
        `📊 File processing summary: ${successfulFiles}/${fileIds.length} files processed successfully`
      );

      // Remove failed file IDs from the array
      const workingFileIds = [];
      for (let i = 0; i < processingResults.length; i++) {
        const result = processingResults[i];
        if (result.status === "fulfilled" && result.value === true) {
          workingFileIds.push(fileIds[i]);
        }
      }

      // Update fileIds array to only include working files
      fileIds.length = 0;
      fileIds.push(...workingFileIds);

      customLog(
        `✅ Proceeding with ${fileIds.length} successfully processed files`
      );
    }

    // Combine text file content with clear separators
    let combinedTextContent = "";
    if (textFiles.length > 0) {
      customLog("📝 Combining text file content");
      combinedTextContent = textFiles
        .map((file) => `===== FILE: ${file.name} =====\n\n${file.content}\n\n`)
        .join("\n");
    }

    // Create message with appropriate prompt
    customLog("📝 Creating message in thread");
    const messageCreateStartTime = Date.now();

    let messageContent;
    if (isRevision) {
      // For revisions, just send the revision instructions
      messageContent = `Please update the style guide with the following changes:\n\n${revision_prompt}`;
    } else {
      // For new style guides, use the full prompt template
      customLog("🔍 Fetching prompt template from DB");
      const promptType =
        pdfFiles.length > 0 ? "style_guide_pdf_prompt" : "style_guide_prompt";

      customLog(`Template type: ${promptType}`);

      const promptTemplate = await fetchPromptFromDB(supabase, promptType);

      customLog("✅ Prompt template fetched successfully");
      customLog("🧩 Preparing payload for prompt");

      const payload = {
        documentType,
        client,
        audience,
        content: combinedTextContent || "",
        source_language: source_language || "",
        target_languages: Array.isArray(target_languages)
          ? target_languages.join(", ")
          : target_languages,
      };

      customLog("🧹 Sanitizing payload");
      const sanitizedPayload = Object.fromEntries(
        Object.entries(payload).map(([key, value]) => [key, value ?? ""])
      );

      customLog("📝 Processing prompt template");
      messageContent = processPromptTemplate(
        promptTemplate.preprompt_text,
        promptTemplate.prompt_text,
        sanitizedPayload
      );
    }

    customLog(`Message content length: ${messageContent.length} characters`);
    const attachments =
      !isRevision && fileIds.length > 0
        ? fileIds.map((fileId) => ({
            file_id: fileId,
            tools: [{ type: "file_search" }],
          }))
        : [];

    if (pdfFiles.length > 0 && !isRevision) {
      messageContent += `\n\nPlease also analyze the ${pdfFiles.length} PDF file(s) that are attached to this message. Extract relevant content from these PDFs and incorporate it into the glossary.`;
    }
    if (pdfFiles.length > fileIds.length) {
      const failedCount = pdfFiles.length - fileIds.length;
      customLog(
        `⚠️ ${failedCount} PDF files failed to upload/process and will be excluded`
      );

      if (fileIds.length === 0 && textFiles.length === 0) {
        return NextResponse.json(
          {
            error:
              "All files failed to process. Please try again or check file formats.",
          },
          { status: 400 }
        );
      }
    }

    await openai.beta.threads.messages.create(thread.id, {
      role: "user",
      content: messageContent,
      ...(attachments.length > 0 && !isRevision
        ? {
            attachments: attachments.map((attachment) => ({
              file_id: attachment.file_id,
              tools: [{ type: "file_search" as const }],
            })),
          }
        : {}),
    });

    customLog(
      `✅ Message created in ${
        Date.now() - messageCreateStartTime
      }ms, files attached: ${uploadedFiles.length}`
    );

    customLog("🏃‍♂️ Starting assistant run");
    const runStartTime = Date.now();
    const run = await openai.beta.threads.runs.create(thread.id, {
      assistant_id: assistant.id,
    });
    customLog(
      `✅ Run created in ${Date.now() - runStartTime}ms, id: ${run.id}`
    );

    customLog("⏳ Waiting for run to complete");
    let resultText = "";
    let runStatus;
    const startWaitTime = Date.now();
    const MAX_WAIT_TIME = 10 * 60 * 1000; // 10 minutes timeout for multiple files

    // Function to log run status transitions for debugging
    let lastStatus = "";
    const logStatusChange = (status: string) => {
      if (status !== lastStatus) {
        customLog(
          `🔄 Run status changed: ${lastStatus || "initial"} -> ${status}`
        );
        lastStatus = status;
      }
    };

    let pollCount = 0;
    do {
      pollCount++;
      // Check for timeout
      const elapsedTime = Date.now() - startWaitTime;
      if (elapsedTime > MAX_WAIT_TIME) {
        customLog(
          `⏱️ Run timed out after waiting for ${(MAX_WAIT_TIME / 1000).toFixed(
            1
          )} seconds`
        );
        break;
      }

      // Retrieve current run status
      customLog(
        `Poll #${pollCount}: Checking run status after ${(
          elapsedTime / 1000
        ).toFixed(1)}s of waiting`
      );
      const statusCheckStartTime = Date.now();
      runStatus = await openai.beta.threads.runs.retrieve(thread.id, run.id);
      customLog(`Status check took ${Date.now() - statusCheckStartTime}ms`);
      logStatusChange(runStatus.status);

      // Handle each possible status
      if (runStatus.status === "completed") {
        customLog("✅ Run completed successfully");
        break;
      } else if (runStatus.status === "failed") {
        console.error("❌ Run failed:", runStatus.last_error, runStatus);
        break;
      } else if (
        runStatus.status === "cancelled" ||
        runStatus.status === "expired"
      ) {
        customLog(`❌ Run ${runStatus.status}`);
        break;
      } else if (runStatus.status === "requires_action") {
        customLog(
          "⚠️ Run requires action - this isn't handled in this implementation"
        );
        break;
      }

      // Wait before checking again - use increasing backoff
      const waitTime = Math.min(
        3000,
        1000 * Math.ceil((Date.now() - startWaitTime) / 10000)
      );
      customLog(`⏳ Waiting ${waitTime}ms before checking again...`);
      await new Promise((res) => setTimeout(res, waitTime));
    } while (
      runStatus.status === "queued" ||
      runStatus.status === "in_progress"
    );

    // Process results regardless of status, but check if we have valid messages first
    let input_tokens = 0;
    let output_tokens = 0;

    try {
      customLog("Retrieving messages from thread...");
      const messages = await openai.beta.threads.messages.list(thread.id);
      if (!messages.data || messages.data.length === 0) {
        customLog("No messages found in thread");
        return NextResponse.json(
          { error: "No assistant response was generated" },
          { status: 500 }
        );
      }

      customLog(`Found ${messages.data.length} messages in thread`);
      const assistantMessage = messages.data.find(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (msg: any) => msg.role === "assistant"
      );

      if (!assistantMessage) {
        customLog("No assistant message found in thread");
        return NextResponse.json(
          { error: "No assistant response was generated" },
          { status: 500 }
        );
      }

      // Get token usage if available (or estimate)
      if (runStatus?.usage) {
        input_tokens = runStatus.usage.prompt_tokens || 0;
        output_tokens = runStatus.usage.completion_tokens || 0;
        customLog(
          `Token usage - Input: ${input_tokens}, Output: ${output_tokens}`
        );
      } else {
        // Rough estimation if not available
        const promptLength = messageContent.length;
        input_tokens = Math.ceil(promptLength / 4);
        customLog(
          `Estimated input tokens: ${input_tokens} (based on prompt length)`
        );
      }

      // Extract text content from the assistant message
      if (assistantMessage?.content && assistantMessage.content.length > 0) {
        customLog(
          `Assistant message has ${assistantMessage.content.length} content blocks`
        );
        for (const contentBlock of assistantMessage.content) {
          customLog(`Processing content block of type: ${contentBlock.type}`);
          if (contentBlock.type === "text") {
            resultText = contentBlock.text?.value || "";
            if (resultText) {
              customLog(
                `Found text content, length: ${resultText.length} chars`
              );
              // Estimate output tokens if not provided
              if (!output_tokens) {
                output_tokens = Math.ceil(resultText.length / 4);
                customLog(
                  `Estimated output tokens: ${output_tokens} (based on response length)`
                );
              }
              break;
            }
          }
        }
      } else {
        customLog("Assistant message has no content blocks");
      }
    } catch (error) {
      console.error("Error retrieving or processing messages:", error);
      return NextResponse.json(
        { error: "Error processing assistant response" },
        { status: 500 }
      );
    }

    if (!resultText) {
      return NextResponse.json(
        { error: "Failed to generate style guide." },
        { status: 500 }
      );
    }

    customLog(`📝 Processing ${isRevision ? "revision" : "new style guide"}`);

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
      pdfFiles.length > 0
        ? pdfFiles[0].url
        : Array.isArray(file_urls) && file_urls.length > 0
        ? file_urls[0]
        : "";

    if (isRevision) {
      customLog(`🔄 Creating revision for style guide ${style_guide_id}`);
      const dbStartTime = Date.now();

      // Update revision count
      const { error: updateError } = await supabase
        .from("style_guides")
        .update({
          revision_count: supabase.rpc("increment", {
            row_id: style_guide_id,
            increment_by: 1,
          }),
        })
        .eq("style_guide_id", style_guide_id);

      if (updateError) {
        console.error("❌ Error updating revision count:", updateError);
      }

      const encryptedRevisionText = encryptGlossaryOrStyleguide(
        resultText,
        user_id
      );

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

      customLog(`✅ Revision inserted in ${Date.now() - dbStartTime}ms`);

      if (revisionError) {
        console.error("❌ Error inserting revision:", revisionError);
        return NextResponse.json(
          { error: revisionError.message },
          { status: 500 }
        );
      }

      customLog("🔍 Fetching updated style guide data");
      const { data: updatedGuide } = await supabase
        .from("style_guides")
        .select("revision_count")
        .eq("style_guide_id", style_guide_id)
        .single();

      customLog(`Current revision count: ${updatedGuide?.revision_count || 0}`);

      const totalTimeMs = Date.now() - startTime;
      customLog(
        `✅ Total time to process revision: ${(totalTimeMs / 1000).toFixed(2)}s`
      );

      return NextResponse.json({
        result: resultText,
        revision_count: updatedGuide?.revision_count || 0,
        styleGuideRevision: revisionData,
        processing_time_ms: totalTimeMs,
        thread_id: thread.id, // Return thread_id with response
      });
    } else {
      customLog("💾 Inserting new style guide into database");
      const dbStartTime = Date.now();
      const encryptedStyleguide = encryptGlossaryOrStyleguide(
        resultText,
        user_id
      );

      const styleGuideData: StyleGuideData = {
        user_id,
        file_name: primaryFileName,
        file_type: primaryFileType,
        target_languages: target_languages,
        source_language: source_language,
        document_type: documentType,
        client,
        fileUrl: primaryFileUrl,
        target_audience: audience,
        generated_text: encryptedStyleguide,
        input_tokens,
        output_tokens,
        thread_id: thread.id, // Store thread_id in database
        is_multiple_files: file_content.length > 1, // Set flag for multiple files
        file_count: file_content.length,
        ai_provider: MODEL,
        total_file_size: 0
      };

      const data = await saveStyleGuideToDB(supabase, styleGuideData);

      customLog(`✅ New style guide inserted in ${Date.now() - dbStartTime}ms`);

      // Insert file entries for each file
      if (file_content.length > 1) {
        customLog("📄 Inserting individual file entries");
        const fileEntries = [];

        for (let i = 0; i < file_content.length; i++) {
          const fileType = Array.isArray(file_types)
            ? file_types[i]
            : "text/plain";
          const fileName =
            Array.isArray(file_names) && file_names[i]
              ? file_names[i]
              : `File ${i + 1}`;
          const fileUrl =
            Array.isArray(file_urls) && file_urls[i] ? file_urls[i] : "";
          const fileContent =
            file_types[i] !== "application/pdf" ? file_content[i] : "";

          const encryptedFileContent = ecryptFileContent(
            fileContent,
            data?.[0]?.style_guide_id
          );

          fileEntries.push({
            style_guide_id: data?.[0]?.style_guide_id,
            file_name: fileName,
            file_type: fileType,
            file_url: fileUrl, // URL for PDFs
            // file_content: fileContent, // Content for text files
            file_content: encryptedFileContent, // Content for text files
          });
        }

        if (fileEntries.length > 0 && data?.[0]?.style_guide_id) {
          const { error: filesError } = await supabase
            .from("style_guide_files")
            .insert(fileEntries);

          if (filesError) {
            console.error("❌ Error inserting file entries:", filesError);
            // We don't fail the request if these inserts fail, as the style guide is already created
          } else {
            customLog(`✅ Inserted ${fileEntries.length} file entries`);
          }
        }
      }

      const totalTimeMs = Date.now() - startTime;
      customLog(
        `✅ Total time to create new style guide: ${(
          totalTimeMs / 1000
        ).toFixed(2)}s`
      );

      return NextResponse.json({
        result: resultText,
        data,
        revision_count: 0,
        processing_time_ms: totalTimeMs,
        thread_id: thread.id, // Return thread_id with response
      });
    }
  } catch (error) {
    console.error("❌ Unhandled error:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Failed to generate style guide";
    customLog(`Error message: ${errorMessage}`);
    return NextResponse.json(
      {
        error: errorMessage,
        stack: error instanceof Error ? error.stack : undefined,
      },
      { status: 500 }
    );
  } finally {
    const totalTimeMs = Date.now() - startTime;
    customLog(
      `📊 API route execution completed in ${(totalTimeMs / 1000).toFixed(2)}s`
    );
  }
}
