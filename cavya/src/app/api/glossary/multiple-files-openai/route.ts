import { NextResponse, NextRequest } from "next/server";
import { MAX_NUMBER_OF_REVISIONS } from "@/utils/constants";
import {
  fetchPromptFromDB,
  getAssistant,
  processPromptTemplate,
} from "@/lib/sharedBackendFunctions";
import { getDocDescriptionByValue } from "@/lib/actions/doctype-actions";
import OpenAI from "openai";
import { customLog } from "@/utils/customlog";
import fs from "fs";
import { createReadStream } from "fs";
import path from "path";
import axios from "axios";
import { createClient } from "@/utils/supabase/server";
import { ecryptFileContent, encryptGlossaryOrStyleguide } from "@/utils/encryption";
const openai = new OpenAI({ apiKey: process.env.NEXT_PUBLIC_OPENAI_API_KEY });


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
  customLog("🚀 Starting multiple files glossary generation API route");
  const startTime = Date.now();
  try {
    customLog("📄 Parsing request body");
    const {
      file_content,
      file_urls,
      source_language,
      target_languages,
      documentType,
      revision_prompt = "",
      file_names,
      file_types,
      glossary_id = "",
      thread_id = "", // Add thread_id parameter
      MODEL,
    } = await request.json();

    customLog(
      `Request params: documentType=${documentType}, files=${
        file_names?.length || 0
      }, isRevision=${Boolean(glossary_id && revision_prompt)}, thread_id=${
        thread_id || "none"
      }`
    );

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

    const isRevision = Boolean(glossary_id && revision_prompt);
    customLog("🔄 Creating Supabase client");
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const user_id = user?.id;
    customLog("📝 Fetching document type description");
    const docTypeDescription = await getDocDescriptionByValue(documentType);
    customLog(
      `Document description fetched: ${
        docTypeDescription ? "Success" : "Not found"
      }`
    );

    // For revision, check revision count limit
    if (isRevision) {
      customLog(`🔄 Revision requested for glossary_id: ${glossary_id}`);
      customLog("Checking revision count limit");
      const { data: glossaryData, error: glossaryError } = await supabase
        .from("glossaries")
        .select("revision_count, thread_id") // Also fetch thread_id
        .eq("id", glossary_id)
        .single();

      if (glossaryError) {
        console.error("❌ Error fetching glossary data:", glossaryError);
        return NextResponse.json(
          { error: glossaryError.message },
          { status: 500 }
        );
      }

      customLog(
        `Current revision count: ${glossaryData.revision_count}, Max allowed: ${MAX_NUMBER_OF_REVISIONS}`
      );

      if (glossaryData.revision_count + 1 > MAX_NUMBER_OF_REVISIONS) {
        customLog("❌ Maximum number of revisions reached");
        return NextResponse.json(
          { error: "Maximum number of revisions reached" },
          { status: 400 }
        );
      }

      // Use the stored thread_id from database if available
      if (glossaryData.thread_id) {
        customLog(`Found stored thread_id: ${glossaryData.thread_id}`);
      }
    }

    // Get or create the assistant
    customLog(`🤖 Getting or creating glossary assistant`);
    const assistantStartTime = Date.now();
    const assistant = await getAssistant(supabase, "glossary");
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
      // For new glossaries or if thread_id is missing, create a new thread
      customLog("🧵 Creating new thread");
      thread = await openai.beta.threads.create();
      customLog(
        `✅ Thread created in ${Date.now() - threadStartTime}ms, id: ${
          thread.id
        }`
      );
    }

    // Separate PDF files from text files
    const pdfFiles = [];
    const textFiles = [];

    // Separate files by type
    for (let i = 0; i < file_content.length; i++) {
      const fileType = Array.isArray(file_types) ? file_types[i] : "";
      const fileName = Array.isArray(file_names)
        ? file_names[i]
        : `File ${i + 1}`;
      const fileUrl = Array.isArray(file_urls) ? file_urls[i] : "";

      if (fileType === "application/pdf") {
        // For PDFs, file_content should contain the URLs
        pdfFiles.push({
          name: fileName,
          content: file_content[i],
          url: fileUrl || file_content[i],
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

    // Combine all text file content with clear separators
    const combinedTextContent = textFiles
      .map((file) => `===== FILE: ${file.name} =====\n\n${file.content}\n\n`)
      .join("\n");

    customLog(
      `📊 Processing ${pdfFiles.length} PDF files and ${textFiles.length} text files`
    );

    // Upload PDF files to OpenAI
    // customLog("📄 Processing file attachments");
    // const fileIds = [];
     customLog("🔍 Processing PDF files");
    const uploadedFiles = [];
    const fileIds = [];


    // Process PDF files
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

    // Wait for files to be processed by OpenAI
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

    customLog(`✅ Processed ${fileIds.length} PDF files successfully`);

    // Create message with appropriate prompt
    customLog("📝 Creating message in thread");
    const messageCreateStartTime = Date.now();

    let messageContent;
    if (isRevision) {
      // For revisions, just send the revision instructions
      messageContent = `Please update the glossary with the following changes:\n\n${revision_prompt}`;
    } else {
      // For new glossaries, use the full prompt template
      customLog("🔍 Fetching prompt template from DB");

      // Choose template based on whether we have PDF files
      const promptType =
        pdfFiles.length > 0 ? "glossary_pdf_prompt" : "glossary_prompt";

      customLog(`Template type: ${promptType}`);

      const promptTemplate = await fetchPromptFromDB(supabase, promptType);

      customLog("✅ Prompt template fetched successfully");
      customLog("🧩 Preparing payload for prompt");

      // Add combined text content to the payload
      const payload = {
        documentType,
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
        sanitizedPayload,
        docTypeDescription
      );
    }

    customLog(`Message content length: ${messageContent.length} characters`);

    // Create message with file attachments if available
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
      }ms, files attached: ${attachments.length}`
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
    const MAX_WAIT_TIME = 5 * 60 * 1000; // 5 minutes timeout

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
        2000,
        1000 * Math.ceil((Date.now() - startWaitTime) / 10000)
      );
      customLog(`⏳ Waiting ${waitTime}ms before checking again...`);
      await new Promise((res) => setTimeout(res, waitTime));
    } while (true);

    let input_tokens = 0;
    let output_tokens = 0;

    // Process results regardless of status, but check if we have valid messages first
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
        { error: "Failed to generate glossary." },
        { status: 500 }
      );
    }

    customLog(`📝 Processing ${isRevision ? "revision" : "new glossary"}`);

    // Pick the primary file to represent the glossary
    const primaryFileName =
      Array.isArray(file_names) && file_names.length > 0
        ? file_names[0]
        : "multiple-files";
    const primaryFileType =
      Array.isArray(file_types) && file_types.length > 0
        ? file_types[0]
        : "text/plain";
    const primaryFileUrl = pdfFiles.length > 0 ? pdfFiles[0].url : "";

    if (isRevision) {
      customLog(`🔄 Creating revision for glossary ${glossary_id}`);
      const dbStartTime = Date.now();

      // Update revision count
      const { error: updateError } = await supabase
        .from("glossaries")
        .update({
          revision_count: supabase.rpc("increment", {
            row_id: glossary_id,
            increment_by: 1,
          }),
          thread_id: thread.id, // Store/update thread_id
        })
        .eq("id", glossary_id);

      if (updateError) {
        console.error("❌ Error updating revision count:", updateError);
      }
      if (!user_id) {
        throw new Error("User ID is required for encryption but was not found.");
      }
      const encryptedRevisionText = encryptGlossaryOrStyleguide(
        resultText,
        user_id
      );

      // Insert revision record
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

      customLog(`✅ Revision inserted in ${Date.now() - dbStartTime}ms`);

      if (revisionError) {
        console.error("❌ Error inserting revision:", revisionError);
        return NextResponse.json(
          { error: revisionError.message },
          { status: 500 }
        );
      }

      // Fetch updated glossary data
      customLog("🔍 Fetching updated glossary data");
      const { data: updatedGlossary } = await supabase
        .from("glossaries")
        .select("revision_count")
        .eq("id", glossary_id)
        .single();

      customLog(
        `Current revision count: ${updatedGlossary?.revision_count || 0}`
      );

      const totalTimeMs = Date.now() - startTime;
      customLog(
        `✅ Total time to process revision: ${(totalTimeMs / 1000).toFixed(2)}s`
      );

      return NextResponse.json({
        result: resultText,
        revision_count: updatedGlossary?.revision_count || 0,
        glossaryRevision: revisionData,
        processing_time_ms: totalTimeMs,
        thread_id: thread.id,
      });
    } else {
      customLog("💾 Inserting new glossary into database");
      const dbStartTime = Date.now();

      if (!user_id) {
        throw new Error("User ID is required for encryption but was not found.");
      }
      const encryptedGlossary = encryptGlossaryOrStyleguide(
        resultText,
        user_id
      );

      // Create glossary entry
      const { data, error } = await supabase
        .from("glossaries")
        .insert([
          {
            user_id,
            fileUrl: primaryFileUrl,
            file_name: primaryFileName,
            file_type: primaryFileType,
            source_language,
            target_languages,
            document_type: documentType,
            // generated_glossary: resultText,
            generated_glossary: encryptedGlossary,
            revision_count: 0,
            is_multiple_files: file_content.length > 1,
            file_count: file_content.length,
            thread_id: thread.id, // Store thread_id
            ai_provider: MODEL,
            input_tokens,
            output_tokens,
          },
        ])
        .select();

      customLog(`✅ New glossary inserted in ${Date.now() - dbStartTime}ms`);

      if (error) {
        console.error("❌ Database error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      // Check if we have valid data
      if (!data || data.length === 0) {
        console.error("No glossary data returned after insert");
        return NextResponse.json(
          { error: "Failed to create glossary entry" },
          { status: 500 }
        );
      }

      const newGlossaryId = data[0].id;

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
        const fileUrl = Array.isArray(file_urls) ? file_urls[i] : "";

        const encryptedFileContent = ecryptFileContent(fileContent, newGlossaryId);

        fileEntries.push({
          glossary_id: newGlossaryId,
          file_name: fileName,
          file_type: fileType,
          file_url:
            fileUrl || (fileType === "application/pdf" ? fileContent : ""),
          file_content: fileType !== "application/pdf" ? encryptedFileContent : "",
        });
      }

      if (fileEntries.length > 0) {
        customLog(`📁 Inserting ${fileEntries.length} file entries`);
        const { error: filesError } = await supabase
          .from("glossary_files")
          .insert(fileEntries);

        if (filesError) {
          console.error("❌ Error inserting file entries:", filesError);
          // We don't fail the request if these inserts fail
        } else {
          customLog("✅ File entries inserted successfully");
        }
      }

      const totalTimeMs = Date.now() - startTime;
      customLog(
        `✅ Total time to create new glossary: ${(totalTimeMs / 1000).toFixed(
          2
        )}s`
      );

      return NextResponse.json({
        result: resultText,
        data,
        revision_count: 0,
        processing_time_ms: totalTimeMs,
        thread_id: thread.id,
      });
    }
  } catch (error) {
    console.error("❌ Unhandled error:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Failed to generate glossary";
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
