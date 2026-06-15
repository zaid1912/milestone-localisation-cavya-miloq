import { NextRequest, NextResponse } from "next/server";
import { streamWithHeartbeat } from "@/lib/streamWithHeartbeat";

import { createClient } from "@/utils/supabase/server";
import { MAX_NUMBER_OF_REVISIONS } from "@/utils/constants";
import { getActiveModel } from "@/utils/modelLoader";
import {
  fetchPromptFromDB,
  processPromptTemplate,
  generateGeminiCompletion, // Import the shared function
} from "@/lib/sharedBackendFunctions";
import { systemPrompt } from "@/utils/prompts/styleguide.prompt";
import { encryptGlossaryOrStyleguide } from "@/utils/encryption";
import { createAdminClient } from "@/utils/supabase/admin";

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
  MODEL: string;
  style_guide_id?: string;
  original_response?: string;
  previous_style_guide: string;
  totalFileSize?: number;
}

// Match Vercel project-level Function Max Duration setting
export const maxDuration = 800;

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
    let modelName = await getActiveModel();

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
      MODEL,
      style_guide_id = "",
      previous_style_guide,
      totalFileSize,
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

    if (MODEL) {
      modelName = {
        keyname: MODEL,
        provider_id: 3,
        temperature: modelName.temperature,
        temperature_glossary: 1,
        temperature_analyser: 0.1,
      };
    }
    console.log("model", MODEL);
    console.log("modelName", modelName);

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
            ai_provider: modelName?.keyname || "",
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

      const completeUserPrompt =
        // styleGuideDefinition.ai_summary +
        processedPrompt + styleGuideTemplate.prompt_text;

      completion = await generateGeminiCompletion(
        modelName?.keyname,
        content, // This should be the PDF URL
        systemPrompt(),
        completeUserPrompt,
        32768, // Increased for large PDFs - Gemini 2.5 supports up to 65536 tokens
        modelName.temperature,
        true, // isDocument = true for PDF
      );
    } else {
      const promptTemplate = await fetchPromptFromDB(
        supabase,
        isRevision ? "style_guide_revision_prompt" : "style_guide_prompt",
      );

      if (!promptTemplate) {
        throw new Error(
          `Prompt not found for key: ${
            isRevision ? "style_guide_revision_prompt" : "style_guide_prompt"
          }`,
        );
      }

      const payload = isRevision
        ? {
            content,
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
            content,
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

      const completeUserPrompt =
        // styleGuideDefinition.ai_summary +
        processedPrompt + styleGuideTemplate.prompt_text;

      completion = await generateGeminiCompletion(
        modelName?.keyname,
        content, // Text content
        systemPrompt(),
        completeUserPrompt,
        16384, // Increased for Gemini 2.5 which supports up to 65536 tokens
        modelName.temperature,
        false, // isDocument = false for text
      );
    }

    const resultText = completion?.content
      .map((block) => ("text" in block ? block.text : ""))
      .join("\n");

    const input_tokens = completion?.usage?.input_tokens;
    const output_tokens = completion?.usage?.output_tokens;

    // Handle database operations
    if (isRevision) {
      // Insert revision record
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

      // Get the updated revision count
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

      // Update the placeholder style guide with actual generated content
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
        data: [finalData], // Return as array to match existing format
        revision_count: 0,
        remainingCredits,
      });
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
            : "Failed to generate style guide using Gemini",
      },
      { status: 500 },
    );
  }
}
