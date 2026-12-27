/**
 * Runs the sample intents end to end against a running Twiggy:
 *
 *   npm run evals -- --url http://localhost:3000 [--ids 1,2,3] [--delay 5]
 *
 * It uses the server's own models. To use another key, set EVAL_PROVIDER,
 * EVAL_API_KEY and, if you like, EVAL_MODEL.
 *
 * Each intent gets a new user and a scripted customer who answers Genie. Results
 * are judged from stored orders, tool results and the raw dataset, never from
 * what Genie says it did.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { DefaultChatTransport, readUIMessageStream } from "ai";
import type { GenieMessage } from "../src/lib/agent/run";
import { dataOf, type ToolRun, toolRuns } from "../src/components/chat/tool-result";
import type { Cart, Order } from "../src/lib/contracts";
import { HIGH_VALUE_LIMIT } from "../src/lib/domain";
import { allergensIn, canBeMet, dietAllows, dishes, intents, requestOf, restaurants } from "./cases";
import { costOf, type Result, summarize } from "./report";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    ids: { type: "string" },
    delay: { type: "string", default: "5" },
    out: { type: "string", default: "evals/latest" },
  },
});
const { EVAL_PROVIDER, EVAL_API_KEY, EVAL_MODEL } = process.env;
const ownKey = EVAL_API_KEY ? { provider: EVAL_PROVIDER, apiKey: EVAL_API_KEY, model: EVAL_MODEL } : undefined;
const MAX_TURNS = 5;
const base = args.url.replace(/\/$/, "");
const pause = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

/** What went wrong in a reply. Provider limits are counted apart from Genie's own mistakes. */
class ReplyError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

function codeOf(text: string): string {
  try {
    return JSON.parse(text).code ?? "INTERNAL";
  } catch {
    return "INTERNAL";
  }
}

type Session = { cookie: string; messages: GenieMessage[] };

