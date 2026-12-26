import { z } from "zod";

/** Shared by the browser and the server, so it must not import provider SDKs. */
export const PROVIDERS = {
  google: { label: "Google Gemini", defaultModel: "gemini-3.5-flash-lite", keysUrl: "https://aistudio.google.com/apikey" },
  groq: { label: "Groq", defaultModel: "openai/gpt-oss-120b", keysUrl: "https://console.groq.com/keys" },
  openai: { label: "OpenAI", defaultModel: "gpt-5.4-mini", keysUrl: "https://platform.openai.com/api-keys" },
  anthropic: { label: "Anthropic", defaultModel: "claude-haiku-5-5", keysUrl: "https://console.anthropic.com/settings/keys" },
  openrouter: { label: "OpenRouter (most other models)", defaultModel: "openai/gpt-5.4-mini", keysUrl: "https://openrouter.ai/keys" },
} as const;

export type ProviderId = keyof typeof PROVIDERS;

export const ownKeySchema = z.object({
  provider: z.enum(Object.keys(PROVIDERS) as [ProviderId, ...ProviderId[]]),
  apiKey: z
    .string()
    .trim()
    .min(10)
    .max(400)
    .regex(/^[\x21-\x7e]+$/, "The key has characters that don't belong in an API key"),
  model: z
    .string()
    .trim()
    .max(100)
    .regex(/^[\w.:/-]*$/)
    .optional(),
});

export type OwnKey = z.infer<typeof ownKeySchema>;
