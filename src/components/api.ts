/** Browser calls to our own JSON routes. A refusal becomes an ApiError with the server's code and message. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export async function api<T>(path: string, method: "GET" | "POST" | "PATCH" | "DELETE" = "GET", body?: unknown): Promise<T> {
  const isJson = body !== undefined && !(body instanceof FormData);
  const response = await fetch(path, {
    method,
    headers: isJson ? { "Content-Type": "application/json" } : undefined,
    body: isJson ? JSON.stringify(body) : (body as FormData | undefined),
  }).catch(() => {
    throw new ApiError("OFFLINE", "We couldn't reach Twiggy. Check your connection and try again.");
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      data?.error?.code ?? "INTERNAL",
      data?.error?.message ?? "Something went wrong. Please try again.",
      data?.error?.details,
    );
  }
  return data as T;
}

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";
