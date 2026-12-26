export type Refusal = { code: string; message: string; details?: Record<string, unknown> };

type McpResult = { isError?: boolean; structuredContent?: unknown; content?: { type: string; text?: string }[] };

/** Splits an MCP tool result into its data or its refusal. Refusals arrive as JSON text. */
export function readToolOutput(output: unknown): { data?: unknown; refusal?: Refusal } {
  const result = (output ?? {}) as McpResult;
  if (!result.isError) return { data: result.structuredContent };
  const text = result.content?.[0]?.text ?? "";
  try {
    const { error } = JSON.parse(text) as { error?: Refusal };
    if (error?.code && error.message) return { refusal: error };
  } catch {
    // Plain text: the MCP library's own message about invalid arguments.
  }
  return { refusal: { code: "INVALID_INPUT", message: "The request wasn't valid, so nothing changed." } };
}

export function refusalOutput(refusal: Refusal) {
  return { isError: true, content: [{ type: "text", text: JSON.stringify({ error: refusal }) }] };
}
