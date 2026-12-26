import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { momentIn } from "@/lib/moment";
import { suggestFor } from "@/lib/suggestions";
import { makeUser, useTestDb } from "./setup";

beforeAll(async () => void (await useTestDb()));
beforeEach(() => vi.stubEnv("SUGGESTIONS", "on"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const lunchtime = new Date("2026-12-26T07:00:00Z");
const weatherSays = (answer: () => Response | Promise<Response>) => {
  const fetch = vi.fn(async () => answer());
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

describe("the moment", () => {
  it("reads the weather", async () => {
    weatherSays(() => Response.json({ current: { temperature_2m: 27.6, precipitation: 0.4 } }));
    expect(await momentIn("Mumbai", lunchtime)).toEqual({ meal: "lunch", weather: { celsius: 28, raining: true } });
  });

  it.each([
    ["fails", () => Promise.reject(new Error("offline"))],
    ["answers with an error", () => new Response("", { status: 503 })],
    ["answers without a temperature", () => Response.json({ current: {} })],
    ["doesn't answer with JSON", () => new Response("<html>")],
  ])("still works when the weather service %s", async (_what, answer) => {
    weatherSays(answer);
    expect(await momentIn("Mumbai", lunchtime)).toEqual({ meal: "lunch", weather: null });
  });

  it("can be switched off, and then asks nobody", async () => {
    const fetch = weatherSays(() => Response.json({}));
    vi.stubEnv("SUGGESTIONS", "off");
    expect(await momentIn("Mumbai", lunchtime)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("suggested dishes", () => {
  it("fit the profile and the budget", async () => {
    const user = await makeUser({ diet: "jain", allergens: ["dairy"], budget: 250 });
    const suggestion = await suggestFor(user, { meal: "dinner", weather: null });
    expect(suggestion!.dishes.length).toBeGreaterThan(0);
    for (const dish of suggestion!.dishes) {
      expect(dish).toMatchObject({ veg_type: "veg", jain_friendly: true });
      expect(dish.allergens).not.toContain("dairy");
      expect(dish.price).toBeLessThanOrEqual(250);
    }
  });

  it("are left out when nothing fits", async () => {
    expect(await suggestFor(await makeUser({ budget: 1 }), { meal: "dinner", weather: null })).toBeNull();
  });
});
