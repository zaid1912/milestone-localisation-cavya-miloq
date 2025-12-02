// app/api/admin/credits/usage/route.ts
import { createAdminClient } from "@/utils/supabase/admin";
import { NextRequest, NextResponse } from "next/server";

interface GlossaryUsage {
  glossary_id: string;
  user_id: string;
  spent_credits: number;
  used_at: string;
}

interface StyleGuideUsage {
  style_guide_id: string;
  user_id: string;
  spent_credits: number;
  used_at: string;
}

interface AnalyserUsage {
  analyser_id: string;
  user_id: string;
  spent_credits: number;
  used_at: string;
}

interface Glossary {
  id: string;
  file_name: string;
  created_at: string;
  user_id: string;
}

interface StyleGuide {
  style_guide_id: string;
  file_name: string;
  created_at: string;
  user_id: string;
}

interface Analyser {
  analyser_id: string;
  file_name: string;
  created_at: string;
  user_id: string;
}

interface AuthUser {
  id: string;
  email: string;
  raw_user_meta_data?: {
    name?: string;
    full_name?: string;
    user_name?: string;
  };
}

interface UsageDetail {
  id: string;
  name: string;
  credits: number;
  used_at: string;
  user_id: string;
  user_email: string;
  user_name?: string;
  type: "glossary" | "style_guide" | "analyser";
}

