import "server-only";
import Anthropic from "@anthropic-ai/sdk";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { GoogleGenerativeAI } = require("@google/generative-ai");
import { ANTHROPIC_PROVIDER_ID, GEMINI_PROVIDER_ID } from "@/utils/modelLoader";

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY!,
});

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export interface ModelValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates a candidate model keyname before it's allowed into the
 * ai_model table, so an admin can't accidentally configure a typo'd or
 * inaccessible model as primary/fallback. Two stages:
 *   1. (Claude only) a free, instant existence check via Anthropic's
 *      Models API — catches typos before spending anything.
 *   2. A real, minimal live completion call through the same SDK path a
 *      real generation request would use — the actual gate, and the only
 *      check that also catches "this API key doesn't have access to this
 *      model," which the Models API lookup can't tell you.
 */
export async function validateModelKeyname(
  providerId: number,
  keyname: string,
): Promise<ModelValidationResult> {
  if (providerId === ANTHROPIC_PROVIDER_ID) {
    return validateClaudeModel(keyname);
  }
  if (providerId === GEMINI_PROVIDER_ID) {
    return validateGeminiModel(keyname);
  }
  return {
    valid: false,
    error: `Unknown provider_id ${providerId} — no validator configured for it.`,
  };
}

async function validateClaudeModel(
  keyname: string,
): Promise<ModelValidationResult> {
  try {
    await anthropic.models.retrieve(keyname);
  } catch (error) {
    if (error instanceof Anthropic.NotFoundError) {
      return {
        valid: false,
        error: `Anthropic has no model named "${keyname}". Check for typos.`,
      };
    }
    // Any other error from the Models API lookup (permissions, network)
    // isn't conclusive on its own — fall through to the live call below,
    // which is the authoritative check.
  }

  try {
    await anthropic.messages.create({
      model: keyname,
      max_tokens: 1,
      messages: [{ role: "user", content: "Hi" }],
    });
  } catch (error) {
    if (error instanceof Anthropic.NotFoundError) {
      return {
        valid: false,
        error: `Anthropic rejected "${keyname}": model not found.`,
      };
    }
    if (error instanceof Anthropic.PermissionDeniedError) {
      return {
        valid: false,
        error: `Anthropic rejected "${keyname}": this API key doesn't have access to this model.`,
      };
    }
    return {
      valid: false,
      error: `Anthropic rejected "${keyname}": ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }

  return { valid: true };
}

async function validateGeminiModel(
  keyname: string,
): Promise<ModelValidationResult> {
  try {
    const model = genAI.getGenerativeModel({
      model: keyname,
      generationConfig: { maxOutputTokens: 1 },
    });
    await model.generateContent("Hi");
  } catch (error) {
    const err = error as { status?: number; message?: string };
    if (err?.status === 404) {
      return {
        valid: false,
        error: `Gemini rejected "${keyname}": model not found.`,
      };
    }
    return {
      valid: false,
      error: `Gemini rejected "${keyname}": ${err?.message ?? "unknown error"}`,
    };
  }

  return { valid: true };
}
