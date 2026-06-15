// app/lib/api.ts

type ApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface ApiRequestOptions<TBody> {
  method: ApiMethod;
  url: string;
  body?: TBody;
  signal?: AbortSignal;
}

export async function apiRequest<TResponse, TBody = unknown>({
  method,
  url,
  body,
  signal,
}: ApiRequestOptions<TBody>): Promise<TResponse> {
  try {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });

    // Long-running endpoints (e.g. style guide generation) stream NDJSON with
    // keep-alive heartbeats so corporate proxies don't drop the idle
    // connection.
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("ndjson")) {
      return await readHeartbeatStream<TResponse>(response);
    }

    const json = await response.json();
    if (!response.ok) {
      throw new Error(
        `${response.statusText} - ${json.error || "Unknown error occurred"}`,
      );
    }

    return json as TResponse;
  } catch (error) {
    if ((error as Error | undefined)?.name !== "AbortError") {
      console.error(`API error on ${method} ${url}:`, error);
    }
    throw error;
  }
}

interface HeartbeatEvent {
  type: "ping" | "result" | "error";
  status?: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body?: any;
}

/**
 * Reads a newline-delimited JSON heartbeat stream produced by
 * lib/streamWithHeartbeat.ts. Ignores "ping" keep-alives, resolves with the
 * final "result" body, and throws on "error" or on a >=400 status carried in
 * the final event.
 */
export async function readHeartbeatStream<TResponse>(
  response: Response,
): Promise<TResponse> {
  if (!response.body) {
    throw new Error("Streamed response has no body");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalEvent: HeartbeatEvent | null = null;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    let newlineIndex: number;
    while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newlineIndex).trim();
      buffer = buffer.slice(newlineIndex + 1);
      if (!line) continue;

      let event: HeartbeatEvent;
      try {
        event = JSON.parse(line);
      } catch {
        continue; // ignore any partial / non-JSON line
      }

      if (event.type === "ping") continue;
      if (event.type === "result" || event.type === "error") {
        finalEvent = event;
      }
    }
  }

  if (!finalEvent) {
    // Stream closed before delivering a result — the connection was cut.
    throw new Error("Connection closed before the result was received");
  }

  if ((finalEvent.status ?? 500) >= 400) {
    throw new Error(finalEvent.body?.error || "Unknown error occurred");
  }

  return finalEvent.body as TResponse;
}