export async function GET(req: NextRequest) {
  try {
    // Initialize the admin Supabase client
    const supabase = createAdminClient();

    // Get query parameters for pagination and filtering
    const url = new URL(req.url);
    const page = parseInt(url.searchParams.get("page") || "1");
    const pageSize = parseInt(url.searchParams.get("pageSize") || "15");
    const searchUserId = url.searchParams.get("search_user_id");
    const usageType = url.searchParams.get("type"); // 'glossary', 'style_guide', 'analyser', or 'all'

    // Calculate pagination
    const startRow = (page - 1) * pageSize;


    // Build base query for credit usage history
    let baseQuery = supabase
      .from("credit_usage_history")
      .select("*");

    // Apply user filter if specified
    if (searchUserId) {
      baseQuery = baseQuery.eq("user_id", searchUserId);
    }

    // Query usage for glossaries
    let glossaryUsage: GlossaryUsage[] = [];
    if (usageType === "glossary" || usageType === "all" || !usageType) {
      const { data: glossaryData, error: glossaryError } = await supabase
        .from("credit_usage_history")
        .select("*")
        .not("glossary_id", "is", null)
        .order("used_at", { ascending: false });

      if (glossaryError) {
        console.error("Error fetching glossary usage:", glossaryError);
        return NextResponse.json(
          { error: "Failed to fetch glossary usage data" },
          { status: 500 }
        );
      }

      glossaryUsage = (glossaryData as GlossaryUsage[]) || [];
    }

    // Query usage for style guides
    let styleGuideUsage: StyleGuideUsage[] = [];
    if (usageType === "style_guide" || usageType === "all" || !usageType) {
      const { data: styleGuideData, error: styleGuideError } = await baseQuery
        .not("style_guide_id", "is", null)
        .order("used_at", { ascending: false });

      if (styleGuideError) {
        console.error("Error fetching style guide usage:", styleGuideError);
        return NextResponse.json(
          { error: "Failed to fetch style guide usage data" },
          { status: 500 }
        );
      }
      styleGuideUsage = (styleGuideData as StyleGuideUsage[]) || [];
    }

    // Query usage for analysers
    let analyserUsage: AnalyserUsage[] = [];
    if (usageType === "analyser" || usageType === "all" || !usageType) {
      const { data: analyserData, error: analyserError } = await supabase
        .from("credit_usage_history")
        .select("*")
        .not("analyser_id", "is", null)
        .order("used_at", { ascending: false });

      if (analyserError) {
        console.error("Error fetching analyser usage:", analyserError);
        return NextResponse.json(
          { error: "Failed to fetch analyser usage data" },
          { status: 500 }
        );
      }

      analyserUsage = (analyserData as AnalyserUsage[]) || [];
    }

    // Get all unique user IDs
    const allUserIds = [
      ...new Set([
        ...glossaryUsage.map((item) => item.user_id),
        ...styleGuideUsage.map((item) => item.user_id),
        ...analyserUsage.map((item) => item.user_id),
      ]),
    ];

    // Fetch user data from auth.users
    const { data: authUsers, error: userError } =
      await supabase.auth.admin.listUsers({
        perPage: 1000, // Adjust based on your needs
      });

    if (userError) {
      console.error("Error fetching auth users:", userError);
    }

    // Filter users to only include those in our usage data and create a map
    const userMap = new Map<string, AuthUser>();
    if (authUsers?.users) {
      authUsers.users
        .filter((user) => allUserIds.includes(user.id))
        .forEach((user) => {
          userMap.set(user.id, {
            id: user.id,
            email: user.email || "",
            raw_user_meta_data: user.user_metadata,
          });
        });
    }

    // Get unique glossary, style guide, and analyser IDs
    const glossaryIds = [
      ...new Set(glossaryUsage.map((item) => item.glossary_id)),
    ];
    const styleGuideIds = [
      ...new Set(styleGuideUsage.map((item) => item.style_guide_id)),
    ];
    const analyserIds = [
      ...new Set(analyserUsage.map((item) => item.analyser_id)),
    ];

    // Fetch glossary details
    let glossaries: Glossary[] = [];
    if (glossaryIds.length > 0) {
      const { data: glossaryData, error: glossaryError } = await supabase
        .from("glossaries")
        .select("id, file_name, created_at, user_id")
        .in("id", glossaryIds);

      if (glossaryError) {
        console.error("Error fetching glossaries:", glossaryError);
      } else {
        glossaries = (glossaryData as Glossary[]) || [];
      }
    }

    // Fetch style guide details
    let styleGuides: StyleGuide[] = [];
    if (styleGuideIds.length > 0) {
      const { data: styleGuideData, error: styleGuideError } = await supabase
        .from("style_guides")
        .select("style_guide_id, file_name, created_at, user_id")
        .in("style_guide_id", styleGuideIds);

      if (styleGuideError) {
        console.error("Error fetching style guides:", styleGuideError);
      } else {
        styleGuides = (styleGuideData as StyleGuide[]) || [];
      }
    }

    // Fetch analyser details
    let analysers: Analyser[] = [];
    if (analyserIds.length > 0) {
      const { data: analyserData, error: analyserError } = await supabase
        .from("analysers")
        .select("analyser_id, file_name, created_at, user_id")
        .in("analyser_id", analyserIds);

      if (analyserError) {
        console.error("Error fetching analysers:", analyserError);
      } else {
        analysers = (analyserData as Analyser[]) || [];
      }
    }
    // Create maps for quick lookup
    const glossaryMap = new Map<string, Glossary>();
    glossaries.forEach((g) => glossaryMap.set(g.id, g));

    const styleGuideMap = new Map<string, StyleGuide>();
    styleGuides.forEach((sg) => styleGuideMap.set(sg.style_guide_id, sg));

    const analyserMap = new Map<string, Analyser>();
    analysers.forEach((a) => analyserMap.set(a.analyser_id, a));

    // Helper function to extract user name from metadata
    const getUserName = (user: AuthUser): string | undefined => {
      const meta = user.raw_user_meta_data;
      return meta?.user_name || meta?.name || meta?.full_name;
    };

    // Process glossary usage details
    const glossaryDetails: UsageDetail[] = glossaryUsage.map((item) => {
      const glossary = glossaryMap.get(item.glossary_id);
      const user = userMap.get(item.user_id);

      return {
        id: item.glossary_id,
        name: glossary ? glossary.file_name : "Unknown glossary",
        credits: item.spent_credits,
        used_at: item.used_at,
        user_id: item.user_id,
        user_email: user ? user.email : "Unknown user",
        user_name: user ? getUserName(user) : undefined,
        type: "glossary",
      };
    });

    // Process style guide usage details
    const styleGuideDetails: UsageDetail[] = styleGuideUsage.map((item) => {
      const styleGuide = styleGuideMap.get(item.style_guide_id);
      const user = userMap.get(item.user_id);

      return {
        id: item.style_guide_id,
        name: styleGuide ? styleGuide.file_name : "Unknown style guide",
        credits: item.spent_credits,
        used_at: item.used_at,
        user_id: item.user_id,
        user_email: user ? user.email : "Unknown user",
        user_name: user ? getUserName(user) : undefined,
        type: "style_guide",
      };
    });

    // Process analyser usage details
    const analyserDetails: UsageDetail[] = analyserUsage.map((item) => {
      const analyser = analyserMap.get(item.analyser_id);
      const user = userMap.get(item.user_id);

      return {
        id: item.analyser_id,
        name: analyser ? analyser.file_name : "Unknown analyser",
        credits: item.spent_credits,
        used_at: item.used_at,
        user_id: item.user_id,
        user_email: user ? user.email : "Unknown user",
        user_name: user ? getUserName(user) : undefined,
        type: "analyser",
      };
    });

    // Combine all usage details
    const allUsageDetails = [...glossaryDetails, ...styleGuideDetails, ...analyserDetails];

    // Sort by usage date (most recent first)
    allUsageDetails.sort(
      (a, b) => new Date(b.used_at).getTime() - new Date(a.used_at).getTime()
    );

    // Apply pagination
    const totalCount = allUsageDetails.length;
    const paginatedUsage = allUsageDetails.slice(startRow, startRow + pageSize);

    // Calculate totals
    const totalCreditsUsed = allUsageDetails.reduce(
      (sum, item) => sum + item.credits,
      0
    );
    const glossaryCreditsUsed = glossaryDetails.reduce(
      (sum, item) => sum + item.credits,
      0
    );
    const styleGuideCreditsUsed = styleGuideDetails.reduce(
      (sum, item) => sum + item.credits,
      0
    );
    const analyserCreditsUsed = analyserDetails.reduce(
      (sum, item) => sum + item.credits,
      0
    );

    // Calculate total pages
    const totalPages = Math.ceil(totalCount / pageSize);

    // Return the usage data with metadata
    return NextResponse.json({
      data: paginatedUsage,
      pagination: {
        page,
        pageSize,
        totalPages,
        totalCount,
      },
      summary: {
        totalCreditsUsed,
        glossaryCreditsUsed,
        styleGuideCreditsUsed,
        analyserCreditsUsed,
        totalUsers: allUserIds.length,
      },
      filters: {
        searchUserId,
        usageType,
      },
    });
  } catch (error) {
    console.error("Unexpected error in admin credits usage route:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}
