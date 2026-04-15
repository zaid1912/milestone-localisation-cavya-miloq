// app/lib/api.ts

type ApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface ApiRequestOptions<TBody> {
  method: ApiMethod;
  url: string;
  body?: TBody;
}

export async function apiRequest<TResponse, TBody = unknown>({
  method,
  url,
  body,
}: ApiRequestOptions<TBody>): Promise<TResponse> {
  try {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    // Handle non-JSON responses (e.g., 504 gateway timeout returns plain text)
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      const text = await response.text();
      throw new Error(
        response.status === 504
          ? "Request timed out. The server took too long to respond. Please try again with fewer target languages or a smaller file."
          : `Server error (${response.status}): ${text.substring(0, 200)}`,
      );
    }

    const json = await response.json();
    if (!response.ok) {
      throw new Error(
        `${response.statusText} - ${json.error || "Unknown error occurred"}`,
      );
    }

    return json as TResponse;
  } catch (error) {
    console.error(`API error on ${method} ${url}:`, error);
    throw error;
  }
}

/**
 * Fetch a Server-Sent Events (SSE) stream from an API endpoint.
 * Used for streaming AI generation responses to show live progress.
 *
 * @param url - The API endpoint URL
 * @param body - The request body
 * @param onChunk - Callback invoked with each text chunk as it arrives
 * @returns The final "done" event data with metadata (styleGuideId, credits, etc.)
 */

export interface StreamMeta {
  styleGuideId?: string;
  remainingCredits?: number;
}

export async function fetchSSE<TBody = unknown>(
  url: string,
  body: TBody,
  onChunk: (text: string) => void,
  meta?: StreamMeta,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<Record<string, any>> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const contentType = response.headers.get("content-type") || "";

  // If the response is JSON, it's a validation error (insufficient credits, etc.)
  if (contentType.includes("application/json")) {
    const json = await response.json();
    if (!response.ok) {
      throw new Error(json.error || `Server error: ${response.status}`);
    }
    return json;
  }

  // If not OK and not JSON, it's a gateway error (504, etc.)
  if (!response.ok) {
    const text = await response.text();
    throw new Error(
      response.status === 504
        ? "Request timed out. The server took too long to respond. Please try again with fewer target languages or a smaller file."
        : `Server error (${response.status}): ${text.substring(0, 200)}`,
    );
  }

  if (!response.body) {
    throw new Error("No response body received from server");
  }

  // Read the SSE stream
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let result: Record<string, any> | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() || "";

    for (const part of parts) {
      const line = part.trim();
      if (line.startsWith("data: ")) {
        try {
          const event = JSON.parse(line.slice(6));
          if (event.type === "chunk") {
            onChunk(event.text);
          } else if (event.type === "started" && meta) {
            meta.styleGuideId = event.styleGuideId;
          } else if (event.type === "credits_deducted" && meta) {
            meta.remainingCredits = event.remainingCredits;
          } else if (event.type === "done") {
            result = event;
          } else if (event.type === "error") {
            throw new Error(event.message || "Style guide generation failed");
          }
          // "status" events are informational
        } catch (e) {
          if (e instanceof SyntaxError) continue;
          throw e;
        }
      }
    }
  }

  // Process any remaining buffer
  if (buffer.trim().startsWith("data: ")) {
    try {
      const event = JSON.parse(buffer.trim().slice(6));
      if (event.type === "done") {
        result = event;
      } else if (event.type === "error") {
        throw new Error(event.message || "Style guide generation failed");
      }
    } catch {
      // Ignore parse errors in remaining buffer
    }
  }

  if (!result) {
    throw new Error(
      "Stream ended without completion. The request may have timed out.",
    );
  }

  return result;
}
