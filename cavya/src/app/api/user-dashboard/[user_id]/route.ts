import { NextRequest, NextResponse } from "next/server";
import { User } from "@/types/user-dashboard.types";
import { createAdminClient } from "@/utils/supabase/admin";
import {generateInvoiceNumber} from "@/utils/constants";

/**
 * GET handler for fetching a specific user's data with style guides and glossaries
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ user_id: string }> }
) {
  try {
    const { user_id } = await context.params;

    if (!user_id) {
      return NextResponse.json(
        { error: "User ID is required" },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    // Fetch user from auth
    const { data: authUser, error: authError } =
      await supabase.auth.admin.getUserById(user_id);

    if (authError || !authUser.user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const user = authUser.user;

    // Fetch user metadata
    const { data: userMeta } = await supabase
      .from("user_meta")
      .select("*")
      .eq("id", user_id)
      .single();

    // Fetch user roles
    type RoleResponse = { roles: { role_type: "superadmin" | "user" } };
    const { data: rolesData, error: rolesError } = (await supabase
      .from("user_roles")
      .select("roles(role_type)")
      .eq("user_id", user_id)) as {
      data: RoleResponse[] | null;
      error: Error | null;
    };

    if (rolesError) {
      console.error("Error fetching user roles:", rolesError);
    }

    const roles = rolesData?.map((r) => r.roles.role_type) || [];
    const role = roles.includes("superadmin") ? "superadmin" : "user";
    const isAdmin = role.includes("superadmin");

    // Fetch transactions
    const { data: transactions } = await supabase
      .from("transactions")
      .select("*")
      .eq("user_id", user_id)
      .order("created_at", { ascending: false });

    const amountSpent =
      transactions?.reduce((sum, tx) => sum + tx.amount, 0) || 0;

    // Fetch style guides
    const { data: styleGuides, error: styleGuidesError } = await supabase
      .from("style_guides")
      .select("*")
      .eq("user_id", user_id)
      .order("created_at", { ascending: false });

    if (styleGuidesError) {
      console.error("Error fetching style guides:", styleGuidesError);
    }

    // Fetch glossaries
    const { data: glossaries, error: glossariesError } = await supabase
      .from("glossaries")
      .select("*")
      .eq("user_id", user_id)
      .order("created_at", { ascending: false });

    if (glossariesError) {
      console.error("Error fetching glossaries:", glossariesError);
    }

    // Fetch analysers
    const { data: analysers, error: analysersError } = await supabase
      .from("analysers")
      .select("*")
      .eq("user_id", user_id)
      .order("created_at", { ascending: false });

    if (analysersError) {
      console.error("Error fetching analysers:", analysersError);
    }

    // Format the user data
    const formattedUser: User & {
      styleGuides: Array<{
        id: string;
        targetLanguage: string | null;
        targetLanguages: string[] | null;
        sourceLanguage: string | null;
        documentType: string;
        client: string;
        targetAudience: string;
        generatedText: string;
        createdAt: string;
        revisionCount: number | null;
        inputTokens: number | null;
        outputTokens: number | null;
        isLargeDocument: boolean | null;
        totalChunks: number | null;
        currentProcessedChunks: number | null;
        fileUrl: string | null;
        isMultipleFiles: boolean | null;
        fileCount: number | null;
        aiProvider: string;
      }>;
      glossaries: Array<{
        id: string;
        targetLanguage: string | null;
        targetLanguages: string[] | null;
        sourceLanguage: string | null;
        documentType: string;
        generatedGlossary: string;
        createdAt: string;
        revisionCount: number | null;
        inputTokens: number | null;
        outputTokens: number | null;
        fileUrl: string | null;
        isMultipleFiles: boolean | null;
        fileCount: number | null;

        aiProvider: string;
      }>;
      analysers: Array<{
        id: string;
        fileName: string;
        generatedText: string;
        createdAt: string;
        revisionCount: number | null;
        inputTokens: number | null;
        outputTokens: number | null;
        fileUrl: string | null;
        isMultipleFiles: boolean | null;
        fileCount: number | null;
        aiProvider: string;
      }>;
      totalStyleGuides: number;
      totalGlossaries: number;
      totalAnalysers: number;
      totalInputTokens: number;
      totalOutputTokens: number;
    } = {
      id: user_id,
      first_name:
        user.user_metadata?.first_name ||
        user.user_metadata?.name ||
        `User ${user_id.substring(0, 6)}`,
      last_name: user.user_metadata?.last_name || "",
      email: user.email || "",
      credits: userMeta?.credits || 0,
      ip: userMeta?.last_login_ip,
      status: amountSpent > 0 ? "paid" : "free",
      signUpDate: new Date(user.created_at).toISOString().split("T")[0],
      emailVerified: user.email_confirmed_at !== null,
      authProvider: user.app_metadata?.provider || "email",
      amountSpent,
      isAdmin,
      marketingEnabled: userMeta?.email_opt_in || false,
      paymentHistory:
        transactions?.map((tx) => {
          const date = new Date(tx.created_at);
          const formattedDate = date.toISOString().split("T")[0];

          // Construct invoice number
          const invoiceNumber = generateInvoiceNumber(date, tx.id);

          // Determine status
          let status: "completed" | "pending" = "completed";
          if (tx.stripe_session_id && !tx.stripe_customer_id) {
            status = "pending";
          }

          return {
            date: formattedDate,
            amount: tx.amount,
            description: tx.package_name || "Payment",
            credits: tx.credits,
            stripeCustomerId: tx.stripe_customer_id,
            stripeSessionId: tx.stripe_session_id,
            invoiceNumber,
            status,
          };
        }) || [],

      // Additional data
      styleGuides:
        styleGuides?.map(
          (sg: {
            style_guide_id: string;
            target_language: string | null;
            target_languages: string[] | null;
            source_language: string | null;
            document_type: string;
            client: string;
            target_audience: string;
            generated_text: string;
            created_at: string;
            revision_count: number;
            input_tokens: number;
            output_tokens: number;
            is_large_document: boolean | null;
            total_chunks: number | null;
            current_processed_chunks: number | null;
            fileUrl: string | null;
            is_multiple_files: boolean | null;
            file_count: number | null;
            ai_provider: string;
          }) => ({
            id: sg.style_guide_id,
            targetLanguage: sg.target_language,
            targetLanguages: sg.target_languages,
            sourceLanguage: sg.source_language,
            documentType: sg.document_type,
            client: sg.client,
            targetAudience: sg.target_audience,
            generatedText: sg.generated_text,
            createdAt: sg.created_at,
            revisionCount: sg.revision_count,
            inputTokens: sg.input_tokens,
            outputTokens: sg.output_tokens,
            isLargeDocument: sg.is_large_document,
            totalChunks: sg.total_chunks,
            currentProcessedChunks: sg.current_processed_chunks,
            fileUrl: sg.fileUrl,
            isMultipleFiles: sg.is_multiple_files,
            fileCount: sg.file_count,
            aiProvider: sg.ai_provider,
          })
        ) || [],

      glossaries:
        glossaries?.map(
          (g: {
            id: string;
            target_language: string | null;
            target_languages: string[] | null;
            source_language: string | null;
            document_type: string;
            generated_glossary: string;
            created_at: string;
            revision_count: number | null;
            input_tokens: number | null;
            output_tokens: number | null;
            fileUrl: string | null;
            is_multiple_files: boolean | null;
            file_count: number | null;
            ai_provider: string;
          }) => ({
            id: g.id,
            targetLanguage: g.target_language,
            targetLanguages: g.target_languages,
            sourceLanguage: g.source_language,
            documentType: g.document_type,
            generatedGlossary: g.generated_glossary,
            createdAt: g.created_at,
            revisionCount: g.revision_count,
            inputTokens: g.input_tokens,
            outputTokens: g.output_tokens,
            fileUrl: g.fileUrl,
            isMultipleFiles: g.is_multiple_files,
            fileCount: g.file_count,
            aiProvider: g.ai_provider,
          })
        ) || [],

      analysers:
        analysers?.map(
          (a: {
            analyser_id: string;
            file_name: string;
            generated_text: string;
            created_at: string;
            revision_count: number | null;
            input_tokens: number | null;
            output_tokens: number | null;
            fileUrl: string | null;
            is_multiple_files: boolean | null;
            file_count: number | null;
            ai_provider: string;
          }) => ({
            id: a.analyser_id,
            fileName: a.file_name,
            generatedText: a.generated_text,
            createdAt: a.created_at,
            revisionCount: a.revision_count,
            inputTokens: a.input_tokens,
            outputTokens: a.output_tokens,
            fileUrl: a.fileUrl,
            isMultipleFiles: a.is_multiple_files,
            fileCount: a.file_count,
            aiProvider: a.ai_provider,
          })
        ) || [],

      // Summary statistics
      totalStyleGuides: styleGuides?.length || 0,
      totalGlossaries: glossaries?.length || 0,
      totalAnalysers: analysers?.length || 0,
      totalInputTokens:
        (styleGuides?.reduce((sum, sg) => sum + (sg.input_tokens || 0), 0) ||
          0) +
        (glossaries?.reduce((sum, g) => sum + (g.input_tokens || 0), 0) || 0) +
        (analysers?.reduce((sum, a) => sum + (a.input_tokens || 0), 0) || 0),
      totalOutputTokens:
        (styleGuides?.reduce((sum, sg) => sum + (sg.output_tokens || 0), 0) ||
          0) +
        (glossaries?.reduce((sum, g) => sum + (g.output_tokens || 0), 0) || 0) +
        (analysers?.reduce((sum, a) => sum + (a.output_tokens || 0), 0) || 0),
    };

    return NextResponse.json({
      user: formattedUser,
      success: true,
    });
  } catch (error) {
    console.error("Error fetching user:", error);
    return NextResponse.json(
      { error: "Failed to fetch user data" },
      { status: 500 }
    );
  }
}
