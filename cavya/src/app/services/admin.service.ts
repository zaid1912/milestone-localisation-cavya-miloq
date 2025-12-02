import { apiRequest } from "@/lib/api";

export const adminService = {
  /**
   * @param userId ID of the user to delete
   * @returns Success message or error
   */
  deleteUser: async (userId: string) => {
    return apiRequest<{
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      error: any;
      message: string;
      deletedUserId: string;
    }>({
      method: "DELETE",
      url: "/api/admin/delete-user",
      body: { userId },
    });
  },
};
