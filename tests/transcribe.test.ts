import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { jar } from "./cookies";
import { POST } from "@/app/api/transcribe/route";
import { startSession } from "@/lib/session";
import { makeUser, useTestDb } from "./setup";

beforeAll(async () => void (await useTestDb()));
beforeEach(async () => {
  jar.clear();
  vi.stubEnv("GROQ_API_KEY", "gsk_test");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const webm = new Blob(["sound"], { type: "audio/webm;codecs=opus" });

async function send(audio: Blob | string = webm, language = "en") {
  const body = new FormData();
  body.set("audio", audio);
  body.set("language", language);
  const response = await POST(new Request("http://test/api/transcribe", { method: "POST", body }), { params: Promise.resolve({}) });
  return { status: response.status, data: await response.json() };
}

function groq(...answers: (Response | Error)[]) {
  const fetch = vi.fn<(url: string, init: { body: FormData }) => Promise<Response>>(async () => {
    const answer = answers.shift()!;
    if (answer instanceof Error) throw answer;
    return answer;
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

it("needs a signed-in user", async () => {
  expect((await send()).status).toBe(401);
});

it("sends the recording and its language to Groq, and returns the words", async () => {
  await startSession((await makeUser()).id);
  const fetch = groq(Response.json({ text: " Do plate masala dosa " }));
  expect(await send(webm, "hi")).toEqual({ status: 200, data: { text: "Do plate masala dosa" } });
  const form = fetch.mock.calls[0][1].body;
  expect(form.get("language")).toBe("hi");
  expect(form.get("model")).toBe("whisper-large-v3");
  expect(form.get("prompt")).toMatch(/मसाला डोसा/);
  expect(form.get("prompt")).not.toMatch(/हाँ|हां|कर दो/);
  expect((form.get("file") as File).name).toBe("order.webm");
});

it("tries the second model when the first is limited or doesn't answer", async () => {
  await startSession((await makeUser()).id);
  for (const failure of [new Response("", { status: 429 }), new Error("timeout")]) {
    groq(failure, Response.json({ text: "Idli" }));
    expect((await send()).data).toEqual({ text: "Idli" });
  }
});

it("says why voice failed", async () => {
  await startSession((await makeUser()).id);
  groq(new Response("", { status: 429 }), new Response("", { status: 429 }));
  expect((await send()).data.error.message).toMatch(/free limit/);
  groq(new Response("", { status: 503 }), new Response("", { status: 503 }));
  expect((await send()).data.error.message).toMatch(/isn't available/);
  groq(new Response("", { status: 400 }));
  expect((await send()).data.error.message).toMatch(/couldn't make out/);
  vi.stubEnv("GROQ_API_KEY", "");
  expect((await send()).data.error.message).toMatch(/isn't available/);
});

it("refuses anything that isn't a short recording", async () => {
  await startSession((await makeUser()).id);
  const fetch = groq();
  expect((await send("words")).status).toBe(400);
  expect((await send(webm, "fr")).status).toBe(400);
  expect((await send(new Blob(["x"], { type: "text/html" }))).status).toBe(400);
  expect((await send(new Blob([new Uint8Array(1_000_001)], { type: "audio/webm" }))).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

it("allows six recordings a minute", async () => {
  await startSession((await makeUser()).id);
  groq(...Array.from({ length: 6 }, () => Response.json({ text: "Idli" })));
  for (let i = 0; i < 6; i++) expect((await send()).status).toBe(200);
  expect((await send()).status).toBe(429);
});

it("allows thirty recordings an hour from one address, whoever is signed in", async () => {
  groq(...Array.from({ length: 30 }, () => Response.json({ text: "Idli" })));
  const statuses: number[] = [];
  for (let user = 0; user < 6; user++) {
    jar.clear();
    await startSession((await makeUser()).id);
    for (let i = 0; i < 6; i++) statuses.push((await send()).status);
  }
  expect(statuses.filter((status) => status === 200).length).toBeLessThanOrEqual(30);
  expect(statuses.at(-1)).toBe(429);
});
