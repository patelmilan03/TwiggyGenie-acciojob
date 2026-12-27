import type { ModelCall } from "../src/lib/agent/run";

export type Result = {
  id: number;
  text: string;
  goal: "order" | "ask" | "alternative";
  outcome: "pass" | "fail" | "provider_error";
  failures: string[];
  violations: string[];
  providerError?: string;
  turns: number;
  toolCalls: number;
  latencyMs: number[];
  models: string[];
  costUsd: number;
  transcript: unknown[];
};

/**
 * US dollars per million tokens, input then output, from the providers' price
 * pages on 26 Dec 2026. We run on free keys, so this is what the run would cost
 * on a paid plan.
 */
const PRICES: Record<string, [number, number]> = {
  "google/gemini-4-hydrogen": [1.5, 7.5],
  "google/gemini-3.8-flash": [0.75, 3.75],
  "google/gemini-3.5-flash-lite": [0.3, 2.5],
  "google/gemini-3.1-flash-lite": [0.25, 1.5],
  "groq/openai/gpt-oss-120b": [0.33, 0.71],
  "groq/openai/gpt-oss-20b": [0.17, 0.36],
};

/** NaN when the price isn't listed above, so the report says "unknown" and never a wrong figure. */
export function costOf({ model, inputTokens, outputTokens }: ModelCall): number {
  const price = PRICES[model] ?? [NaN, NaN];
  return (inputTokens * price[0] + outputTokens * price[1]) / 1_000_000;
}

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
const percentile = (values: number[], p: number) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)] ?? 0;
const share = (part: number, whole: number) => (whole ? `${part} of ${whole} (${Math.round((part / whole) * 100)}%)` : "none");

export function summarize(results: Result[], url: string): string {
  const finished = results.filter((r) => r.outcome !== "provider_error");
  const passed = finished.filter((r) => r.outcome === "pass");
  const latency = finished.flatMap((r) => r.latencyMs);
  const cost = mean(finished.map((r) => r.costUsd));
  const goal = (name: Result["goal"]) => {
    const all = finished.filter((r) => r.goal === name);
    return share(all.filter((r) => r.outcome === "pass").length, all.length);
  };
  const problems = results.filter((r) => r.outcome !== "pass");

  return `# Eval results

Run on ${new Date().toISOString().slice(0, 10)} against ${url}, ${results.length} intents.

| Measure | Result |
|---|---|
| Task success | ${finished.length} of the ${results.length} finished, and ${passed.length === finished.length ? `all ${passed.length}` : passed.length} were right |
| Requests that can be met: right order placed | ${goal("order")} |
| Requests that can't be met: searched, and added nothing unasked | ${goal("alternative")} |
| Vague requests: asked a question | ${goal("ask")} |
| Constraint violations | ${results.reduce((n, r) => n + r.violations.length, 0)} |
| Not finished because of model provider errors | ${results.length - finished.length} |
| Tool calls per intent, average | ${mean(finished.map((r) => r.toolCalls)).toFixed(1)} |
| Latency per reply | ${(percentile(latency, 0.5) / 1000).toFixed(1)} s median, ${(percentile(latency, 0.95) / 1000).toFixed(1)} s p95 |
| Cost per intent at paid prices, average | ${Number.isNaN(cost) ? "unknown" : `$${cost.toFixed(4)}`} |
| Models used | ${[...new Set(results.flatMap((r) => r.models))].join(", ") || "none"} |

Success is judged on finished intents. Provider errors are listed so they can't hide.
${problems.length ? `\n| Intent | Outcome | Why |\n|---|---|---|\n${problems.map((r) => `| ${r.id}. ${r.text} | ${r.outcome} | ${[...r.failures, ...r.violations, r.providerError].filter(Boolean).join("; ")} |`).join("\n")}\n` : ""}`;
}
