/* eslint-disable @typescript-eslint/no-explicit-any */
import { apiRequest } from "@/lib/api";

export const paymentService = {
  createCheckoutSession: async (payload: {
    packageName: string;
    amount: number;
    credits: number;
  }) => {
    return apiRequest<any>({
      method: "POST",
      url: "/api/stripe/create-checkout-session",
      body: payload,
    });
  },

  getSession: async (sessionId: string) => {
    return apiRequest<any>({
      method: "GET",
      url: `/api/stripe/get-session?session_id=${sessionId}`,
    });
  },
};
