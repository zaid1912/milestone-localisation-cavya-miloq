import { apiRequest } from "@/lib/api";

export const transactionService = {
  /**
   * Fetch transactions with pagination
   * @param page Current page number
   * @param pageSize Number of items per page
   * @param userId ID of the user
   * @returns Paginated list of transactions
   */
  getTransactions: async (
    page: number = 1,
    pageSize: number = 15,
    userId: string
  ) => {
    return apiRequest<{
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      data: any[];
      count: number;
      page: number;
      pageSize: number;
      totalPages: number;
    }>({
      method: "GET",
      url: `/api/activity/transactions?page=${page}&pageSize=${pageSize}&user_id=${userId}`,
    });
  },
  /**
   * Fetch all transactions for all users (admin only)
   * @param page Current page number
   * @param pageSize Number of items per page
   * @param filters Optional filters for transactions
   * @returns Paginated list of all transactions with user data
   */
  getTransactionsForAll: async (
    page: number = 1,
    pageSize: number = 15,
    filters?: {
      status?: "pending" | "completed" | "failed" | "refunded";
      search_user_id?: string;
      from_date?: string;
      to_date?: string;
    }
  ) => {
    const params = new URLSearchParams({
      page: page.toString(),
      pageSize: pageSize.toString(),
    });

    // Add filters to query params if provided
    if (filters?.status) {
      params.append("status", filters.status);
    }
    if (filters?.search_user_id) {
      params.append("search_user_id", filters.search_user_id);
    }
    if (filters?.from_date) {
      params.append("from_date", filters.from_date);
    }
    if (filters?.to_date) {
      params.append("to_date", filters.to_date);
    }

    return apiRequest<{
      data: {
        id: number;
        user_id: string;
        user_email: string | null;
        user_name: string | null;
        amount: number;
        credits: number;
        package_name: string | null;
        stripe_session_id: string | null;
        stripe_customer_id: string | null;
        created_at: string;
        status: "pending" | "completed" | "failed" | "refunded";
        payment_method: string;
        invoice_number: string;
      }[];
      count: number;
      page: number;
      pageSize: number;
      totalPages: number;
      filters: {
        status?: string;
        searchUserId?: string;
        fromDate?: string;
        toDate?: string;
      };
    }>({
      method: "GET",
      url: `/api/activity/transactions/get-all?${params.toString()}`,
    });
  },

  /**
   * Create a new transaction
   * @param payload Transaction data
   * @returns Created transaction details
   */
  createTransaction: async (payload: {
    user_id: string;
    amount: number;
    package_name?: string;
    stripe_session_id?: string;
    stripe_customer_id?: string;
  }) => {
    return apiRequest<{
      success: boolean;
      transaction_id: number;
      message: string;
    }>({
      method: "POST",
      url: "/api/activity/transactions",
      body: payload,
    });
  },
};

export const fileService = {
  /**
   * Fetch all files for a specific user
   * @returns List of files sorted by upload date
   */
  getUserFiles: async () => {
    return apiRequest<
      {
        file_name: string;
        file_url: string;
        created_at: string;
      }[]
    >({
      method: "GET",
      url: `/api/activity/files`,
    });
  },
};
