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
import { encryptGlossaryOrStyleguide } from "@/utils/encryption";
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

interface StyleGuideRequest {
  content: string;
  fileUrl: string;
  target_languages: string[];
  source_language: string;
  documentType: string;
  client: string;
  audience: string;
  revision_prompt?: string;
  user_id: string;
  file_name: string;
  file_type: string;
  style_guide_id?: string;
  original_response?: string;
  previous_style_guide?: string;
  thread_id?: string; // Add thread_id to request interface
  MODEL: string;
}

export async function POST(request: NextRequest) {
  customLog("🚀 Starting style guide generation API route");
  const startTime = Date.now();

  try {
    customLog("📄 Parsing request body");
    const body: StyleGuideRequest = await request.json();

    const {
      content,
      fileUrl,
      target_languages,
      source_language,
      documentType,
      client,
      audience,
      revision_prompt = "",
      user_id,
      file_name,
      file_type,
      style_guide_id = "",
      thread_id = "", // Get thread_id if provided
      MODEL,
    } = body;

    // Check if this is a revision or initial creation
    const isRevision = Boolean(style_guide_id && revision_prompt);
    customLog(
      `Request params: documentType=${documentType}, file_type=${file_type}, isRevision=${isRevision}, thread_id=${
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

    customLog("📄 Processing file attachment");
    let fileId: string | undefined;
    if (file_type === "application/pdf" && content) {
      const response = await axios.get(content, {
        responseType: "arraybuffer",
      });
      const tempFilePath = path.join("/tmp", `temp-pdf-${Date.now()}.pdf`);
      fs.writeFileSync(tempFilePath, response.data);
      customLog("🔍 PDF file detected, processing");
      customLog(
        `Fetching file from URL: ${
          typeof content === "string"
            ? content.substring(0, 30) + "..."
            : "not a string"
        }`
      );
      const fileDownloadStartTime = Date.now();
      try {
        const fileBlob = await fetch(content).then((res) => res.blob());
        customLog(
          `✅ File downloaded in ${
            Date.now() - fileDownloadStartTime
          }ms, size: ${fileBlob.size} bytes`
        );
        const fileName = file_name || "document.pdf";
        customLog(`Creating File object with name: ${fileName}`);
        // const file = new File([fileBlob], fileName, {
        //   type: fileBlob.type,
        //   lastModified: Date.now(),
        // });
        customLog("📤 Uploading file to OpenAI");
        const fileUploadStartTime = Date.now();
        // const uploadedFile = await openai.files.create({
        //   file,
        //   purpose: "assistants",
        // });
        const uploadedFile = await openai.files.create({
          file: createReadStream(tempFilePath),
          purpose: "assistants", // Purpose depends on your use case
        });
        customLog(
          `✅ File uploaded in ${Date.now() - fileUploadStartTime}ms, id: ${
            uploadedFile.id
          }`
        );
        fileId = uploadedFile.id;
      } catch (error) {
        console.error("❌ Error processing file:", error);
        // Continue without file if there's an error
      }
    } else {
      customLog("No PDF file to process");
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
        file_type === "application/pdf"
          ? "style_guide_pdf_prompt"
          : "style_guide_prompt";

      customLog(`Template type: ${promptType}`);

      const promptTemplate = await fetchPromptFromDB(supabase, promptType);

      customLog("✅ Prompt template fetched successfully");
      customLog("🧩 Preparing payload for prompt");

      const payload = {
        documentType,
        client,
        audience,
        content: content || "",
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

    await openai.beta.threads.messages.create(thread.id, {
      role: "user",
      content: messageContent,
      ...(fileId && !isRevision // Only attach file for new style guides
        ? {
            attachments: [
              {
                file_id: fileId,
                tools: [{ type: "file_search" }],
              },
            ],
          }
        : {}),
    });

    customLog(
      `✅ Message created in ${
        Date.now() - messageCreateStartTime
      }ms, file attached: ${Boolean(fileId && !isRevision)}`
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
    const MAX_WAIT_TIME = 8 * 60 * 1000; // 8 minutes timeout (style guides may be more complex)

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
      customLog("messages", messages, "runstatus,", runStatus);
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
        file_name,
        file_type,
        target_languages: target_languages,
        source_language: source_language,
        document_type: documentType,
        client,
        fileUrl,
        target_audience: audience,
        generated_text: encryptedStyleguide,
        input_tokens,
        output_tokens,
        thread_id: thread.id, // Store thread_id in database
        ai_provider: MODEL,
        total_file_size: 0
      };

      const data = await saveStyleGuideToDB(supabase, styleGuideData);

      customLog(`✅ New style guide inserted in ${Date.now() - dbStartTime}ms`);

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
