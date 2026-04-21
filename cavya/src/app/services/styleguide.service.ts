/* eslint-disable @typescript-eslint/no-explicit-any */
// app/services/styleGuide.service.ts

import { apiRequest } from "@/lib/api";

export const styleGuideService = {
  // Generate initial style guide or request a revision
  generateOrRevise: async (
    payload: {
      content: string;
      fileUrl: string;
      target_languages: string[];
      source_language: string;
      user_id: string;
      file_type: string;
      file_name?: string;
      style_guide_id?: string;
      revision_prompt?: string;
      previous_style_guide?: string;
      thread_id?: string;
      MODEL: string;
      provider_id: number;
      totalFileSize: number;
    },
    options?: { signal?: AbortSignal },
  ) => {
    // Determine the endpoint based on provider_id
    const endpoint =
      payload.provider_id === 3
        ? "/api/style-guide/gemini"
        : "/api/style-guide";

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
      target_languages: string[];
      source_language: string;
      user_id: string;
      file_types: string[];
      file_names?: string[];
      style_guide_id?: string;
      revision_prompt?: string;
      previous_style_guide?: string;
      thread_id?: string;
      MODEL: string;
      provider_id: number;
      totalFileSize: number;
    },
    options?: { signal?: AbortSignal },
  ) => {
    // Determine the endpoint based on provider_id
    const endpoint =
      payload.provider_id === 3
        ? "/api/style-guide/multiple-files-gemini"
        : "/api/style-guide/multiple-files";

    return apiRequest<any>({
      method: "POST",
      url: endpoint,
      body: payload,
      signal: options?.signal,
    });
  },
};

export const saveStyleguideFeedback = async (payload: {
  user_id: string;
  style_guide_id: string;
  rating: number;
  feedback: string;
}) => {
  return apiRequest<any>({
    method: "POST",
    url: "/api/style-guide/feedback",
    body: payload,
  });
};
