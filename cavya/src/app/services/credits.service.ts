import { apiRequest } from "@/lib/api";

export interface CreditsResponse {
  credits: number;
  error?: string;
}
export interface CreditsResponse {
  credits: number;
  error?: string;
}

export interface UsageDetail {
  id: string;
  name: string;
  credits: number;
  used_at: string;
  user_id: string;
  user_email: string;
  user_name?: string;
  type: "glossary" | "style_guide";
}
export interface AdminCreditsUsageResponse {
  data: UsageDetail[];
  pagination: {
    page: number;
    pageSize: number;
    totalPages: number;
    totalCount: number;
  };
  summary: {
    totalCreditsUsed: number;
    glossaryCreditsUsed: number;
    styleGuideCreditsUsed: number;
    totalUsers: number;
    dateRange: {
      from: string;
      to: string;
    };
  };
  filters: {
    searchUserId?: string;
    fromDate?: string;
    toDate?: string;
    usageType?: string;
  };
}

export interface AdminCreditsUsageParams {
  page?: number;
  pageSize?: number;
}

export const creditsService = {
  async getUserCredits(): Promise<CreditsResponse> {
    try {
      const response = await apiRequest<CreditsResponse>({
        method: "GET",
        url: "/api/credits",
      });
      return response;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      return {
        credits: 0,
        error: error?.message || "Failed to connect to the server",
      };
    }
  },

  async getUsageData(): Promise<{
    glossaryUsage: {
      id: string;
      name: string;
      credits: number;
      created_at: string;
    }[];
    styleGuideUsage: {
      id: string;
      name: string;
      credits: number;
      created_at: string;
    }[];
    analyserUsage: {
      id: string;
      name: string;
      credits: number;
      created_at: string;
    }[];
    totalUsedThisMonth: number;
  }> {
    return apiRequest<{
      glossaryUsage: {
        id: string;
        name: string;
        credits: number;
        created_at: string;
      }[];
      styleGuideUsage: {
        id: string;
        name: string;
        credits: number;
        created_at: string;
      }[];
      analyserUsage: {
        id: string;
        name: string;
        credits: number;
        created_at: string;
      }[];
      totalUsedThisMonth: number;
    }>({
      method: "GET",
      url: "/api/credits/usage",
    });
  },

  async getAllUsageData(
    params: AdminCreditsUsageParams = {}
  ): Promise<AdminCreditsUsageResponse> {
    try {
      const queryParams = new URLSearchParams();

      if (params.page) queryParams.append("page", params.page.toString());
      if (params.pageSize)
        queryParams.append("pageSize", params.pageSize.toString());

      const url = `/api/credits/usage/get-all${
        queryParams.toString() ? `?${queryParams.toString()}` : ""
      }`;

      return await apiRequest<AdminCreditsUsageResponse>({
        method: "GET",
        url,
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      throw new Error(
        error?.message || "Failed to fetch admin credits usage data"
      );
    }
  },
};
