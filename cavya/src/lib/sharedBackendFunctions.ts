import Anthropic from "@anthropic-ai/sdk";
import { SupabaseClient } from "@supabase/supabase-js";
import filterDocTypesFromPrompt from "./glossary/filterDocTypesFromPrompt";
import {
  getActiveModel,
  getFallbackModel,
  ANTHROPIC_PROVIDER_ID,
  GEMINI_PROVIDER_ID,
} from "@/utils/modelLoader";
import OpenAI from "openai";
import { getAllDocDescriptions } from "./actions/doctype-actions";
import { customLog } from "@/utils/customlog";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { GoogleGenerativeAI } = require("@google/generative-ai");

const MODEL = await getActiveModel();

const anthropic = new Anthropic({
  apiKey: process.env.NEXT_PUBLIC_ANTHROPIC_API_KEY!,
});

export async function fetchPromptFromDB(
  supabase: SupabaseClient,
  keyName: string,
) {
  const { data, error } = await supabase
    .from("prompt")
    .select("prompt_text,preprompt_text,ai_summary")
    .eq("key_name", keyName)
    .single();
  if (error) throw error;
  return data;
}

export function processPromptTemplate(
  preprompt_text: string,
  prompt_text: string,
  variables: Record<string, string>,
  document_type_description?: string,
): string {
  let combinedText;
  if (preprompt_text) {
    combinedText = `${preprompt_text}\n${prompt_text}`;
  } else {
    combinedText = prompt_text;
  }
  if (document_type_description) {
    combinedText = filterDocTypesFromPrompt(
      document_type_description,
      combinedText,
    );
  }
  return Object.keys(variables).reduce((result, key) => {
    return result.replace(`\${${key}}`, variables[key]);
  }, combinedText);
}

export async function generateCompletion(
  model: string,
  maxTokens: number,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  messages: any[],
  temperature = 0.2,
  systemPrompt: string,
  maxContinuations = 3,
) {
  console.log("Generating completion with model:", model);
  console.log("Max tokens:", maxTokens);
  console.log("Temperature:", temperature);

  // usedModel tracks which keyname actually served the request — starts as
  // the requested primary, and only changes if that primary is rejected as
  // invalid/retired and a fallback rescues the call. Every subsequent call
  // in this function (the continuation loop below) must use usedModel, not
  // the original `model` param, so a rescued request stays on the working
  // model for its full duration.
  let usedModel = model;

  // Newer Claude models (Sonnet 5, Opus 4.7+, etc.) reject a non-default
  // `temperature` outright with a 400 ("`temperature` is deprecated for
  // this model")
  let effectiveTemperature: number | undefined = temperature;

  const buildParams = (modelToUse: string, msgs: typeof messages) => ({
    model: modelToUse,
    system: systemPrompt,
    max_tokens: maxTokens,
    messages: msgs,
    ...(effectiveTemperature !== undefined
      ? { temperature: effectiveTemperature }
      : {}),
  });

  const isTemperatureRejected = (error: unknown): boolean =>
    effectiveTemperature !== undefined &&
    error instanceof Anthropic.BadRequestError &&
    typeof error.message === "string" &&
    error.message.toLowerCase().includes("temperature");

  const createMessage = async (modelToUse: string, msgs: typeof messages) => {
    try {
      return await anthropic.messages.create(buildParams(modelToUse, msgs));
    } catch (error) {
      if (isTemperatureRejected(error)) {
        console.warn(
          `[MODEL_FALLBACK] Model "${modelToUse}" rejected the configured temperature (${effectiveTemperature}) as unsupported. Retrying without a temperature override for the rest of this request.`,
        );
        effectiveTemperature = undefined;
        return await anthropic.messages.create(buildParams(modelToUse, msgs));
      }
      throw error;
    }
  };

  let response: Anthropic.Message;
  try {
    response = await createMessage(model, messages);
  } catch (error) {
    if (error instanceof Anthropic.NotFoundError) {
      const fallback = await getFallbackModel(ANTHROPIC_PROVIDER_ID);
      if (!fallback) {
        // No fallback configured for Claude — surface the original error
        // exactly as before this change.
        throw error;
      }
      console.warn(
        `[MODEL_FALLBACK] Primary Claude model "${model}" was rejected by Anthropic (likely deprecated/retired). Retrying with configured fallback "${fallback.keyname}".`,
      );
      usedModel = fallback.keyname;
      response = await createMessage(usedModel, messages);
    } else {
      // Rate limits, overloads, network errors, refusals — not fixed by
      // switching models. Let the caller handle these exactly as before.
      throw error;
    }
  }

  // Handle truncation: if the model hit the token limit, continue generation
  let continuations = 0;

  while (
    response.stop_reason === "max_tokens" &&
    continuations < maxContinuations
  ) {
    continuations++;
    console.log(
      `Response truncated (stop_reason: max_tokens). Continuing generation (attempt ${continuations}/${maxContinuations})...`,
    );

    // Collect text generated so far
    const partialText = response.content
      .map((block) => ("text" in block ? block.text : ""))
      .join("");

    // Build continuation messages: original messages + assistant's partial response + request to continue
    const continuationMessages = [
      ...messages,
      { role: "assistant" as const, content: partialText },
      {
        role: "user" as const,
        content:
          "Your previous response was cut off. Please continue EXACTLY where you left off. Do not repeat any content that was already generated. Continue from the exact point of interruption.",
      },
    ];

    const continuationResponse = await createMessage(
      usedModel,
      continuationMessages,
    );

    // Merge the continuation text into the original response
    const continuationText = continuationResponse.content
      .map((block) => ("text" in block ? block.text : ""))
      .join("");

    const mergedText = partialText + continuationText;

    // Update response with merged content and new stop_reason
    response = {
      ...continuationResponse,
      content: [{ type: "text" as const, text: mergedText, citations: null }],
      usage: {
        input_tokens:
          (response.usage?.input_tokens || 0) +
          (continuationResponse.usage?.input_tokens || 0),
        output_tokens:
          (response.usage?.output_tokens || 0) +
          (continuationResponse.usage?.output_tokens || 0),
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 0,
      },
    };
  }

  if (response.stop_reason === "max_tokens") {
    console.warn(
      `Response still truncated after ${maxContinuations} continuation attempts. Returning partial result.`,
    );
  }

  return response;
}

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

