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

    const json = await response.json();
    if (!response.ok) {
      throw new Error(
        `${response.statusText} - ${json.error || "Unknown error occurred"}`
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
