import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/utils/supabase/server";
import { MAX_NUMBER_OF_REVISIONS } from "@/utils/constants";
import { getActiveModel } from "@/utils/modelLoader";
import {
  fetchPromptFromDB,
  generateCompletion,
  processPromptTemplate,
} from "@/lib/sharedBackendFunctions";
import { systemPrompt } from "@/utils/prompts/styleguide.prompt";
import { encryptGlossaryOrStyleguide } from "@/utils/encryption";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  shouldChunkTextContent,
  splitTextIntoChunks,
  mapWithConcurrency,
  CHUNKING_CONFIG,
} from "@/utils/pdfChunking";
import { streamWithHeartbeat } from "@/lib/streamWithHeartbeat";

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
export const maxDuration = 800;

// The HTTP response is streamed with keep-alive heartbeats so corporate
// proxies (e.g. Zscaler) don't reset the idle connection during the long AI
// generation. `core` holds the original, unchanged handler logic; the exported
// POST wraps it. See lib/streamWithHeartbeat.ts.
export async function POST(request: NextRequest) {
  return streamWithHeartbeat(() => core(request));
}

async function core(request: NextRequest) {
  // Hoisted so the outer catch can clean up the placeholder row if the AI call throws.
  let placeholderStyleGuideId: string | null = null;
  let supabaseForCleanup: Awaited<ReturnType<typeof createClient>> | null =
    null;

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
    supabaseForCleanup = supabase;
    const adminClient = createAdminClient();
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

      // For new style guide creation, create a placeholder entry; credits are deducted AFTER generation succeeds.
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
        1, // Allow 1 continuation max (prevents Vercel timeout)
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

        // The prompt template is identical for every chunk — fetch it once
        // instead of re-querying the DB per chunk.
        const promptTemplate = await fetchPromptFromDB(
          supabase,
          "style_guide_prompt",
        );

        // Process chunks concurrently (bounded). Chunks are independent and
        // concatenated afterwards, so running them in parallel makes total
        // time ≈ the slowest chunk instead of the sum.
        const chunkOutcomes = await mapWithConcurrency(
          textChunks,
          CHUNKING_CONFIG.CHUNK_CONCURRENCY,
          async (chunkText, i) => {
            console.log(
              `Processing chunk ${i + 1}/${textChunks.length} (${chunkText.length} characters)...`,
            );

            const chunkPayload = {
              content: chunkText,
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
              1, // Allow 1 continuation max per chunk
            );

            const chunkResult = chunkCompletion?.content
              .map((block) => ("text" in block ? block.text : ""))
              .join("\n");

            console.log(
              `Chunk ${i + 1} completed: ${
                chunkCompletion?.usage?.input_tokens
              } input tokens, ${chunkCompletion?.usage?.output_tokens} output tokens`,
            );

            return {
              text: chunkResult ?? "",
              inputTokens: chunkCompletion?.usage?.input_tokens || 0,
              outputTokens: chunkCompletion?.usage?.output_tokens || 0,
            };
          },
        );

        // Results come back in input order, so chunk ordering is preserved.
        const styleGuideResults: string[] = chunkOutcomes.map((o) => o.text);
        const totalInputTokens = chunkOutcomes.reduce(
          (sum, o) => sum + o.inputTokens,
          0,
        );
        const totalOutputTokens = chunkOutcomes.reduce(
          (sum, o) => sum + o.outputTokens,
          0,
        );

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
          1, // Allow 1 continuation max (prevents Vercel timeout)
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
            : "Failed to generate style guide",
      },
      { status: 500 },
    );
  }
}
