import { apiRequest } from "@/lib/api";
import { User } from "@/types/user-dashboard.types";

export const userManagementService = {
  /**
   * Fetch users with optional filtering and pagination
   * @param params Query parameters for filtering and pagination
   * @returns Paginated list of users
   */
  getUsers: async (
    params: {
      limit?: number;
      offset?: number;
      status?: "paid" | "free";
      search?: string;
    } = {}
  ) => {
    const queryParams = new URLSearchParams();

    if (params.limit) queryParams.append("limit", params.limit.toString());
    if (params.offset) queryParams.append("offset", params.offset.toString());
    if (params.status) queryParams.append("status", params.status);
    if (params.search) queryParams.append("search", params.search);

    return apiRequest<{
      users: User[];
      total: number;
      page: number;
      totalPages: number;
    }>({
      method: "GET",
      url: `/api/user-dashboard?${queryParams.toString()}`,
    });
  },

  /**
   * Fetch users with optional filtering and pagination
   * @param params Query parameters for filtering and pagination
   * @returns Paginated list of users
   */
  getUserInfoByUserId: async (user_id: string) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return apiRequest<any>({
      method: "GET",
      url: `/api/user-dashboard/${user_id}`,
    });
  },

  /**
   * Update user details
   * @param userId ID of the user to update
   * @param userData User data to update
   * @returns Update result
   */
  updateUser: async (
    userId: string,
    userData: {
      first_name?: string;
      last_name?: string;
      isAdmin?: boolean;
      marketingEnabled?: boolean;
    }
  ) => {
    return apiRequest<{ success: boolean }>({
      method: "PATCH",
      url: "/api/user-dashboard",
      body: {
        id: userId,
        ...userData,
      },
    });
  },
};
