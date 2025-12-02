import { Prompt } from "@/lib/data";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

export interface UpdatePromptDto {
  prompt_text: string;
  description: string;
  ai_summary?: string;
}

export async function fetchPrompts(): Promise<Prompt[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/prompts`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch prompts: ${response.statusText}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error("Error fetching prompts:", error);
    throw error;
  }
}

export async function fetchPromptById(id: string): Promise<Prompt> {
  try {
    const response = await fetch(`${API_BASE_URL}/prompts/${id}`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch prompt: ${response.statusText}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error(`Error fetching prompt ${id}:`, error);
    throw error;
  }
}

export async function fetchPromptsByType(type: string): Promise<Prompt[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/prompts/type/${type}`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(
        `Failed to fetch prompts by type: ${response.statusText}`
      );
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error(`Error fetching prompts for type ${type}:`, error);
    throw error;
  }
}

export async function fetchDefaultPrompt(type: string): Promise<Prompt> {
  try {
    const response = await fetch(`${API_BASE_URL}/prompts/default/${type}`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch default prompt: ${response.statusText}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error(`Error fetching default prompt for type ${type}:`, error);
    throw error;
  }
}

export async function updatePrompt(
  id: string,
  updates: UpdatePromptDto
): Promise<Prompt> {
  try {
    const response = await fetch(`${API_BASE_URL}/prompts/${id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(updates),
    });

    if (!response.ok) {
      throw new Error(`Failed to update prompt: ${response.statusText}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error(`Error updating prompt ${id}:`, error);
    throw error;
  }
}

export async function generateAISummary(promptText: string): Promise<string> {
  try {
    const response = await fetch(`${API_BASE_URL}/prompts/generate-summary`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt_text: promptText }),
    });

    if (!response.ok) {
      throw new Error(`Failed to generate summary: ${response.statusText}`);
    }

    const data = await response.json();
    return data.summary;
  } catch (error) {
    console.error("Error generating AI summary:", error);
    throw error;
  }
}
