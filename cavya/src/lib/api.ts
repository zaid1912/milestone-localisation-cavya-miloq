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

    const json = await response.json();
    if (!response.ok) {
      throw new Error(
        `${response.statusText} - ${json.error || "Unknown error occurred"}`
      );
    }

    return json as TResponse;
  } catch (error) {
    console.error(`API error on ${method} ${url}:`, error);
    throw error;
  }
}