async function resolveGeminiModel(modelName: string): Promise<string> {
  try {
    await genAI
      .getGenerativeModel({ model: modelName })
      .generateContent("ping");
    return modelName;
  } catch (error) {
    const err = error as { status?: number };
    if (err?.status === 404) {
      const fallback = await getFallbackModel(GEMINI_PROVIDER_ID);
      if (!fallback) {
        throw error;
      }
      console.warn(
        `[MODEL_FALLBACK] Primary Gemini model "${modelName}" was rejected by Google (likely deprecated/retired). Retrying with configured fallback "${fallback.keyname}".`,
      );
      return fallback.keyname;
    }
    throw error;
  }
}

async function uploadFileToGemini(fileBlob: Blob, apiKey: string) {
  const formData = new FormData();
  formData.append("file", fileBlob);

  const uploadResponse = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${apiKey}`,
    {
      method: "POST",
      body: formData,
    },
  );

  if (!uploadResponse.ok) {
    throw new Error(`File upload failed: ${uploadResponse.statusText}`);
  }

  return uploadResponse.json();
}

// Helper function to get file status
async function getFileStatus(fileName: string, apiKey: string) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`,
    {
      method: "GET",
    },
  );

  if (!response.ok) {
    throw new Error(`Failed to get file status: ${response.statusText}`);
  }

  return response.json();
}

