import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/utils/supabase/server";
import { MAX_NUMBER_OF_REVISIONS } from "@/utils/constants";
import { getActiveModel } from "@/utils/modelLoader";
import {
  fetchPromptFromDB,
  generateCompletion,
  createCompletionStream,
  processPromptTemplate,
} from "@/lib/sharedBackendFunctions";
import { systemPrompt } from "@/utils/prompts/styleguide.prompt";
import { encryptGlossaryOrStyleguide } from "@/utils/encryption";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  shouldChunkTextContent,
  splitTextIntoChunks,
} from "@/utils/pdfChunking";

interface StyleGuideRequest {
  content: string;
  fileUrl: string;
  target_languages: string[];
  source_language: string;
  documentType: string;
  client: string;
  audience: string;
  revision_prompt?: string;
  file_name: string;
  file_type: string;
  style_guide_id?: string;
  original_response?: string;
  previous_style_guide: string;
  totalFileSize?: number;
  // MODEL: string;
}

// Match Vercel project-level Function Max Duration setting
export const maxDuration = 500;

export async function POST(request: NextRequest) {
  try {
    const body: StyleGuideRequest = await request.json();
    const MODEL = await getActiveModel();

    // customLog("MODEL", MODEL);

    const {
      content,
      fileUrl,
      target_languages,
      source_language,
      documentType,
      client,
      audience,
      revision_prompt = "",
      file_name,
      file_type,
      style_guide_id = "",
      previous_style_guide,
      totalFileSize,
      // MODEL,
    } = body;

    // Check if this is a revision or initial creation
    const isRevision = Boolean(style_guide_id && revision_prompt);
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const user_id = user?.id;
    if (!user_id) {
      return NextResponse.json(
        { error: "User ID is required" },
        { status: 400 },
      );
    }

    // For new generation (non-revision), use streaming response to prevent timeouts.
    // Credits are deducted AFTER successful generation in the streaming handler (Fix #2).
    if (!isRevision) {
      return handleStreamingGeneration(body, MODEL, supabase, user_id);
    }

    // === REVISION PATH (below) - returns JSON ===
    // STEP 1: DEDUCT CREDITS FIRST (for new style guide creation only)
    let styleGuideId = style_guide_id;
    let remainingCredits;

    if (!isRevision) {
      // For new style guide creation, create a placeholder entry and deduct credits immediately
      const { data: placeholderData, error: placeholderError } = await supabase
        .from("style_guides")
        .insert([
          {
            user_id,
            file_name: file_name || "placeholder",
            file_type: file_type || "text/plain",
            target_languages: target_languages || [],
            source_language: source_language || "",
            document_type: documentType || "",
            client: client || "",
            fileUrl: fileUrl || "",
            target_audience: audience || "",
            generated_text: "", // Will be updated after generation
            input_tokens: 0,
            output_tokens: 0,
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

      // Now deduct credits using RPC - THIS HAPPENS BEFORE ANY AI GENERATION
      const adminClient = createAdminClient();
      const { error: creditError } = await adminClient.rpc(
        "deduct_credits_and_record_style_guide_usage",
        {
          p_user_id: user_id,
          p_style_guide_id: styleGuideId,
          p_credits_to_deduct: 2,
        },
      );

      if (creditError) {
        console.error("Credit deduction error:", creditError);
        // Delete the placeholder style guide since credit deduction failed
        await supabase
          .from("style_guides")
          .delete()
          .eq("style_guide_id", styleGuideId);

        if (creditError.message.includes("insufficient credits")) {
          return NextResponse.json(
            {
              error:
                "You don't have enough credits to generate a style guide. Please purchase more credits.",
            },
            { status: 400 },
          );
        }

        return NextResponse.json(
          { error: "Failed to process credits. Please try again later." },
          { status: 500 },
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

    let completion;
    const styleGuideTemplate = await fetchPromptFromDB(
      supabase,
      "style_guide_template",
    );
    // const styleGuideDefinition = await fetchPromptFromDB(
    //   supabase,
    //   "style_guide_definition"
    // );

    if (file_type === "application/pdf") {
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
            documentType,
            client,
            audience,
            ...(revision_prompt ? { revision_prompt } : {}),
            previous_style_guide,
            target_languages: Array.isArray(target_languages)
              ? target_languages.join(", ")
              : String(target_languages),
          }
        : {
            documentType,
            client,
            audience,
            source_language,
            target_languages: Array.isArray(target_languages)
              ? target_languages.join(", ")
              : String(target_languages),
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
        MODEL?.keyname,
        16384,
        [
          {
            content: [
              {
                type: "document",
                source: {
                  type: "url",
                  url: content,
                },
              },
              {
                type: "text",
                text:
                  // styleGuideDefinition.ai_summary +
                  processedPrompt + styleGuideTemplate.prompt_text,
              },
            ],
            role: "user",
          },
        ],
        MODEL.temperature,
        systemPrompt(),
      );

      const resultText = completion?.content
        .map((block) => ("text" in block ? block.text : ""))
        .join("\n");

      const input_tokens = completion?.usage?.input_tokens;
      const output_tokens = completion?.usage?.output_tokens;

      // Handle database operations
      if (isRevision) {
        const encryptedStyleguideRevision = encryptGlossaryOrStyleguide(
          resultText,
          user_id,
        );
        const { data: revisionData, error: revisionError } = await supabase
          .from("style_guide_revisions")
          .insert([
            {
              style_guide_id,
              user_id,
              revision_prompt,
              revision_generated_text: encryptedStyleguideRevision,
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

        const { data: updatedGuide } = await supabase
          .from("style_guides")
          .select("revision_count")
          .eq("style_guide_id", style_guide_id)
          .single();

        return NextResponse.json({
          result: resultText,
          revision_count: updatedGuide?.revision_count || 0,
          styleGuideRevision: revisionData,
        });
      } else {
        const encryptedStyleguide = encryptGlossaryOrStyleguide(
          resultText,
          user_id,
        );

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
          return NextResponse.json(
            { error: "Failed to save generated style guide" },
            { status: 500 },
          );
        }

        const { data: finalData } = await supabase
          .from("style_guides")
          .select()
          .eq("style_guide_id", styleGuideId)
          .single();

        return NextResponse.json({
          result: resultText,
          data: [finalData],
          revision_count: 0,
          remainingCredits,
        });
      }
    } else {
      // For non-PDF files, check if content needs chunking
      const textContent = content ? String(content) : "";
      const chunkCheck = shouldChunkTextContent(textContent, source_language);

      console.log(
        `Style Guide - Text content analysis: ${chunkCheck.estimatedTokens} tokens, shouldChunk: ${chunkCheck.shouldChunk}, chunks needed: ${chunkCheck.totalChunks}`,
      );

      if (chunkCheck.shouldChunk && !isRevision) {
        // Process large text files in chunks
        console.log(
          `Processing large text file in ${chunkCheck.totalChunks} chunks to avoid token limit...`,
        );

        const textChunks = splitTextIntoChunks(
          textContent,
          source_language,
          chunkCheck.totalChunks,
        );

        const styleGuideResults: string[] = [];
        let totalInputTokens = 0;
        let totalOutputTokens = 0;

        // Process each chunk
        for (let i = 0; i < textChunks.length; i++) {
          console.log(
            `Processing chunk ${i + 1}/${textChunks.length} (${textChunks[i].length} characters)...`,
          );

          const promptTemplate = await fetchPromptFromDB(
            supabase,
            "style_guide_prompt",
          );

          const chunkPayload = {
            content: textChunks[i],
            source_language,
            target_languages: Array.isArray(target_languages)
              ? target_languages.join(", ")
              : String(target_languages),
            documentType,
            client,
            audience,
          };

          const sanitizedPayload = Object.fromEntries(
            Object.entries(chunkPayload).map(([key, value]) => [
              key,
              value ?? "",
            ]),
          );

          const chunkPrompt = processPromptTemplate(
            promptTemplate.preprompt_text,
            promptTemplate.prompt_text,
            sanitizedPayload,
          );

          // Add chunking context to the prompt
          const chunkNote =
            textChunks.length > 1
              ? `\n\nNote: This is part ${i + 1} of ${
                  textChunks.length
                } of the document. Generate style guide recommendations for this section.`
              : "";

          const chunkCompletion = await generateCompletion(
            MODEL?.keyname,
            16384,
            [
              {
                role: "user",
                content:
                  chunkPrompt + styleGuideTemplate.prompt_text + chunkNote,
              },
            ],
            MODEL.temperature,
            systemPrompt(),
          );

          const chunkResult = chunkCompletion?.content
            .map((block) => ("text" in block ? block.text : ""))
            .join("\n");

          styleGuideResults.push(chunkResult);
          totalInputTokens += chunkCompletion?.usage?.input_tokens || 0;
          totalOutputTokens += chunkCompletion?.usage?.output_tokens || 0;

          console.log(
            `Chunk ${i + 1} completed: ${
              chunkCompletion?.usage?.input_tokens
            } input tokens, ${chunkCompletion?.usage?.output_tokens} output tokens`,
          );
        }

        // Merge style guide results (concatenate with section markers)
        console.log(
          `Merging ${styleGuideResults.length} style guide chunks...`,
        );
        const resultText = styleGuideResults.join("\n\n---\n\n");

        const input_tokens = totalInputTokens;
        const output_tokens = totalOutputTokens;

        console.log(
          `Merged style guide length: ${resultText.length} characters`,
        );
        console.log(
          `Total tokens used: ${totalInputTokens} input, ${totalOutputTokens} output`,
        );

        // Update the placeholder style guide with actual generated content
        const encryptedStyleguide = encryptGlossaryOrStyleguide(
          resultText,
          user_id,
        );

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
          return NextResponse.json(
            { error: "Failed to save generated style guide" },
            { status: 500 },
          );
        }

        // Get the updated style guide data
        const { data: finalData } = await supabase
          .from("style_guides")
          .select()
          .eq("style_guide_id", styleGuideId)
          .single();

        return NextResponse.json({
          result: resultText,
          data: [finalData],
          revision_count: 0,
          remainingCredits,
          chunking: {
            totalChunks: textChunks.length,
            mergedFrom: styleGuideResults.length,
            summary: `Processed large file in ${styleGuideResults.length} chunks and merged results`,
          },
        });
      } else {
        // Normal processing for small files or revisions
        const promptTemplate = await fetchPromptFromDB(
          supabase,
          isRevision ? "style_guide_revision_prompt" : "style_guide_prompt",
        );

        const payload = isRevision
          ? {
              content: textContent,
              target_languages: Array.isArray(target_languages)
                ? target_languages.join(", ")
                : String(target_languages),
              documentType,
              client,
              audience,
              ...(revision_prompt ? { revision_prompt } : {}),
              previous_style_guide,
            }
          : {
              content: textContent,
              source_language,
              target_languages: Array.isArray(target_languages)
                ? target_languages.join(", ")
                : String(target_languages),
              documentType,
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
          MODEL?.keyname,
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
        );

        const resultText = completion?.content
          .map((block) => ("text" in block ? block.text : ""))
          .join("\n");

        const input_tokens = completion?.usage?.input_tokens;
        const output_tokens = completion?.usage?.output_tokens;

        // Handle database operations
        if (isRevision) {
          const encryptedStyleguideRevision = encryptGlossaryOrStyleguide(
            resultText,
            user_id,
          );
          const { data: revisionData, error: revisionError } = await supabase
            .from("style_guide_revisions")
            .insert([
              {
                style_guide_id,
                user_id,
                revision_prompt,
                revision_generated_text: encryptedStyleguideRevision,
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

          const { data: updatedGuide } = await supabase
            .from("style_guides")
            .select("revision_count")
            .eq("style_guide_id", style_guide_id)
            .single();

          return NextResponse.json({
            result: resultText,
            revision_count: updatedGuide?.revision_count || 0,
            styleGuideRevision: revisionData,
          });
        } else {
          const encryptedStyleguide = encryptGlossaryOrStyleguide(
            resultText,
            user_id,
          );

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
            return NextResponse.json(
              { error: "Failed to save generated style guide" },
              { status: 500 },
            );
          }

          const { data: finalData } = await supabase
            .from("style_guides")
            .select()
            .eq("style_guide_id", styleGuideId)
            .single();

          return NextResponse.json({
            result: resultText,
            data: [finalData],
            revision_count: 0,
            remainingCredits,
          });
        }
      }
    }
  } catch (error) {
    console.error("Error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate style guide",
      },
      { status: 500 },
    );
  }
}

// ---------------------------------------------------------------------------
// Streaming handler for new style guide generation
// ---------------------------------------------------------------------------

/**
 * Stream Claude's response via SSE to keep the connection alive and prevent 504s.
 * Credits are deducted AFTER successful generation (not before).
 */
async function handleStreamingGeneration(
  body: StyleGuideRequest,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  MODEL: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  user_id: string,
) {
  const {
    content,
    fileUrl,
    target_languages,
    source_language,
    documentType,
    client,
    audience,
    file_name,
    file_type,
    totalFileSize,
  } = body;

  // Soft credit check (don't deduct yet)
  const adminClient = createAdminClient();
  const { data: creditData } = await adminClient
    .from("user_meta")
    .select("credits")
    .eq("id", user_id)
    .single();

  if (!creditData || creditData.credits < 2) {
    return NextResponse.json(
      {
        error:
          "You don't have enough credits to generate a style guide. Please purchase more credits.",
      },
      { status: 400 },
    );
  }

  // Fetch prompts before starting the stream (DB errors return JSON, not SSE)
  const styleGuideTemplate = await fetchPromptFromDB(
    supabase,
    "style_guide_template",
  );
  const promptKey =
    file_type === "application/pdf"
      ? "style_guide_pdf_prompt"
      : "style_guide_prompt";
  const promptTemplate = await fetchPromptFromDB(supabase, promptKey);

  if (!promptTemplate) {
    return NextResponse.json(
      { error: `Prompt not found for key: ${promptKey}` },
      { status: 500 },
    );
  }

  // --- Set up SSE stream ---
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();

  const sendEvent = async (data: Record<string, unknown>) => {
    try {
      await writer.write(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
    } catch {
      // Writer may be closed if client disconnected
    }
  };

  // Background processing (runs while response is already streaming to client)
  (async () => {
    let styleGuideId = "";
    let creditsDeducted = false;
    let fullText = "";
    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    try {
      // 1. Create placeholder record
      const { data: placeholderData, error: placeholderError } = await supabase
        .from("style_guides")
        .insert([
          {
            user_id,
            file_name: file_name || "placeholder",
            file_type: file_type || "text/plain",
            target_languages: target_languages || [],
            source_language: source_language || "",
            document_type: documentType || "",
            client: client || "",
            fileUrl: fileUrl || "",
            target_audience: audience || "",
            generated_text: "",
            input_tokens: 0,
            output_tokens: 0,
            ai_provider: MODEL?.keyname || "",
            total_file_size: totalFileSize || 0,
          },
        ])
        .select()
        .single();

      if (placeholderError || !placeholderData) {
        throw new Error("Failed to initialize style guide creation");
      }

      styleGuideId = placeholderData.style_guide_id;

      // Send styleGuideId to the client early so partial results can be associated
      await sendEvent({
        type: "started",
        styleGuideId,
        message: "Starting style guide generation...",
      });

      const onFirstChunk = async () => {
        const { error: creditError } = await adminClient.rpc(
          "deduct_credits_and_record_style_guide_usage",
          {
            p_user_id: user_id,
            p_style_guide_id: styleGuideId,
            p_credits_to_deduct: 2,
          },
        );

        if (creditError) {
          console.error("Early credit deduction failed:", creditError);
          // Don't throw — we still want to complete the generation.
        } else {
          creditsDeducted = true;
        }

        const { data: updatedCreditData } = await adminClient
          .from("user_meta")
          .select("credits")
          .eq("id", user_id)
          .single();
        await sendEvent({
          type: "credits_deducted",
          remainingCredits: updatedCreditData?.credits,
        });
      };

      // 2. Generate style guide (streaming)
      if (file_type === "application/pdf") {
        // --- PDF path ---
        const payload: Record<string, string> = {
          documentType: documentType || "",
          client: client || "",
          audience: audience || "",
          source_language: source_language || "",
          target_languages: Array.isArray(target_languages)
            ? target_languages.join(", ")
            : String(target_languages),
        };
        const processedPrompt = processPromptTemplate(
          promptTemplate.preprompt_text,
          promptTemplate.prompt_text,
          payload,
        );

        const messages = [
          {
            content: [
              {
                type: "document" as const,
                source: { type: "url" as const, url: content },
              },
              {
                type: "text" as const,
                text: processedPrompt + styleGuideTemplate.prompt_text,
              },
            ],
            role: "user" as const,
          },
        ];

        const result = await streamClaudeResponse(
          MODEL,
          messages,
          sendEvent,
          onFirstChunk,
        );
        fullText = result.fullText;
        totalInputTokens = result.inputTokens;
        totalOutputTokens = result.outputTokens;
      } else {
        // --- Non-PDF path ---
        const textContent = content ? String(content) : "";
        const chunkCheck = shouldChunkTextContent(textContent, source_language);

        console.log(
          `Streaming - Text content analysis: ${chunkCheck.estimatedTokens} tokens, shouldChunk: ${chunkCheck.shouldChunk}, chunks needed: ${chunkCheck.totalChunks}`,
        );

        if (chunkCheck.shouldChunk) {
          // Chunked streaming
          const textChunks = splitTextIntoChunks(
            textContent,
            source_language,
            chunkCheck.totalChunks,
          );
          const chunkResults: string[] = [];

          for (let i = 0; i < textChunks.length; i++) {
            await sendEvent({
              type: "status",
              message: `Processing part ${i + 1} of ${textChunks.length}...`,
            });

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
            const chunkPrompt = processPromptTemplate(
              promptTemplate.preprompt_text,
              promptTemplate.prompt_text,
              chunkPayload,
            );
            const chunkNote =
              textChunks.length > 1
                ? `\n\nNote: This is part ${i + 1} of ${textChunks.length} of the document. Generate style guide recommendations for this section.`
                : "";

            const messages = [
              {
                role: "user" as const,
                content:
                  chunkPrompt + styleGuideTemplate.prompt_text + chunkNote,
              },
            ];

            // Only pass onFirstChunk for the first chunk's streaming call
            const result = await streamClaudeResponse(
              MODEL,
              messages,
              sendEvent,
              i === 0 ? onFirstChunk : undefined,
            );
            chunkResults.push(result.fullText);
            totalInputTokens += result.inputTokens;
            totalOutputTokens += result.outputTokens;
          }

          fullText = chunkResults.join("\n\n---\n\n");
        } else {
          // Normal (non-chunked) streaming
          const payload: Record<string, string> = {
            content: textContent,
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
            payload,
          );

          const messages = [
            {
              role: "user" as const,
              content: processedPrompt + styleGuideTemplate.prompt_text,
            },
          ];

          const result = await streamClaudeResponse(
            MODEL,
            messages,
            sendEvent,
            onFirstChunk,
          );
          fullText = result.fullText;
          totalInputTokens = result.inputTokens;
          totalOutputTokens = result.outputTokens;
        }
      }

      // 3. Save generated content to DB
      const encryptedStyleguide = encryptGlossaryOrStyleguide(
        fullText,
        user_id,
      );

      const { error: updateError } = await supabase
        .from("style_guides")
        .update({
          generated_text: encryptedStyleguide,
          input_tokens: totalInputTokens,
          output_tokens: totalOutputTokens,
        })
        .eq("style_guide_id", styleGuideId);

      if (updateError) {
        console.error("Error updating style guide:", updateError);
        throw new Error("Failed to save generated style guide");
      }

      // 4. Get final data for the client
      const { data: finalData } = await supabase
        .from("style_guides")
        .select()
        .eq("style_guide_id", styleGuideId)
        .single();

      const { data: updatedUserData } = await adminClient
        .from("user_meta")
        .select("credits")
        .eq("id", user_id)
        .single();

      await sendEvent({
        type: "done",
        result: fullText,
        data: [finalData],
        revision_count: 0,
        remainingCredits: updatedUserData?.credits,
        styleGuideId,
      });
    } catch (error) {
      console.error("Streaming generation error:", error);

      if (styleGuideId && !creditsDeducted) {
        await supabase
          .from("style_guides")
          .delete()
          .eq("style_guide_id", styleGuideId)
          .catch(() => {});
      } else if (styleGuideId && creditsDeducted && fullText.length > 0) {
        console.log(
          `Saving partial result (${fullText.length} chars) for style guide ${styleGuideId}`,
        );
        const encryptedPartial = encryptGlossaryOrStyleguide(fullText, user_id);
        await supabase
          .from("style_guides")
          .update({
            generated_text: encryptedPartial,
            input_tokens: totalInputTokens,
            output_tokens: totalOutputTokens,
          })
          .eq("style_guide_id", styleGuideId)
          .catch(() => {});
      }

      await sendEvent({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Failed to generate style guide",
      });
    } finally {
      try {
        await writer.close();
      } catch {
        // Already closed
      }
    }
  })();

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Prevent Vercel's nginx proxy from buffering the stream
      "X-Accel-Buffering": "no",
    },
  });
}

/**
 * Stream a Claude completion, handling continuation if the response is truncated.
 * Sends text chunks via SSE as they arrive.
 *
 * @param onFirstChunk - Optional callback fired once after the first text chunk arrives.
 *                       Used to deduct credits once we know Claude is generating content.
 */
async function streamClaudeResponse(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  MODEL: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  messages: any[],
  sendEvent: (data: Record<string, unknown>) => Promise<void>,
  onFirstChunk?: () => Promise<void>,
): Promise<{ fullText: string; inputTokens: number; outputTokens: number }> {
  let fullText = "";
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let firstChunkFired = false;

  const MAX_CONTINUATIONS = 3;
  let continuations = 0;
  let currentMessages = messages;
  let stopReason = "";

  do {
    const stream = createCompletionStream(
      MODEL.keyname,
      16384,
      currentMessages,
      MODEL.temperature,
      systemPrompt(),
    );

    for await (const event of stream) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        fullText += event.delta.text;
        await sendEvent({ type: "chunk", text: event.delta.text });

        if (!firstChunkFired && onFirstChunk) {
          firstChunkFired = true;
          await onFirstChunk();
        }
      }
    }

    const finalMessage = await stream.finalMessage();
    totalInputTokens += finalMessage.usage?.input_tokens || 0;
    totalOutputTokens += finalMessage.usage?.output_tokens || 0;
    stopReason = finalMessage.stop_reason || "";

    // If truncated, continue generation
    if (stopReason === "max_tokens" && continuations < MAX_CONTINUATIONS) {
      continuations++;
      console.log(
        `Streaming: Response truncated, continuing (${continuations}/${MAX_CONTINUATIONS})...`,
      );
      currentMessages = [
        ...messages,
        { role: "assistant" as const, content: fullText },
        {
          role: "user" as const,
          content:
            "Your previous response was cut off. Please continue EXACTLY where you left off. Do not repeat any content that was already generated. Continue from the exact point of interruption.",
        },
      ];
    }
  } while (stopReason === "max_tokens" && continuations <= MAX_CONTINUATIONS);

  if (stopReason === "max_tokens") {
    console.warn(
      `Streaming: Response still truncated after ${MAX_CONTINUATIONS} continuations. Returning partial result.`,
    );
  }

  return {
    fullText,
    inputTokens: totalInputTokens,
    outputTokens: totalOutputTokens,
  };
}
