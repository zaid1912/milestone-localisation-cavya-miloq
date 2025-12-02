import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/utils/supabase/server";
import { MAX_NUMBER_OF_REVISIONS } from "@/utils/constants";
import { getActiveModel } from "@/utils/modelLoader";
import {
  fetchPromptFromDB,
  generateCompletion,
  processPromptTemplate,
} from "@/lib/sharedBackendFunctions";
import { systemPrompt } from "@/utils/prompts/analyser.prompt";
import { encryptGlossaryOrStyleguide } from "@/utils/encryption";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  shouldChunkTextContent,
  splitTextIntoChunks,
} from "@/utils/pdfChunking";

interface AnalyserRequest {
  content: string;
  fileUrl: string;
  revision_prompt?: string;
  file_name: string;
  file_type: string;
  analyser_id?: string;
  original_response?: string;
  previous_analyser: string;
  totalFileSize?: number;
}

export async function POST(request: NextRequest) {
  try {
    const body: AnalyserRequest = await request.json();
    const MODEL = await getActiveModel();

    const {
      content,
      fileUrl,
      revision_prompt = "",
      file_name,
      file_type,
      analyser_id = "",
      previous_analyser,
      totalFileSize,
    } = body;

    // Check if this is a revision or initial creation
    const isRevision = Boolean(analyser_id && revision_prompt);
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const user_id = user?.id;
    if (!user_id) {
      return NextResponse.json(
        { error: "User ID is required" },
        { status: 400 }
      );
    }

    // STEP 1: DEDUCT CREDITS FIRST (for new analyser creation only)
    let analyserId = analyser_id;
    let remainingCredits;

    if (!isRevision) {
      // For new analyser creation, create a placeholder entry and deduct credits immediately
      const { data: placeholderData, error: placeholderError } = await supabase
        .from("analysers")
        .insert([
          {
            user_id,
            file_name: file_name || "placeholder",
            file_type: file_type || "text/plain",
            fileUrl: fileUrl || "",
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
        console.error("Error creating placeholder analyser:", placeholderError);
        return NextResponse.json(
          { error: "Failed to initialize analyser creation" },
          { status: 500 }
        );
      }

      analyserId = placeholderData.analyser_id;

      // Now deduct credits using RPC - THIS HAPPENS BEFORE ANY AI GENERATION
      const adminClient = createAdminClient();
      const { error: creditError } = await adminClient.rpc(
        "deduct_credits_and_record_analyser_usage",
        {
          p_user_id: user_id,
          p_analyser_id: analyserId,
          p_credits_to_deduct: 1,
        }
      );

      if (creditError) {
        console.error("Credit deduction error:", creditError);
        // Delete the placeholder analyser since credit deduction failed
        await supabase.from("analysers").delete().eq("analyser_id", analyserId);

        if (creditError.message.includes("insufficient credits")) {
          return NextResponse.json(
            {
              error:
                "You don't have enough credits to generate an analysis. Please purchase more credits.",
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

    let completion;
    const analyserTemplate = await fetchPromptFromDB(
      supabase,
      "analyser_template"
    );

    if (file_type === "application/pdf") {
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
      completion = await generateCompletion(
        MODEL?.keyname,
        8192,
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
                text: processedPrompt + analyserTemplate.prompt_text,
              },
            ],
            role: "user",
          },
        ],
        MODEL.temperature_analyser || 0.1,
        systemPrompt()
      );

      const resultText = completion?.content
        .map((block) => ("text" in block ? block.text : ""))
        .join("\n");

      const input_tokens = completion?.usage?.input_tokens;
      const output_tokens = completion?.usage?.output_tokens;

      // Handle database operations
      if (isRevision) {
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
          return NextResponse.json(
            { error: "Failed to save generated analysis" },
            { status: 500 }
          );
        }

        const { data: finalData } = await supabase
          .from("analysers")
          .select()
          .eq("analyser_id", analyserId)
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
      const chunkCheck = shouldChunkTextContent(textContent, "English");

      console.log(
        `Analyser - Text content analysis: ${chunkCheck.estimatedTokens} tokens, shouldChunk: ${chunkCheck.shouldChunk}, chunks needed: ${chunkCheck.totalChunks}`
      );

      if (chunkCheck.shouldChunk && !isRevision) {
        // Process large text files in chunks
        console.log(
          `Processing large text file in ${chunkCheck.totalChunks} chunks to avoid token limit...`
        );

        const textChunks = splitTextIntoChunks(
          textContent,
          "English",
          chunkCheck.totalChunks
        );

        const analyserResults: string[] = [];
        let totalInputTokens = 0;
        let totalOutputTokens = 0;

        // Process each chunk
        for (let i = 0; i < textChunks.length; i++) {
          console.log(
            `Processing chunk ${i + 1}/${textChunks.length} (${textChunks[i].length} characters)...`
          );

          const promptTemplate = await fetchPromptFromDB(
            supabase,
            "analyser_prompt"
          );

          const chunkPayload = {
            content: textChunks[i],
          };

          const sanitizedPayload = Object.fromEntries(
            Object.entries(chunkPayload).map(([key, value]) => [
              key,
              value ?? "",
            ])
          );

          const chunkPrompt = processPromptTemplate(
            promptTemplate.preprompt_text,
            promptTemplate.prompt_text,
            sanitizedPayload
          );

          // Add chunking context to the prompt
          const chunkNote =
            textChunks.length > 1
              ? `\n\nNote: This is part ${i + 1} of ${
                  textChunks.length
                } of the document. Analyze this section.`
              : "";

          const chunkCompletion = await generateCompletion(
            MODEL?.keyname,
            8192,
            [
              {
                role: "user",
                content: chunkPrompt + analyserTemplate.prompt_text + chunkNote,
              },
            ],
            MODEL.temperature_analyser || 0.1,
            systemPrompt()
          );

          const chunkResult = chunkCompletion?.content
            .map((block) => ("text" in block ? block.text : ""))
            .join("\n");

          analyserResults.push(chunkResult);
          totalInputTokens += chunkCompletion?.usage?.input_tokens || 0;
          totalOutputTokens += chunkCompletion?.usage?.output_tokens || 0;

          console.log(
            `Chunk ${i + 1} completed: ${
              chunkCompletion?.usage?.input_tokens
            } input tokens, ${chunkCompletion?.usage?.output_tokens} output tokens`
          );
        }

        // Merge analysis results (concatenate with section markers)
        console.log(`Merging ${analyserResults.length} analysis chunks...`);
        const resultText = analyserResults.join("\n\n---\n\n");

        const input_tokens = totalInputTokens;
        const output_tokens = totalOutputTokens;

        console.log(
          `Merged analysis length: ${resultText.length} characters`
        );
        console.log(
          `Total tokens used: ${totalInputTokens} input, ${totalOutputTokens} output`
        );

        // Update the placeholder analyser with actual generated content
        const encryptedAnalyser = encryptGlossaryOrStyleguide(
          resultText,
          user_id
        );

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
          return NextResponse.json(
            { error: "Failed to save generated analysis" },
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
          result: resultText,
          data: [finalData],
          revision_count: 0,
          remainingCredits,
          chunking: {
            totalChunks: textChunks.length,
            mergedFrom: analyserResults.length,
            summary: `Processed large file in ${analyserResults.length} chunks and merged results`,
          },
        });
      } else {
        // Normal processing for small files or revisions
        const promptTemplate = await fetchPromptFromDB(
          supabase,
          isRevision ? "analyser_revision_prompt" : "analyser_prompt"
        );

        const payload = isRevision
          ? {
              content: textContent,
              ...(revision_prompt ? { revision_prompt } : {}),
              previous_analyser,
            }
          : {
              content: textContent,
            };
        const sanitizedPayload = Object.fromEntries(
          Object.entries(payload).map(([key, value]) => [key, value ?? ""])
        );
        const processedPrompt = processPromptTemplate(
          promptTemplate.preprompt_text,
          promptTemplate.prompt_text,
          sanitizedPayload
        );

        completion = await generateCompletion(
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

        const resultText = completion?.content
          .map((block) => ("text" in block ? block.text : ""))
          .join("\n");

        const input_tokens = completion?.usage?.input_tokens;
        const output_tokens = completion?.usage?.output_tokens;

        // Handle database operations
        if (isRevision) {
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
            return NextResponse.json(
              { error: "Failed to save generated analysis" },
              { status: 500 }
            );
          }

          const { data: finalData } = await supabase
            .from("analysers")
            .select()
            .eq("analyser_id", analyserId)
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
            : "Failed to generate analysis",
      },
      { status: 500 }
    );
  }
}