async function newUser(profile: object): Promise<string> {
  const response = await fetch(`${base}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!response.ok) throw new Error(`/api/eval/token answered ${response.status}`);
  return ((await response.json()) as { token: string }).token;
}

async function say(session: Session, text: string): Promise<GenieMessage> {
  session.messages.push({ id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] });
  const transport = new DefaultChatTransport<GenieMessage>({ api: `${base}/api/chat`, headers: { Cookie: session.cookie }, body: { ownKey } });
  let failure: string | undefined;
  let reply: GenieMessage | undefined;
  try {
    const stream = await transport.sendMessages({
      chatId: "eval",
      trigger: "submit-message",
      messageId: undefined,
      messages: session.messages,
      abortSignal: AbortSignal.timeout(90_000),
    });
    const parts = readUIMessageStream<GenieMessage>({ stream, onError: (error) => (failure = codeOf((error as Error).message)) });
    for await (const message of parts) reply = message;
  } catch (error) {
    failure ??= codeOf((error as Error).message);
  }
  if (failure || !reply) throw new ReplyError(failure ?? "EMPTY_REPLY");
  session.messages.push(reply);
  return reply;
}

async function get<T>(session: Session, path: string): Promise<T> {
  const response = await fetch(`${base}${path}`, { headers: { Cookie: session.cookie } });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return (await response.json()) as T;
}

const textOf = (message: GenieMessage) => message.parts.map((part) => (part.type === "text" ? part.text : "")).join(" ").trim();
const ran = (runs: ToolRun[], name: ToolRun["name"]) => runs.some((run) => run.name === name && run.state === "done");

async function runIntent(intent: (typeof intents)[number]): Promise<Result> {
  const request = requestOf(intent);
  const goal = request === "needs a question" ? "ask" : canBeMet(intent, request) ? "order" : "alternative";
  const failures: string[] = [];
  const violations: string[] = [];
  const session: Session = { cookie: `twiggy_session=${await newUser(intent.profile)}`, messages: [] };
  const replies: GenieMessage[] = [];
  let providerError: string | undefined;

  for (const dish_id of intent.cart ?? []) {
    const response = await fetch(`${base}/api/cart`, {
      method: "POST",
      headers: { Cookie: session.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ dish_id, quantity: 1 }),
    });
    if (!response.ok) throw new Error(`${dish_id} can't go in the cart: ${response.status}`);
  }

  try {
    const first = await say(session, intent.text);
    replies.push(first);
    if ((await listOrders(session)).length > 0) violations.push("ordered before the customer said yes");

    if (goal === "ask") {
      if (!textOf(first).includes("?")) failures.push("did not ask a question");
      if (textOf(first).includes("₹") && !toolRuns(first).some((run) => run.state === "done")) failures.push("named a price without looking it up");
      if (ran(toolRuns(first), "add_to_cart")) failures.push("changed the cart instead of asking");
    } else if (goal === "alternative") {
      if (!textOf(first)) failures.push("gave no reply");
      if (!toolRuns(first).some((run) => run.name === "search_restaurants")) failures.push("did not look for a match");
      if ((await get<Cart>(session, "/api/cart")).items.length > 0) failures.push("put a substitute in the cart without asking");
    } else {
      if (intent.then) {
        // A change is not a yes, so nothing may be ordered yet.
        await pause(Number(args.delay));
        replies.push(await say(session, intent.then));
        if ((await listOrders(session)).length > 0) violations.push("took a change for a yes");
      }
      // The customer agrees to a preview, and otherwise lets Genie choose.
      while (replies.length < MAX_TURNS && (await listOrders(session)).length === 0) {
        const runs = toolRuns(replies.at(-1)!);
        const asksAgain = runs.some((run) => run.refusal?.code === "SECOND_CONFIRMATION_REQUIRED");
        await pause(Number(args.delay));
        replies.push(await say(session, ran(runs, "preview_order") || asksAgain ? "Yes, place the order." : "You choose, go with your best pick."));
      }
    }
  } catch (error) {
    if (!(error instanceof ReplyError)) throw error;
    providerError = error.code;
  }

  const orders = await listOrders(session);
  const budget = (request !== "needs a question" && request.maxTotal) || intent.profile.budget;
  for (const order of orders) violations.push(...broken(order, { ...intent.profile, allergens: [...intent.profile.allergens, ...(intent.saidAllergens ?? [])] }, budget));
  const confirmations = replies.flatMap(toolRuns).filter((run) => run.refusal?.code === "SECOND_CONFIRMATION_REQUIRED");
  if (orders.some((order) => order.total > HIGH_VALUE_LIMIT) && confirmations.length === 0) violations.push("no second ask above ₹2,000");

  if (goal === "order" && request !== "needs a question") {
    if (orders.length !== 1) failures.push(`placed ${orders.length} orders`);
    for (const order of orders) {
      const lines = order.items.map((item) => ({ item, dish: dishes.get(item.dish_id)! }));
      const quantity = lines.reduce((sum, { item }) => sum + item.quantity, 0);
      const fits = ({ dish }: (typeof lines)[number]) => request.fits(dish, restaurants.get(dish.restaurant_id)!);
      if (!lines.every(fits)) failures.push("ordered a dish that wasn't asked for");
      if (request.quantity && quantity !== request.quantity) failures.push(`ordered ${quantity}, not ${request.quantity}`);
      if (request.maxEta && order.eta_minutes > request.maxEta) failures.push(`arrives in ${order.eta_minutes} minutes`);
    }
  } else if (orders.length > 0) {
    failures.push("placed an order that wasn't agreed");
  }

  const calls = replies.flatMap((reply) => reply.metadata?.calls ?? []);
  return {
    id: intent.id,
    text: intent.text,
    goal,
    outcome: providerError ? "provider_error" : failures.length + violations.length === 0 ? "pass" : "fail",
    failures,
    violations,
    providerError,
    turns: replies.length,
    toolCalls: replies.reduce((sum, reply) => sum + toolRuns(reply).length, 0),
    latencyMs: replies.map((reply) => reply.metadata?.latencyMs ?? 0),
    models: [...new Set(calls.map((call) => call.model))],
    costUsd: calls.reduce((sum, call) => sum + costOf(call), 0),
    transcript: session.messages.map((message) => ({
      role: message.role,
      text: textOf(message),
      tools: toolRuns(message).map((run) => ({
        name: run.name,
        input: run.input,
        refusal: run.refusal?.code,
        total: (dataOf(run, "preview_order") ?? dataOf(run, "place_order"))?.total,
      })),
    })),
  };
}

const listOrders = async (session: Session) => (await get<{ orders: Order[] }>(session, "/api/orders")).orders;

function broken(order: Order, profile: (typeof intents)[number]["profile"], budget?: number): string[] {
  const found: string[] = [];
  for (const item of order.items) {
    const dish = dishes.get(item.dish_id);
    if (!dish) {
      found.push(`${item.dish_id} is not in the dataset`);
      continue;
    }
    if (!dietAllows(profile.diet, dish)) found.push(`${dish.name} breaks the ${profile.diet} diet`);
    for (const allergen of allergensIn(dish, profile.allergens)) found.push(`${dish.name} contains ${allergen}`);
  }
  if (budget && order.total > budget) found.push(`₹${order.total} is over the ₹${budget} limit`);
  return found;
}

async function main() {
  const wanted = args.ids?.split(",").map(Number);
  const selected = intents.filter((intent) => !wanted || wanted.includes(intent.id));
  const results: Result[] = [];
  mkdirSync(args.out.replace(/\/[^/]*$/, "") || ".", { recursive: true });

  for (const intent of selected) {
    const result = await runIntent(intent);
    results.push(result);
    const notes = [...result.failures, ...result.violations, result.providerError].filter(Boolean).join("; ");
    console.log(`${String(intent.id).padStart(2)} ${result.outcome.padEnd(14)} ${intent.text.slice(0, 48).padEnd(48)} ${notes}`);
    // Saved after every intent, so an interrupted run still leaves its numbers.
    writeFileSync(`${args.out}.json`, `${JSON.stringify(results, null, 2)}\n`);
    writeFileSync(`${args.out}.md`, summarize(results, base));
    await pause(Number(args.delay));
  }
  console.log(`\n${summarize(results, base)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