// Helper function to delete file
async function deleteFile(fileName: string, apiKey: string) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`,
    {
      method: "DELETE",
    },
  );

  if (!response.ok) {
    console.warn(`Failed to delete file: ${response.statusText}`);
  }

  return response.ok;
}

export async function generateGeminiCompletion(
  modelName: string,
  content: string,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number = 4000,
  temperature: number = 0.2,
  isDocument: boolean = false,
) {
  // `temperature` is accepted for call-site compatibility but NOT forwarded:
  // Gemini 3.6+ ignores custom sampling params and upcoming models reject
  // temperature/topP/topK with 400 INVALID_ARGUMENT.
  console.log("TEMPERATURE (ignored for Gemini)", temperature);

  const resolvedModelName = await resolveGeminiModel(modelName);

  const model = genAI.getGenerativeModel({
    model: resolvedModelName,
    generationConfig: {
      maxOutputTokens: maxTokens,
    },
    systemInstruction: systemPrompt,
  });

  let result;

  if (isDocument) {
    // For PDF documents, use the File API for large files
    try {
      console.log("Processing PDF with File API...");

      // Fetch the PDF from the URL with timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000); // 60 second timeout for fetching PDF

      let response;
      try {
        response = await fetch(content, { signal: controller.signal });
      } catch (fetchError) {
        clearTimeout(timeoutId);
        if (fetchError instanceof Error && fetchError.name === "AbortError") {
          throw new Error(
            "PDF fetch timeout - the document took too long to download",
          );
        }
        throw fetchError;
      }
      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`Failed to fetch PDF: ${response.statusText}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const fileBlob = new Blob([arrayBuffer], { type: "application/pdf" });

      // Check file size - use File API for files larger than 5MB (lowered from 20MB)
      // This is more appropriate for lengthy documents that take longer to process
      const fileSizeInMB = fileBlob.size / (1024 * 1024);
      console.log(`PDF file size: ${fileSizeInMB.toFixed(2)} MB`);

      if (fileSizeInMB > 5) {
        // Use File API for large files
        console.log("Using File API for large PDF...");

        const uploadedFile = await uploadFileToGemini(
          fileBlob,
          process.env.GEMINI_API_KEY!,
        );
        console.log(`Uploaded file: ${uploadedFile.file.name}`);

        // Wait for the file to be processed
        let fileStatus = await getFileStatus(
          uploadedFile.file.name,
          process.env.GEMINI_API_KEY!,
        );
        let retryCount = 0;
        const maxRetries = 120; // 10 minutes max wait time (increased from 5 minutes for large documents)

        while (fileStatus.state === "PROCESSING" && retryCount < maxRetries) {
          console.log(
            `File processing status: ${fileStatus.state} (${
              retryCount + 1
            }/${maxRetries}) - Large documents may take several minutes to process`,
          );
          await new Promise((resolve) => setTimeout(resolve, 5000)); // Wait 5 seconds
          fileStatus = await getFileStatus(
            uploadedFile.file.name,
            process.env.GEMINI_API_KEY!,
          );
          retryCount++;
        }

        if (fileStatus.state === "FAILED") {
          throw new Error(
            "File processing failed on Google's servers. The PDF may be corrupted or in an unsupported format.",
          );
        }

        if (fileStatus.state === "PROCESSING") {
          throw new Error(
            "File processing timeout - The document is still being processed after 10 minutes. Please try with a smaller document or contact support.",
          );
        }

        console.log(`File processed successfully: ${fileStatus.state}`);

        // Generate content using the uploaded file
        const fileUri = fileStatus.uri;
        const fileMimeType = fileStatus.mimeType;

        if (fileUri && fileMimeType) {
          console.log(
            `Generating content for processed file with URI: ${fileUri}`,
          );

          // Add retry logic for generateContent with exponential backoff
          let lastError;
          for (let attempt = 1; attempt <= 3; attempt++) {
            try {
              result = await model.generateContent([
                {
                  text: userPrompt,
                },
                {
                  fileData: {
                    fileUri: fileUri,
                    mimeType: fileMimeType,
                  },
                },
              ]);
              console.log(`Content generation succeeded on attempt ${attempt}`);
              break; // Success, exit retry loop
            } catch (error) {
              lastError = error;
              console.error(
                `Content generation attempt ${attempt} failed:`,
                error,
              );

              if (attempt < 3) {
                const waitTime = Math.pow(2, attempt) * 1000; // Exponential backoff: 2s, 4s
                console.log(`Retrying in ${waitTime / 1000} seconds...`);
                await new Promise((resolve) => setTimeout(resolve, waitTime));
              }
            }
          }

          // If all retries failed, throw the last error
          if (!result && lastError) {
            throw new Error(
              `Content generation failed after 3 attempts: ${
                lastError instanceof Error
                  ? lastError.message
                  : String(lastError)
              }`,
            );
          }
        } else {
          throw new Error("File URI or MIME type not available");
        }

        // Clean up - delete the uploaded file after processing
        try {
          await deleteFile(uploadedFile.file.name, process.env.GEMINI_API_KEY!);
          console.log(`Cleaned up uploaded file: ${uploadedFile.file.name}`);
        } catch (cleanupError) {
          console.warn("Failed to cleanup uploaded file:", cleanupError);
          // Don't throw here as the main operation succeeded
        }
      } else {
        // Use inline data for smaller files (< 5MB)
        console.log("Using inline data for smaller PDF...");

        const filePart = {
          inlineData: {
            data: Buffer.from(arrayBuffer).toString("base64"),
            mimeType: "application/pdf",
          },
        };

        // Add retry logic for inline data method as well
        let lastError;
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            console.log(
              `Attempting inline PDF generation (attempt ${attempt}/3)...`,
            );
            result = await model.generateContent([
              filePart,
              { text: userPrompt },
            ]);
            console.log(
              `Inline PDF generation succeeded on attempt ${attempt}`,
            );
            break; // Success, exit retry loop
          } catch (error) {
            lastError = error;
            console.error(
              `Inline PDF generation attempt ${attempt} failed:`,
              error,
            );

            if (attempt < 3) {
              const waitTime = Math.pow(2, attempt) * 1000; // Exponential backoff: 2s, 4s
              console.log(`Retrying in ${waitTime / 1000} seconds...`);
              await new Promise((resolve) => setTimeout(resolve, waitTime));
            }
          }
        }

        // If all retries failed, throw the last error
        if (!result && lastError) {
          throw new Error(
            `Inline PDF generation failed after 3 attempts. Consider using a smaller document or try again later. Error: ${
              lastError instanceof Error ? lastError.message : String(lastError)
            }`,
          );
        }
      }
    } catch (error) {
      console.error("Error processing PDF:", error);
      throw new Error(
        `PDF processing failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  } else {
    // For text content
    const prompt = `${userPrompt}\n\nContent to analyze:\n${content}`;
    result = await model.generateContent([{ text: prompt }]);
    console.log("Gemini text result generated successfully");
  }

  const response = await result.response;
  const text = response.text();

  // Get usage info
  const usageMetadata = response.usageMetadata;

  return {
    content: [{ text }],
    usage: {
      input_tokens: usageMetadata?.promptTokenCount || 0,
      output_tokens: usageMetadata?.candidatesTokenCount || 0,
    },
  };
}

async function waitForFileProcessing(
  fileName: string,
  apiKey: string,
  maxRetries: number = 120, // Increased to 10 minutes (120 * 5 seconds)
) {
  let fileStatus = await getFileStatus(fileName, apiKey);
  let retryCount = 0;

  while (fileStatus.state === "PROCESSING" && retryCount < maxRetries) {
    console.log(
      `File processing status: ${fileStatus.state} (${
        retryCount + 1
      }/${maxRetries}) - Large documents may take several minutes to process`,
    );
    await new Promise((resolve) => setTimeout(resolve, 5000)); // Wait 5 seconds
    fileStatus = await getFileStatus(fileName, apiKey);
    retryCount++;
  }

  if (fileStatus.state === "FAILED") {
    throw new Error(
      "File processing failed on Google's servers. The PDF may be corrupted or in an unsupported format.",
    );
  }

  if (fileStatus.state === "PROCESSING") {
    throw new Error(
      "File processing timeout - The document is still being processed after 10 minutes. Please try with a smaller document or contact support.",
    );
  }

  return fileStatus;
}

export async function generateGeminiCompletionForMultipleFiles(
  modelName: string,
  textContent: string,
  pdfUrls: string[],
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number = 4000,
  // Not forwarded to Gemini — see generateGeminiCompletion.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  temperature: number = 0.2,
) {
  const resolvedModelName = await resolveGeminiModel(modelName);

  const model = genAI.getGenerativeModel({
    model: resolvedModelName,
    generationConfig: {
      maxOutputTokens: maxTokens,
    },
    systemInstruction: systemPrompt,
  });

  const contentParts = [];
  const uploadedFiles = []; // Track uploaded files for cleanup
  let totalPdfSize = 0;
  const LARGE_FILE_THRESHOLD = 5 * 1024 * 1024; // 5MB (lowered from 20MB for better performance with lengthy documents)
  const MAX_INLINE_TOTAL_SIZE = 20 * 1024 * 1024; // 20MB total for inline (lowered from 100MB to avoid timeouts)

  try {
    // First, check all PDF file sizes
    const pdfFileInfos = [];

    if (pdfUrls.length > 0) {
      console.log(`Processing ${pdfUrls.length} PDF files...`);

      for (let i = 0; i < pdfUrls.length; i++) {
        const pdfUrl = pdfUrls[i];
        try {
          console.log(
            `Fetching PDF ${i + 1}/${pdfUrls.length} from URL: ${pdfUrl}`,
          );

          // Add timeout for fetching PDFs
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 60000); // 60 second timeout

          let response;
          try {
            response = await fetch(pdfUrl, { signal: controller.signal });
          } catch (fetchError) {
            clearTimeout(timeoutId);
            if (
              fetchError instanceof Error &&
              fetchError.name === "AbortError"
            ) {
              throw new Error(
                `PDF ${i + 1} fetch timeout - the document took too long to download`,
              );
            }
            throw fetchError;
          }
          clearTimeout(timeoutId);

          if (!response.ok) {
            throw new Error(
              `Failed to fetch PDF: ${response.status} ${response.statusText}`,
            );
          }

          const arrayBuffer = await response.arrayBuffer();
          const fileSize = arrayBuffer.byteLength;
          totalPdfSize += fileSize;

          console.log(
            `PDF ${i + 1} fetched successfully, size: ${(
              fileSize /
              (1024 * 1024)
            ).toFixed(2)} MB`,
          );

          pdfFileInfos.push({
            url: pdfUrl,
            arrayBuffer,
            size: fileSize,
            index: i,
          });
        } catch (error) {
          console.error(`Error fetching PDF ${i + 1} from ${pdfUrl}:`, error);
          throw new Error(
            `Failed to fetch PDF ${i + 1}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }
    }

    console.log(
      `Total PDF size: ${(totalPdfSize / (1024 * 1024)).toFixed(2)} MB`,
    );

    // Decide processing strategy based on file sizes and count
    const shouldUseFileAPI =
      pdfFileInfos.some((info) => info.size > LARGE_FILE_THRESHOLD) ||
      totalPdfSize > MAX_INLINE_TOTAL_SIZE ||
      pdfUrls.length > 5; // Use File API for many files to avoid hitting limits

    if (shouldUseFileAPI && pdfFileInfos.length > 0) {
      console.log("Using File API for PDF processing...");

      // Process PDFs using File API
      for (const pdfInfo of pdfFileInfos) {
        try {
          const fileBlob = new Blob([pdfInfo.arrayBuffer], {
            type: "application/pdf",
          });
          // const displayName = `pdf-${pdfInfo.index + 1}`;

          console.log(
            `Uploading PDF ${pdfInfo.index + 1} to Gemini File API...`,
          );
          const uploadedFile = await uploadFileToGemini(
            fileBlob,
            process.env.GEMINI_API_KEY!,
            // displayName
          );

          console.log(`Uploaded file: ${uploadedFile.file.name}`);
          uploadedFiles.push(uploadedFile.file.name);

          // Wait for processing
          const fileStatus = await waitForFileProcessing(
            uploadedFile.file.name,
            process.env.GEMINI_API_KEY!,
          );
          console.log(`File processed successfully: ${fileStatus.state}`);

          // Add to content parts
          if (fileStatus.uri && fileStatus.mimeType) {
            contentParts.push({
              fileData: {
                fileUri: fileStatus.uri,
                mimeType: fileStatus.mimeType,
              },
            });
          } else {
            throw new Error("File URI or MIME type not available");
          }
        } catch (error) {
          console.error(`Error processing PDF ${pdfInfo.index + 1}:`, error);
          throw new Error(
            `Failed to process PDF ${pdfInfo.index + 1}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }
    } else if (pdfFileInfos.length > 0) {
      console.log("Using inline data for PDF processing...");

      // Process PDFs using inline data
      for (const pdfInfo of pdfFileInfos) {
        const filePart = {
          inlineData: {
            data: Buffer.from(pdfInfo.arrayBuffer).toString("base64"),
            mimeType: "application/pdf",
          },
        };

        contentParts.push(filePart);
        console.log(
          `PDF ${
            pdfInfo.index + 1
          } processed successfully and added to contentParts`,
        );
      }
    }

    // Add text content if available
    if (textContent && textContent.trim()) {
      contentParts.push({
        text: `TEXT FILE CONTENT TO ANALYZE:\n\n${textContent}`,
      });
      console.log(`Text content added to contentParts`);
    }

    // Add the main prompt
    contentParts.push({
      text: userPrompt,
    });

    console.log(
      `Total contentParts: ${contentParts.length}, PDFs processed: ${pdfFileInfos.length}`,
    );

    // Generate content with retry logic
    let result;
    let lastError;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        console.log(
          `Generating content for multiple files (attempt ${attempt}/3)...`,
        );
        result = await model.generateContent(contentParts);
        console.log(
          `Multiple files content generation succeeded on attempt ${attempt}`,
        );
        break; // Success, exit retry loop
      } catch (error) {
        lastError = error;
        console.error(
          `Multiple files generation attempt ${attempt} failed:`,
          error,
        );

        if (attempt < 3) {
          const waitTime = Math.pow(2, attempt) * 1000; // Exponential backoff: 2s, 4s
          console.log(`Retrying in ${waitTime / 1000} seconds...`);
          await new Promise((resolve) => setTimeout(resolve, waitTime));
        }
      }
    }

    // If all retries failed, try fallback
    if (!result && lastError) {
      console.error("All attempts failed, trying fallback:", lastError);

      // Enhanced fallback logic
      if (textContent && textContent.trim()) {
        console.log(
          "Falling back to text-only generation due to PDF processing issues",
        );
        const fallbackPrompt = `${userPrompt}\n\nContent to analyze:\n${textContent}`;
        try {
          result = await model.generateContent([{ text: fallbackPrompt }]);
        } catch (fallbackError) {
          throw new Error(
            `PDF generation and text fallback both failed: ${
              fallbackError instanceof Error
                ? fallbackError.message
                : String(fallbackError)
            }`,
          );
        }
      } else {
        // If no text content and PDF processing failed, provide more specific error
        const errorMessage =
          lastError instanceof Error ? lastError.message : String(lastError);
        throw new Error(
          `PDF processing failed after 3 attempts and no text content available for fallback: ${errorMessage}`,
        );
      }
    }

    const response = await result.response;
    const text = response.text();

    // Get usage info
    const usageMetadata = response.usageMetadata;

    return {
      content: [{ text }],
      usage: {
        input_tokens: usageMetadata?.promptTokenCount || 0,
        output_tokens: usageMetadata?.candidatesTokenCount || 0,
      },
    };
  } catch (error) {
    console.error("Error in generateGeminiCompletionForMultipleFiles:", error);
    throw error;
  } finally {
    // Cleanup uploaded files
    if (uploadedFiles.length > 0) {
      console.log(`Cleaning up ${uploadedFiles.length} uploaded files...`);
      for (const fileName of uploadedFiles) {
        try {
          await deleteFile(fileName, process.env.GEMINI_API_KEY!);
          console.log(`Cleaned up uploaded file: ${fileName}`);
        } catch (cleanupError) {
          console.warn(
            `Failed to cleanup uploaded file: ${fileName}`,
            cleanupError,
          );
        }
      }
    }
  }
}

export function buildSystemPrompt(
  styleGuideDefinition: {
    prompt_text: string;
    preprompt_text: string;
    ai_summary: string;
  },
  styleGuideTemplate: {
    prompt_text: string;
    preprompt_text: string;
    ai_summary: string;
  },
  styleGuidePrompt: { prompt_text: string } | undefined,
) {
  let systemPrompt =
    "You are a Style Guide Assistant that helps users understand and apply style guides.";

  // Add the AI summary from style guide definition if available
  if (styleGuideDefinition?.ai_summary) {
    systemPrompt += `\n\n${styleGuideDefinition.ai_summary}`;
  }

  // Add the prompt text from style guide template if available
  if (styleGuideTemplate?.prompt_text) {
    systemPrompt += `\n\n${styleGuideTemplate.prompt_text}`;
  }
  if (styleGuidePrompt?.prompt_text) {
    systemPrompt += `\n\n${styleGuidePrompt.prompt_text}`;
  }

  return systemPrompt;
}

export async function updateGlossaryAssistant(
  supabase: SupabaseClient,
  instructions: string,
  model: string,
) {
  const openai = new OpenAI({ apiKey: process.env.NEXT_PUBLIC_OPENAI_API_KEY });

  // Step 1: Find and delete the existing assistant
  const { data: assistantData, error: assistantError } = await supabase
    .from("assistants")
    .select("assistant_id")
    .eq("type", "glossary")
    .maybeSingle();

  if (assistantError) {
    console.error("❌ Error checking for existing assistant:", assistantError);
    // throw new Error(
    //   `Failed to check for existing assistant: ${assistantError.message}`
    // );
  }

  // Delete the existing assistant if found
  if (assistantData?.assistant_id) {
    try {
      customLog(
        `🗑️ Deleting existing assistant: ${assistantData.assistant_id}`,
      );
      // Delete from OpenAI
      await openai.beta.assistants.del(assistantData.assistant_id);

      // Delete from our database
      const { error: deleteError } = await supabase
        .from("assistants")
        .delete()
        .eq("assistant_id", assistantData.assistant_id);

      if (deleteError) {
        console.error(
          "❌ Error deleting assistant from database:",
          deleteError,
        );
        throw new Error(
          `Failed to delete assistant from database: ${deleteError.message}`,
        );
      }

      customLog(
        `✅ Assistant ${assistantData.assistant_id} deleted successfully`,
      );
    } catch (error) {
      console.error("❌ Error during assistant deletion:", error);

      // Even if OpenAI deletion fails, try to clean up our database
      const { error: deleteError } = await supabase
        .from("assistants")
        .delete()
        .eq("assistant_id", assistantData.assistant_id);

      if (deleteError) {
        console.error(
          "❌ Error cleaning up assistant in database:",
          deleteError,
        );
      }

      // Continue to create a new assistant despite deletion errors
      customLog(
        "⚠️ Proceeding with assistant creation despite deletion errors",
      );
    }
  } else {
    customLog("ℹ️ No existing assistant found to delete");
  }

  // Step 2: Create a new assistant with the provided instructions
  customLog("🤖 Creating new OpenAI glossary assistant");
  try {
    const combinedText = filterDocTypesFromPrompt(
      await getAllDocDescriptions(),
      instructions,
    );
    customLog("instruction set", combinedText);
    const assistant = await openai.beta.assistants.create({
      name: "Glossary Assistant",
      instructions: combinedText,
      tools: [{ type: "file_search" }],
      model: model,
    });

    customLog(`✅ New assistant created, id: ${assistant.id}`);

    // Store the new assistant in our database
    const { error: insertError } = await supabase.from("assistants").insert([
      {
        assistant_id: assistant.id,
        type: "glossary",
      },
    ]);

    if (insertError) {
      console.error("❌ Error storing assistant in database:", insertError);
      throw new Error(
        `Failed to store assistant in database: ${insertError.message}`,
      );
    }

    return assistant;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("❌ Error creating new glossary assistant:", errorMessage);
    throw new Error(`Failed to create new glossary assistant: ${errorMessage}`);
  }
}
export async function updateStyleGuideAssistant(
  supabase: SupabaseClient,
  instructions: string,
  model: string,
) {
  const openai = new OpenAI({ apiKey: process.env.NEXT_PUBLIC_OPENAI_API_KEY });
  customLog("🔄 Updating style guide assistant");

  // Step 1: Find and delete the existing assistant
  const { data: assistantData, error: assistantError } = await supabase
    .from("assistants")
    .select("assistant_id")
    .eq("type", "style-guide")
    .maybeSingle();

  if (assistantError) {
    console.error("❌ Error checking for existing assistant:", assistantError);
    throw new Error(
      `Failed to check for existing assistant: ${assistantError.message}`,
    );
  }

  // Delete the existing assistant if found
  if (assistantData?.assistant_id) {
    try {
      customLog(
        `🗑️ Deleting existing assistant: ${assistantData.assistant_id}`,
      );
      // Delete from OpenAI
      await openai.beta.assistants.del(assistantData.assistant_id);

      // Delete from our database
      const { error: deleteError } = await supabase
        .from("assistants")
        .delete()
        .eq("assistant_id", assistantData.assistant_id);

      if (deleteError) {
        console.error(
          "❌ Error deleting assistant from database:",
          deleteError,
        );
        throw new Error(
          `Failed to delete assistant from database: ${deleteError.message}`,
        );
      }

      customLog(
        `✅ Assistant ${assistantData.assistant_id} deleted successfully`,
      );
    } catch (error) {
      console.error("❌ Error during assistant deletion:", error);

      // Even if OpenAI deletion fails, try to clean up our database
      const { error: deleteError } = await supabase
        .from("assistants")
        .delete()
        .eq("assistant_id", assistantData.assistant_id);

      if (deleteError) {
        console.error(
          "❌ Error cleaning up assistant in database:",
          deleteError,
        );
      }

      // Continue to create a new assistant despite deletion errors
      customLog(
        "⚠️ Proceeding with assistant creation despite deletion errors",
      );
    }
  } else {
    customLog("ℹ️ No existing style guide assistant found to delete");
  }

  // Step 2: Create a new assistant with the provided instructions
  customLog("🤖 Creating new OpenAI style guide assistant");
  try {
    const assistant = await openai.beta.assistants.create({
      name: "Style Guide Assistant",
      instructions: instructions,
      tools: [{ type: "file_search" }],
      model: model,
    });

    customLog(`✅ New assistant created, id: ${assistant.id}`);

    // Store the new assistant in our database
    const { error: insertError } = await supabase.from("assistants").insert([
      {
        assistant_id: assistant.id,
        type: "style-guide",
      },
    ]);

    if (insertError) {
      console.error("❌ Error storing assistant in database:", insertError);
      throw new Error(
        `Failed to store assistant in database: ${insertError.message}`,
      );
    }

    return assistant;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("❌ Error creating new style guide assistant:", errorMessage);
    throw new Error(
      `Failed to create new style guide assistant: ${errorMessage}`,
    );
  }
}
export async function deleteStyleGuideAssistant(supabase: SupabaseClient) {
  const openai = new OpenAI({ apiKey: process.env.NEXT_PUBLIC_OPENAI_API_KEY });
  customLog("🗑️ Deleting existing style guide assistant");

  // Find the existing assistant
  const { data: assistantData, error: assistantError } = await supabase
    .from("assistants")
    .select("assistant_id")
    .eq("type", "style-guide")
    .maybeSingle();

  if (assistantError) {
    console.error("❌ Error checking for existing assistant:", assistantError);
    return false;
  }

  if (assistantData?.assistant_id) {
    try {
      // Delete from OpenAI
      await openai.beta.assistants.del(assistantData.assistant_id);

      // Delete from our database
      const { error: deleteError } = await supabase
        .from("assistants")
        .delete()
        .eq("assistant_id", assistantData.assistant_id);

      if (deleteError) {
        console.error(
          "❌ Error deleting assistant from database:",
          deleteError,
        );
        return false;
      }

      customLog(
        `✅ Assistant ${assistantData.assistant_id} deleted successfully`,
      );
      return true;
    } catch (error) {
      console.error("❌ Error deleting assistant from OpenAI:", error);

      // Even if OpenAI deletion fails, try to remove from our DB
      const { error: deleteError } = await supabase
        .from("assistants")
        .delete()
        .eq("assistant_id", assistantData.assistant_id);
      if (deleteError) {
        console.error(
          "❌ Error deleting assistant from database:",
          deleteError,
        );
        return false;
      }
      return false;
    }
  }

  return true; // No assistant to delete
}

/**
 * Processes multiple files for a multi-document request to Claude
 */
export async function processMultipleFiles(
  fileUrls: string,
  processedPrompt: string,
  model: string = MODEL.keyname,
  maxTokens: number = 16384,
  temperature: number = 0.4,
  systemPrompt?: string,
) {
  try {
    const splittedFileUrls = fileUrls.split(",");
    console.log("TEMPERATURE", temperature);

    // Create content array with multiple file references first, then the prompt
    const content = [
      // Add all documents first
      ...splittedFileUrls.map((url) => ({
        type: "document",
        source: {
          type: "url",
          url: url.trim(),
        },
      })),
      // Then add the text prompt
      { type: "text", text: processedPrompt },
    ];

    // Create message request
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const messageOptions: any = {
      model,
      max_tokens: maxTokens,
      messages: [{ role: "user", content }],
      temperature,
    };

    // Add system prompt if provided
    if (systemPrompt) {
      messageOptions.system = systemPrompt;
    }

    // Send request to Anthropic API
    const completion = await anthropic.messages.create(messageOptions);

    return completion;
  } catch (error) {
    console.error("Error processing multiple files:", error);
    throw error;
  }
}

export async function getAssistant(
  supabase: SupabaseClient,
  type: "style-guide" | "glossary",
) {
  customLog("🔍 Looking for existing style guide assistant");

  // Check for any existing assistant with the 'style-guide' type
  const { data: assistantData, error: assistantError } = await supabase
    .from("assistants")
    .select("assistant_id")
    .eq("type", type)
    .maybeSingle();

  if (assistantError) {
    console.error("❌ Error checking for existing assistant:", assistantError);
    throw new Error(
      `Failed to check for existing assistant: ${assistantError.message}`,
    );
  }

  return { id: assistantData!.assistant_id };
}
