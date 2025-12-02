import { apiRequest } from "@/lib/api";

export const profileManagementService = {
  /**
   * Update user details
   * @param userId ID of the user to update
   * @param userData User data to update
   * @returns Update result
   */
  updateUsername: async (
    userId: string,
    userData: {
      first_name?: string;
      last_name?: string;
    }
  ) => {
    return apiRequest<{ success: boolean }>({
      method: "PATCH",
      url: "/api/profile-settings",
      body: {
        id: userId,
        ...userData,
      },
    });
  },
};
