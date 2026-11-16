import "server-only";
/*
/!*import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});*!/

export async function generateStyleGuide(content: string, params: any) {
  /!*const prompt = `Create a style guide based on the following content: ${content}
                 Language: ${params.language}
                 Document Type: ${params.docType}
                 Client: ${params.client}
                 Audience: ${params.audience}`;

  const response = await anthropic.messages.create({
    model: "claude-3-5-sonnet-20241022",
    max_tokens: 4096,
    messages: [{ role: "user", content: prompt }]
  });

  return response.content;*!/
}
*/
