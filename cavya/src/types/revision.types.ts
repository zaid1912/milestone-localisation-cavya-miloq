export interface StyleGuideRevision {
  id: string;
  style_guide_id: string;
  user_id: string;
  revision_prompt: string;
  revision_generated_text: string;
  created_at: string;
  input_tokens: number;
  output_tokens: number;
}

export interface GlossaryRevision {
  id: string;
  glossary_id: string;
  user_id: string;
  revision_prompt: string;
  revision_generated_text: string;
  created_at: string;
  input_tokens: number;
  output_tokens: number;
}
