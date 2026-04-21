/* eslint-disable @typescript-eslint/no-explicit-any */

import { apiRequest } from "@/lib/api";

export const analyserService = {
  // Generate initial analysis or request a revision
  generateOrRevise: async (
    payload: {
      content: string;
      fileUrl: string;
      user_id: string;
      file_type: string;
      file_name?: string;
      analyser_id?: string;
      revision_prompt?: string;
      previous_analyser?: string;
      MODEL: string;
      provider_id: number;
      totalFileSize: number;
    },
    options?: { signal?: AbortSignal },
  ) => {
    // Determine the endpoint based on provider_id
    const endpoint =
      payload.provider_id === 3
        ? "/api/analyser/gemini"
        : "/api/analyser";

    return apiRequest<any>({
      method: "POST",
      url: endpoint,
      body: payload,
      signal: options?.signal,
    });
  },

  generateOrReviseMultipleFiles: async (
    payload: {
      file_content: string[];
      file_urls?: string[];
      user_id: string;
      file_types: string[];
      file_names?: string[];
      analyser_id?: string;
      revision_prompt?: string;
      previous_analyser?: string;
      MODEL: string;
      provider_id: number;
      totalFileSize: number;
    },
    options?: { signal?: AbortSignal },
  ) => {
    // Determine the endpoint based on provider_id
    const endpoint =
      payload.provider_id === 3
        ? "/api/analyser/multiple-files-gemini"
        : "/api/analyser/multiple-files";

    return apiRequest<any>({
      method: "POST",
      url: endpoint,
      body: payload,
      signal: options?.signal,
    });
  },
};

export const saveAnalyserFeedback = async (payload: {
  user_id: string;
  analyser_id: string;
  rating: number;
  feedback: string;
}) => {
  return apiRequest<any>({
    method: "POST",
    url: "/api/analyser/feedback",
    body: payload,
  });
};