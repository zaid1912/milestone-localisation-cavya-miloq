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
import { systemPrompt } from "@/utils/prompts/analyser.prompt";
import { encryptGlossaryOrStyleguide } from "@/utils/encryption";
import { createAdminClient } from "@/utils/supabase/admin";

interface AnalyserRequest {
  content: string;
  fileUrl: string;
  revision_prompt?: string;
  file_name: string;
  file_type: string;
  MODEL: string;
  analyser_id?: string;
  original_response?: string;
  previous_analyser: string;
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
    const body: AnalyserRequest = await request.json();
    let modelName = await getActiveModel();

    const {
      content,
      fileUrl,
      revision_prompt = "",
      file_name,
      file_type,
      MODEL,
      analyser_id = "",
      previous_analyser,
      totalFileSize,
    } = body;

    // Check if this is a revision or initial creation
    const isRevision = Boolean(analyser_id && revision_prompt);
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
        { status: 400 }
      );
    }

    if (MODEL) {
      modelName = {
        keyname: MODEL,
        provider_id: 3,
        temperature: modelName.temperature,
        temperature_glossary: modelName.temperature_glossary,
        temperature_analyser: 0.1,
      };
    }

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

      // For new analyser creation, create a placeholder entry; credits are deducted AFTER generation succeeds.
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
            ai_provider: modelName?.keyname || "",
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
      placeholderAnalyserId = analyserId;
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

      // For PDFs with Gemini, the generateGeminiCompletion function handles file data internally

      completion = await generateGeminiCompletion(
        modelName?.keyname,
        content, // PDF URL
        systemPrompt(),
        processedPrompt + analyserTemplate.prompt_text,
        8192,
        modelName.temperature_analyser || 0.1,
        true // isDocument flag = true for PDF
      );
    } else {
      const promptTemplate = await fetchPromptFromDB(
        supabase,
        isRevision ? "analyser_revision_prompt" : "analyser_prompt"
      );

      const payload = isRevision
        ? {
            content,
            ...(revision_prompt ? { revision_prompt } : {}),
            previous_analyser,
          }
        : {
            content,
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

      completion = await generateGeminiCompletion(
        modelName?.keyname,
        content, // Text content
        systemPrompt(),
        processedPrompt + analyserTemplate.prompt_text,
        8192,
        modelName.temperature_analyser || 0.1,
        false // isDocument flag = false for text
      );
    }

    const resultText =
      completion?.content
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ?.map((block: any) => ("text" in block ? block.text : ""))
        .join("\n") || "";

    console.log("Gemini completion result:", completion);
    console.log("Result text:", resultText, "Type:", typeof resultText);

    if (!resultText || typeof resultText !== "string") {
      console.error("Invalid result text from Gemini:", resultText);
      return NextResponse.json(
        { error: "Failed to get valid response from AI" },
        { status: 500 }
      );
    }

    const input_tokens = completion?.usage?.input_tokens || 0;
    const output_tokens = completion?.usage?.output_tokens || 0;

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
