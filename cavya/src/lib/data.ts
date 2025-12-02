// Static dummy data for prompts
export interface Prompt {
  id: string;
  prompt_text: string;
  description: string;
  type: "style-guide" | "glossary";
  required_variables: string[];
  created_at: string;
  ai_summary?: string; // Added summary field
  summarizable?: boolean;
  required_tags?: string[]; // Added required_tags field
}

export const dummyPrompts: Prompt[] = [
  {
    id: "1",
    prompt_text:
      "1. The target language is ${language}\n2. The attached file is ${documentType} and will be used by ${client}\n3. This is for a product made by ${audience}\n\nThe user has requested the following changes to the style guide:\n${revision_prompt}",
    description: "Style Guide Template",
    type: "style-guide",
    required_variables: [
      "language",
      "documentType",
      "client",
      "audience",
      "revision_prompt",
    ],
    created_at: "2023-10-15T10:30:00Z",
  },
  {
    id: "2",
    prompt_text:
      "${API}: Application Programming Interface, a set of rules that allows one software application to interact with another.\n${UI}: User Interface, the ${visual elements} through which a user interacts with software.\n${UX}: User Experience, the ${overall experience} a user has when interacting with a product.",
    description: "Development Terms",
    type: "glossary",
    required_variables: [
      "API",
      "UI",
      "visual elements",
      "UX",
      "overall experience",
    ],
    created_at: "2023-11-20T14:45:00Z",
  },
  {
    id: "3",
    prompt_text:
      "When writing ${codebase} code, follow these principles: 1) ${DRY} (Don't Repeat Yourself), 2) ${KISS} (Keep It Simple, Stupid), 3) ${YAGNI} (You Aren't Gonna Need It), 4) ${principles}.",
    description: "Coding Principles",
    type: "style-guide",
    required_variables: ["codebase", "DRY", "KISS", "YAGNI", "principles"],
    created_at: "2024-01-05T09:15:00Z",
  },
  {
    id: "4",
    prompt_text:
      "${SPA}: ${Single Page Application}, a web application that loads a single HTML page.\n${SSR}: ${Server-Side Rendering}, generating HTML on the ${server}.\n${CSR}: ${Client-Side Rendering}, generating HTML in the ${browser}.",
    description: "Web Development Concepts",
    type: "glossary",
    required_variables: [
      "SPA",
      "Single Page Application",
      "SSR",
      "server",
      "CSR",
      "browser",
    ],
    created_at: "2024-02-18T16:20:00Z",
  },
];

// Function to get all prompts
export function getPrompts(): Promise<Prompt[]> {
  return Promise.resolve(dummyPrompts);
}

// Function to update a prompt
export function updatePrompt(
  id: string,
  updates: { prompt_text?: string; description?: string }
): Promise<boolean> {
  // Validate prompt_text is not empty or null
  if (updates.prompt_text !== undefined && !updates.prompt_text.trim()) {
    return Promise.reject(new Error("Prompt text cannot be empty"));
  }

  // In a real app, this would update the database
  // For this demo, we'll just return success
  return Promise.resolve(true);
}

// Helper function to extract variables from prompt text
export function extractVariables(text: string): string[] {
  return text.match(/\$\{([^}]+)\}/g)?.map((v) => v.slice(2, -1)) || [];
}

export function extractTags(text: string): string[] {
  const tagMatches = text.match(/<([A-Z0-9_]+)>.*?<\/\1>/gs);
  if (!tagMatches) return [];

  return tagMatches.map((match) => {
    const tagName = match.match(/<([A-Z0-9_]+)>/)?.[1];
    return tagName || "";
  });
}
