export type PromptKey =
  | "revised_glossary_prompt"
  | "style_guide_revision_pdf_prompt"
  | "glossary_pdf_prompt"
  | "revised_glossary_pdf_prompt"
  | "glossary_prompt"
  | "style_guide_prompt"
  | "style_guide_pdf_prompt"
  | "style_guide_revision_prompt";

export const PROMPT_IDS: { id: string; key: PromptKey; description: string }[] =
  [
    {
      id: "96497b67-0eea-42d4-830b-1e852b159bdb",
      key: "revised_glossary_prompt",
      description: "Revised Glossary Prompt",
    },
    {
      id: "42071622-25c6-4d44-be98-69ad79a1022b",
      key: "style_guide_revision_pdf_prompt",
      description: "Style Guide Revision PDF Prompt",
    },
    {
      id: "e55f1129-f46d-4bc4-811c-5553b2e7818e",
      key: "glossary_pdf_prompt",
      description: "Glossary PDF Prompt",
    },
    {
      id: "8ca41463-e8e1-40bf-80f8-7b9efa04ec7c",
      key: "revised_glossary_pdf_prompt",
      description: "Revised Glossary PDF Prompt",
    },
    {
      id: "a8582b5c-8e6d-4879-af2d-6e465e42d711",
      key: "glossary_prompt",
      description: "Glossary Prompt",
    },
    {
      id: "ac207ccd-30a8-40b0-b14a-4ed5f6581d60",
      key: "style_guide_prompt",
      description: "Style Guide Prompt",
    },
    {
      id: "6506b58a-c0c5-44d7-948e-ab7f98ca519e",
      key: "style_guide_pdf_prompt",
      description: "Style Guide PDF Prompt",
    },
    {
      id: "ff5daf8e-6cdd-4117-bead-1b4ff392c178",
      key: "style_guide_revision_prompt",
      description: "Style Guide Revision Prompt",
    },
  ];

export const getPromptById = (id: string) => {
  return PROMPT_IDS.find((prompt) => prompt.id === id);
};

export const getPromptIdByKey = (key: PromptKey) => {
  const prompt = PROMPT_IDS.find((prompt) => prompt.key === key);
  return prompt ? prompt.id : null;
};
