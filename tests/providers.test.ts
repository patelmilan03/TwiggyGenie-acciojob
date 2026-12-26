import { describe, expect, it } from "vitest";
import { ownKeySchema, PROVIDERS, type ProviderId } from "@/lib/agent/own-key";
import { freeCandidates, ownKeyCandidate } from "@/lib/agent/providers";
import { readToolOutput, refusalOutput } from "@/lib/agent/tool-output";
import { CommerceError } from "@/lib/errors";

const apiKey = "sk-0123456789";

describe("a visitor's own key", () => {
  it.each(Object.keys(PROVIDERS) as ProviderId[])("works with %s, using its default model unless one is named", (provider) => {
    const usual = ownKeyCandidate({ provider, apiKey });
    expect(usual.id).toBe(`${provider}/${PROVIDERS[provider].defaultModel}`);
    expect(usual.model.modelId).toBe(PROVIDERS[provider].defaultModel);
    expect(ownKeyCandidate({ provider, apiKey, model: "my-model" }).model.modelId).toBe("my-model");
  });

  it("must look like a key", () => {
    expect(ownKeySchema.parse({ provider: "groq", apiKey: `  ${apiKey}\n` }).apiKey).toBe(apiKey);
    for (const bad of ["short", "has spaces inside it", "emoji-🔑-in-the-key"]) {
      expect(ownKeySchema.safeParse({ provider: "groq", apiKey: bad }).success, bad).toBe(false);
    }
    expect(ownKeySchema.safeParse({ provider: "groq", apiKey, model: "x?y=1" }).success).toBe(false);
  });
});

describe("the order of free models", () => {
  it("can be changed with GENIE_MODELS, skipping any without a key", () => {
    const ids = freeCandidates({ GROQ_API_KEY: "k", GENIE_MODELS: "groq/a/b, google/c ,groq/d" }).map(({ id, model }) => [id, model.modelId]);
    expect(ids).toEqual([["groq/a/b", "a/b"], ["groq/d", "d"]]);
  });
});

describe("tool results", () => {
  it("carry either data or a refusal", () => {
    expect(readToolOutput({ structuredContent: { total: 1 } })).toEqual({ data: { total: 1 } });
    const refusal = { code: "OVER_BUDGET", message: "Too much" };
    expect(readToolOutput(refusalOutput(refusal))).toEqual({ refusal });
    expect(readToolOutput(undefined)).toEqual({ data: undefined });
  });
});

describe("error codes", () => {
  it("map to HTTP statuses", () => {
    const status = (code: ConstructorParameters<typeof CommerceError>[0]) => new CommerceError(code, "x").httpStatus;
    expect([status("UNAUTHENTICATED"), status("INVALID_INPUT"), status("NOT_FOUND"), status("RATE_LIMITED"), status("INTERNAL")]).toEqual([401, 400, 404, 429, 500]);
    expect(status("ALLERGEN_CONFLICT")).toBe(409);
  });
});
