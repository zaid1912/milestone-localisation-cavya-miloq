// src/app/api/glossary/route.ts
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
import { encryptGlossaryOrStyleguide } from "@/utils/encryption";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  shouldChunkTextContent,
  splitTextIntoChunks,
  mergeGlossaries,
  mapWithConcurrency,
  CHUNKING_CONFIG,
} from "@/utils/pdfChunking";

// Match Vercel project-level Function Max Duration setting
export const maxDuration = 800;

export async function POST(request: NextRequest) {
  return streamWithHeartbeat(() => core(request));
}

async function core(request: NextRequest) {
  // Hoisted so the outer catch can clean up the placeholder row if the AI call throws.
  let placeholderGlossaryId: string | null = null;
  let supabaseForCleanup: Awaited<ReturnType<typeof createClient>> | null =
    null;

  try {
    const MODEL = await getActiveModel();

    // Extract data from request
    const {
      content,
      fileUrl,
      source_language,
      target_languages,
      documentType,
      revision_prompt = "",
      file_name,
      file_type,
      glossary_id = "",
      previous_glossary,
      totalFileSize,
    } = await request.json();

    let input_tokens;
    let output_tokens;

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
        { error: "User not authenticated" },
        { status: 401 },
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

      // For new glossary creation, create a placeholder entry; credits are deducted AFTER generation succeeds.
      const { data: placeholderData, error: placeholderError } = await supabase
        .from("glossaries")
        .insert([
          {
            user_id,
            fileUrl: fileUrl || "",
            file_name: file_name || "placeholder",
            file_type: file_type || "text/plain",
            source_language: source_language || "",
            target_languages: target_languages || [],
            document_type: documentType || "",
            generated_glossary: "", // Will be updated after generation
            revision_count: 0,
            input_tokens: 0,
            output_tokens: 0,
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

    let completion;

    // [Your existing completion generation logic remains the same...]
    if (file_type === "application/pdf") {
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
          }
        : {
            documentType: String(documentType),
            content: content ? String(content) : "",
            source_language: source_language ? String(source_language) : "",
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
              { type: "text", text: processedPrompt },
            ],
            role: "user",
          },
        ],
        MODEL.temperature_glossary,
        systemPrompt(),
        0, // No continuations for glossary — a term table doesn't need 16K+ tokens
      );

      input_tokens = completion?.usage?.input_tokens;
      output_tokens = completion?.usage?.output_tokens;

      const resultText = completion?.content
        .map((block) => ("text" in block ? block.text : ""))
        .join("\n");

      // Handle database operations with encryption
      if (isRevision) {
        // Encrypt the revision text before saving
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

        const { data: updatedGlossary } = await supabase
          .from("glossaries")
          .select("revision_count")
          .eq("id", glossary_id)
          .single();

        return NextResponse.json({
          result: resultText,
          revision_count: updatedGlossary?.revision_count || 0,
          glossaryRevision: revisionData,
        });
      } else {
        // Encrypt the glossary text before saving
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

        // Get the updated glossary data
        const { data: finalData } = await supabase
          .from("glossaries")
          .select()
          .eq("id", glossaryId)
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
        `Text content analysis: ${chunkCheck.estimatedTokens} tokens, shouldChunk: ${chunkCheck.shouldChunk}, chunks needed: ${chunkCheck.totalChunks}`,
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
          "glossary_prompt",
        );

        // Process chunks concurrently (bounded). Chunks are independent and
        // merged afterwards, so running them in parallel makes total time ≈
        // the slowest chunk instead of the sum.
        const chunkOutcomes = await mapWithConcurrency(
          textChunks,
          CHUNKING_CONFIG.CHUNK_CONCURRENCY,
          async (chunkText, i) => {
            console.log(
              `Processing chunk ${i + 1}/${textChunks.length} (${
                chunkText.length
              } characters)...`,
            );

            const chunkPayload = {
              documentType: String(documentType),
              content: chunkText,
              source_language,
              target_languages: Array.isArray(target_languages)
                ? target_languages.join(", ")
                : String(target_languages),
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
              docTypeDescription,
            );

            // Add chunking context to the prompt
            const chunkNote =
              textChunks.length > 1
                ? `\n\nNote: This is part ${i + 1} of ${
                    textChunks.length
                  } of the document. Extract ALL glossary terms from this section.`
                : "";

            const chunkCompletion = await generateCompletion(
              MODEL?.keyname,
              16384,
              [{ role: "user", content: chunkPrompt + chunkNote }],
              MODEL.temperature_glossary,
              systemPrompt(),
              0, // No continuations for glossary chunks
            );

            const chunkResult = chunkCompletion?.content
              .map((block) => ("text" in block ? block.text : ""))
              .join("\n");

            console.log(
              `Chunk ${i + 1} completed: ${
                chunkCompletion?.usage?.input_tokens
              } input tokens, ${
                chunkCompletion?.usage?.output_tokens
              } output tokens`,
            );

            return {
              text: chunkResult ?? "",
              inputTokens: chunkCompletion?.usage?.input_tokens || 0,
              outputTokens: chunkCompletion?.usage?.output_tokens || 0,
            };
          },
        );

        // Results come back in input order, so chunk ordering is preserved.
        const glossaryResults: string[] = chunkOutcomes.map((o) => o.text);
        const totalInputTokens = chunkOutcomes.reduce(
          (sum, o) => sum + o.inputTokens,
          0,
        );
        const totalOutputTokens = chunkOutcomes.reduce(
          (sum, o) => sum + o.outputTokens,
          0,
        );

        // Merge all glossaries
        console.log(`Merging ${glossaryResults.length} glossary chunks...`);
        const resultText = mergeGlossaries(
          glossaryResults,
          source_language,
          target_languages,
        );

        input_tokens = totalInputTokens;
        output_tokens = totalOutputTokens;

        console.log(`Merged glossary length: ${resultText.length} characters`);
        console.log(
          `Total tokens used: ${totalInputTokens} input, ${totalOutputTokens} output`,
        );

        // Update the placeholder glossary with actual generated content
        const encryptedGlossary = encryptGlossaryOrStyleguide(
          resultText,
          user_id,
        );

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

        // Get the updated glossary data
        const { data: finalData } = await supabase
          .from("glossaries")
          .select()
          .eq("id", glossaryId)
          .single();

        return NextResponse.json({
          result: resultText,
          data: [finalData],
          revision_count: 0,
          remainingCredits,
          chunking: {
            totalChunks: textChunks.length,
            mergedFrom: glossaryResults.length,
            summary: `Processed large file in ${glossaryResults.length} chunks and merged results`,
          },
        });
      } else {
        // Normal processing for small files or revisions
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
            }
          : {
              documentType: String(documentType),
              content: textContent,
              source_language,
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

        completion = await generateCompletion(
          MODEL?.keyname,
          16384,
          [{ role: "user", content: processedPrompt }],
          MODEL.temperature_glossary,
          systemPrompt(),
          0, // No continuations for glossary — a term table doesn't need 16K+ tokens
        );

        input_tokens = completion?.usage?.input_tokens;
        output_tokens = completion?.usage?.output_tokens;

        // For normal processing, extract result text from completion
        const resultText = completion?.content
          .map((block) => ("text" in block ? block.text : ""))
          .join("\n");

        // Handle database operations with encryption
        if (isRevision) {
          // Encrypt the revision text before saving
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
                revision_generated_text: encryptedRevisionText, // Save encrypted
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

          const { data: updatedGlossary } = await supabase
            .from("glossaries")
            .select("revision_count")
            .eq("id", glossary_id)
            .single();

          return NextResponse.json({
            result: resultText, // Return plain text to client
            revision_count: updatedGlossary?.revision_count || 0,
            glossaryRevision: revisionData,
          });
        } else {
          // Encrypt the glossary text before saving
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

          // Get the updated glossary data
          const { data: finalData } = await supabase
            .from("glossaries")
            .select()
            .eq("id", glossaryId)
            .single();

          return NextResponse.json({
            result: resultText, // Return plain text to client
            data: [finalData], // Return as array to match existing format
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
            : "Failed to generate glossary",
      },
      { status: 500 },
    );
  }
}
