// app/api/credits/usage/route.ts
import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";

interface GlossaryUsage {
  glossary_id: string;
  spent_credits: number;
  used_at?: string;
}

interface StyleGuideUsage {
  style_guide_id: string;
  spent_credits: number;
  used_at?: string;
}

interface AnalyserUsage {
  analyser_id: string;
  spent_credits: number;
  used_at?: string;
}

interface Glossary {
  id: string;
  file_name: string;
  created_at?: string;
}

interface StyleGuide {
  style_guide_id: string;
  file_name: string;
  created_at?: string;
}

interface Analyser {
  analyser_id: string;
  file_name: string;
  created_at?: string;
}

interface UsageDetail {
  id: string;
  name: string;
  credits: number;
  created_at?: string;
}

interface UserMeta {
  credits: number;
}

interface TotalUsage {
  spent_credits: number;
}

export async function GET() {
  try {
    // Initialize the Supabase client with cookies
    const supabase = await createClient();

    // Get the user from the session
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    // Handle authentication errors
    if (authError || !user) {
      console.error("Authentication error:", authError);
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    const userId = user.id;

    // Get the current month's start and end dates
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      0,
      23,
      59,
      59,
      999
    );

    // Debug: Fetch all credit usage history for this user to see what's actually there
    const { error: allUsageError } = await supabase
      .from("credit_usage_history")
      .select("*")
      .eq("user_id", userId)
      .order("used_at", { ascending: false });

    if (allUsageError) {
      console.error("Error fetching all usage data:", allUsageError);
    }

    // Query usage for glossaries with debug logging
    const { data: glossaryUsage, error: glossaryError } = await supabase
      .from("credit_usage_history")
      .select("glossary_id, spent_credits, used_at")
      .eq("user_id", userId)
      .not("glossary_id", "is", null)
      .gte("used_at", startOfMonth.toISOString())
      .lte("used_at", endOfMonth.toISOString());

    // Query usage for style guides with debug logging
    const { data: styleGuideUsage, error: styleGuideError } = await supabase
      .from("credit_usage_history")
      .select("style_guide_id, spent_credits, used_at")
      .eq("user_id", userId)
      .not("style_guide_id", "is", null)
      .gte("used_at", startOfMonth.toISOString())
      .lte("used_at", endOfMonth.toISOString());

    // Query usage for analysers
    const { data: analyserUsage, error: analyserError } = await supabase
      .from("credit_usage_history")
      .select("analyser_id, spent_credits, used_at")
      .eq("user_id", userId)
      .not("analyser_id", "is", null)
      .gte("used_at", startOfMonth.toISOString())
      .lte("used_at", endOfMonth.toISOString());

    // Handle database query errors
    if (glossaryError || styleGuideError || analyserError) {
      console.error(
        "Error fetching usage data:",
        glossaryError || styleGuideError || analyserError
      );
      return NextResponse.json(
        { error: "Failed to fetch usage data" },
        { status: 500 }
      );
    }

    // Process the data to get sums by glossary/style guide
    const glossarySums: Record<string, number> = {};
    const glossaryUsageDates: Record<string, string> = {};
    if (glossaryUsage && glossaryUsage.length > 0) {
      (glossaryUsage as GlossaryUsage[]).forEach((item) => {
        if (!glossarySums[item.glossary_id]) {
          glossarySums[item.glossary_id] = 0;
        }
        glossarySums[item.glossary_id] += item.spent_credits;
        if (!glossaryUsageDates[item.glossary_id]) {
          if (item.used_at != null) {
            glossaryUsageDates[item.glossary_id] = item.used_at;
          }
        }
      });
    }

    const styleGuideSums: Record<string, number> = {};
    const styleGuideDates: Record<string, string> = {};

    if (styleGuideUsage && styleGuideUsage.length > 0) {
      (styleGuideUsage as StyleGuideUsage[]).forEach((item) => {
        if (!styleGuideSums[item.style_guide_id]) {
          styleGuideSums[item.style_guide_id] = 0;
        }
        styleGuideSums[item.style_guide_id] += item.spent_credits;

        if (!styleGuideDates[item.style_guide_id]) {
          if (item.used_at != null) {
            styleGuideDates[item.style_guide_id] = item.used_at;
          }
        }
      });
    }

    const analyserSums: Record<string, number> = {};
    const analyserDates: Record<string, string> = {};

    if (analyserUsage && analyserUsage.length > 0) {
      (analyserUsage as AnalyserUsage[]).forEach((item) => {
        if (!analyserSums[item.analyser_id]) {
          analyserSums[item.analyser_id] = 0;
        }
        analyserSums[item.analyser_id] += item.spent_credits;

        if (!analyserDates[item.analyser_id]) {
          if (item.used_at != null) {
            analyserDates[item.analyser_id] = item.used_at;
          }
        }
      });
    }

    // Fetch glossary, style guide, and analyser names
    let glossaryDetails: UsageDetail[] = [];
    let styleGuideDetails: UsageDetail[] = [];
    let analyserDetails: UsageDetail[] = [];

    if (Object.keys(glossarySums).length > 0) {
      const glossaryIds = Object.keys(glossarySums);
      const { data: glossaries } = await supabase
        .from("glossaries")
        .select("id, file_name, created_at")
        .in("id", glossaryIds);

      if (glossaries) {
        glossaryDetails = glossaryIds.map((id) => {
          const glossary = (glossaries as Glossary[]).find((g) => g.id === id);
          return {
            id: id,
            name: glossary ? glossary.file_name : "Unknown glossary",
            credits: glossarySums[id],
            created_at: glossaryUsageDates[id],
          };
        });
      }
    }

    if (Object.keys(styleGuideSums).length > 0) {
      const styleGuideIds = Object.keys(styleGuideSums);
      const { data: styleGuides } = await supabase
        .from("style_guides")
        .select("style_guide_id, file_name, created_at")
        .in("style_guide_id", styleGuideIds);

      if (styleGuides) {
        styleGuideDetails = styleGuideIds.map((id) => {
          const styleGuide = (styleGuides as StyleGuide[]).find(
            (sg) => sg.style_guide_id === id
          );
          return {
            id: id,
            name: styleGuide ? styleGuide.file_name : "Unknown style guide",
            credits: styleGuideSums[id],
            created_at: styleGuideDates[id],
          };
        });
      }
    }

    if (Object.keys(analyserSums).length > 0) {
      const analyserIds = Object.keys(analyserSums);
      const { data: analysers } = await supabase
        .from("analysers")
        .select("analyser_id, file_name, created_at")
        .in("analyser_id", analyserIds);

      if (analysers) {
        analyserDetails = analyserIds.map((id) => {
          const analyser = (analysers as Analyser[]).find(
            (a) => a.analyser_id === id
          );
          return {
            id: id,
            name: analyser ? analyser.file_name : "Unknown analyser",
            credits: analyserSums[id],
            created_at: analyserDates[id],
          };
        });
      }
    }

    // Get total credits used this month
    const { data: totalUsageData, error: totalError } = await supabase
      .from("credit_usage_history")
      .select("spent_credits")
      .eq("user_id", userId)
      .gte("used_at", startOfMonth.toISOString())
      .lte("used_at", endOfMonth.toISOString());

    // Calculate total credits used this month manually
    const totalUsedThisMonth = totalUsageData
      ? (totalUsageData as TotalUsage[]).reduce(
          (sum, item) => sum + item.spent_credits,
          0
        )
      : 0;

    // Query the user_meta table to get the user's current credits
    const { data: userData, error: userError } = await supabase
      .from("user_meta")
      .select("credits")
      .eq("id", userId)
      .maybeSingle();

    // Handle database query errors
    if (totalError || userError) {
      console.error(
        "Error fetching total usage or user credits:",
        totalError || userError
      );
      return NextResponse.json(
        { error: "Failed to fetch complete data" },
        { status: 500 }
      );
    }

    // Return the usage data
    return NextResponse.json({
      currentCredits: (userData as UserMeta)?.credits || 0,
      totalUsedThisMonth: totalUsedThisMonth,
      glossaryUsage: glossaryDetails,
      styleGuideUsage: styleGuideDetails,
      analyserUsage: analyserDetails,
    });
  } catch (error) {
    console.error("Unexpected error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}
