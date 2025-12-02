import { Prompt } from "@/lib/data";
import { apiRequest } from "@/lib/api";

export const fetchPrompts = async (): Promise<Prompt[]> =>
  apiRequest({
    method: "GET",
    url: "/api/prompts",
  });

export const updatePrompt = async (
  id: string,
  updates: { prompt_text?: string; description?: string; ai_summary?: string }
): Promise<boolean> => {
  await apiRequest({
    method: "PATCH",
    url: "/api/prompts",
    body: {
      promptID: id,
      ...updates,
    },
  });

  return true;
};

export const generateAISummary = async (
  long_description: string
): Promise<string> => {
  const response = await apiRequest<{
    summarizedPrompt: string;
  }>({
    method: "POST",
    url: "/api/prompts/summarize",
    body: { long_description },
  });

  return response.summarizedPrompt;
};
