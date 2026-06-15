import { NextResponse } from "next/server";
import { streamWithHeartbeat } from "@/lib/streamWithHeartbeat";
import { NextRequest } from "next/server";
import { getActiveModel, MAX_NUMBER_OF_REVISIONS } from "@/utils/constants";
import {
  fetchPromptFromDB,
  processPromptTemplate,
  generateGeminiCompletion, // Import the shared function
} from "@/lib/sharedBackendFunctions";
import { systemPrompt } from "@/utils/prompts/glossary.prompt";
import { getDocDescriptionByValue } from "@/lib/actions/doctype-actions";
import { createClient } from "@/utils/supabase/server";
import { encryptGlossaryOrStyleguide } from "@/utils/encryption";
import { createAdminClient } from "@/utils/supabase/admin";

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
    let modelName = await getActiveModel();
    console.log("modelName", modelName);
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
      MODEL,
      glossary_id = "",
      previous_glossary,
      totalFileSize,
    } = await request.json();

    let input_tokens;
    let output_tokens;
    if (MODEL) {
      modelName = {
        keyname: MODEL,
        provider_id: 3,
        temperature: 0.4,
        temperature_glossary: modelName.temperature_glossary,
        temperature_analyser: 0.1,
      }; // Default temperature for Gemini
    }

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
            ai_provider: modelName?.keyname || "",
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

    // Handle PDF files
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
            // DO NOT include content for PDFs - it's passed separately via File API/inline data
            // The PDF is already being sent to generateGeminiCompletion as the second parameter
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

      console.log("processed prompt", processedPrompt);
      console.log("content", content);

      completion = await generateGeminiCompletion(
        modelName.keyname,
        content, // PDF URL - now properly handled by the shared function
        systemPrompt(),
        processedPrompt,
        32768, // Increased for large PDFs - Gemini 2.5 supports up to 65536 tokens
        modelName.temperature_glossary,
        true, // isDocument flag = true for PDF
      );

      input_tokens = completion?.usage?.input_tokens;
      output_tokens = completion?.usage?.output_tokens;
    } else {
      // Handle other file types (text-based)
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
            content: content ? String(content) : "",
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

      completion = await generateGeminiCompletion(
        modelName.keyname,
        content, // Text content
        systemPrompt(),
        processedPrompt,
        16384, // Increased for Gemini 2.5 which supports up to 65536 tokens
        modelName.temperature_glossary,
        false, // isDocument flag = false for text
      );

      input_tokens = completion?.usage?.input_tokens;
      output_tokens = completion?.usage?.output_tokens;
    }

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
