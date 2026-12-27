import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { Candidate } from "./fallback-model";
import { type OwnKey, PROVIDERS, type ProviderId } from "./own-key";

/**
 * Free models in the order we try them. On the free key, Flash-Lite answered in
 * about a second while the larger Gemini models gave nothing for over 12
 * seconds, so 3.8 Flash comes last. Each model has its own free limit, and
 * Groq's is small, so the older Flash-Lite goes before Groq. gpt-oss-20b is
 * left out because it invented dishes.
 */
const DEFAULT_CHAIN =
  "google/gemini-3.5-flash-lite,google/gemini-3.1-flash-lite,groq/openai/gpt-oss-120b,google/gemini-3.8-flash";

function createModel(provider: ProviderId, apiKey: string, model: string): LanguageModelV4 {
  switch (provider) {
    case "google":
      return createGoogle({ apiKey })(model);
    case "groq":
      return createGroq({ apiKey })(model);
    case "openai":
      return createOpenAI({ apiKey })(model);
    case "anthropic":
      return createAnthropic({ apiKey })(model);
    case "openrouter":
      return createOpenRouter({ apiKey }).chat(model) as LanguageModelV4;
  }
}

export function freeCandidates(env: Record<string, string | undefined> = process.env): Candidate[] {
  const keys: Partial<Record<ProviderId, string | undefined>> = {
    google: env.GOOGLE_GENERATIVE_AI_API_KEY,
    groq: env.GROQ_API_KEY,
  };
  return (env.GENIE_MODELS || DEFAULT_CHAIN)
    .split(",")
    .map((entry) => entry.trim())
    .flatMap((id) => {
      const provider = id.slice(0, id.indexOf("/")) as ProviderId;
      const apiKey = keys[provider];
      return apiKey ? [{ id, model: createModel(provider, apiKey, id.slice(provider.length + 1)) }] : [];
    });
}

export function ownKeyCandidate({ provider, apiKey, model }: OwnKey): Candidate {
  const name = model || PROVIDERS[provider].defaultModel;
  return { id: `${provider}/${name}`, model: createModel(provider, apiKey, name) };
}
