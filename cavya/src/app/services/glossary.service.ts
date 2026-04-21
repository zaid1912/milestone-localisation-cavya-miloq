/* eslint-disable @typescript-eslint/no-explicit-any */
import { apiRequest } from "@/lib/api";

type GlossaryPayload = {
  content: string;
  fileUrl: string;
  documentType: string;
  source_language: string;
  target_languages: string[];
  user_id: string;
  file_type: string;
  file_name?: string;
  glossary_id?: string;
  revision_prompt?: string;
  thread_id?: string;
  previous_glossary?: string;
  MODEL: string;
  provider_id: number;
  totalFileSize: number;
};

type GlossaryMultipleFilesPayload = {
  file_content: string[];
  file_urls: string[];
  documentType: string;
  target_languages: string[];
  source_language: string;
  user_id: string;
  file_types: string[];
  file_names?: string[];
  glossary_id?: string;
  revision_prompt?: string;
  previous_glossary?: string;
  thread_id?: string;
  MODEL: string;
  provider_id: number;
  totalFileSize: number;
};

type DocumentOption = {
  display_label: string;
  value: string;
  description: string;
};

type UpdateDocumentOption = DocumentOption & {
  glossary_document_id: string;
};

export const glossaryService = {
  generateOrRevise: async (
    payload: GlossaryPayload,
    options?: { signal?: AbortSignal },
  ) => {
    console.log("payload", payload);
    // Determine the endpoint based on provider_id
    const endpoint =
      // payload.provider_id === 1
      //   ? "/api/glossary/openai":
      payload.provider_id === 3 ? "/api/glossary/gemini" : "/api/glossary";

    return apiRequest<any>({
      method: "POST",
      url: endpoint,
      body: payload,
      signal: options?.signal,
    });
  },

  generateOrReviseMultipleFiles: async (
    payload: GlossaryMultipleFilesPayload,
    options?: { signal?: AbortSignal },
  ) => {
    // Determine the endpoint based on provider_id
    const endpoint =
      // payload.provider_id === 1
      //   ? "/api/glossary/multiple-files-openai":
      payload.provider_id === 3
        ? "/api/glossary/multiple-files-gemini"
        : "/api/glossary/multiple-files";

    return apiRequest<any>({
      method: "POST",
      url: endpoint,
      body: payload,
      signal: options?.signal,
    });
  },
};

export const glossaryDocumentOptionsService = {
  getDocumentOptions: async () => {
    return apiRequest<any>({
      method: "GET",
      url: "/api/glossary/document-options",
    });
  },

  postDocumentOptions: async (payload: DocumentOption) => {
    return apiRequest<any>({
      method: "POST",
      url: "/api/glossary/document-options",
      body: payload,
    });
  },

  updateDocumentOptions: async (payload: UpdateDocumentOption) => {
    return apiRequest<any>({
      method: "PUT",
      url: "/api/glossary/document-options",
      body: payload,
    });
  },

  deleteDocumentOptions: async (glossary_document_id: string) =>
    apiRequest<any>({
      method: "DELETE",
      url: "/api/glossary/document-options",
      body: { glossary_document_id },
    }),
};

export const saveGlossaryFeedback = async (payload: {
  user_id: string;
  glossary_id: string;
  rating: number;
  feedback: string;
}) =>
  apiRequest<any>({
    method: "POST",
    url: "/api/glossary/feedback",
    body: payload,
  });
