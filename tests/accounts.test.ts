import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { jar } from "./cookies";
import { type Db, schema } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/passwords";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { bearerToken, currentUser, endSession, issueToken, requireUser, startSession, userFromToken } from "@/lib/session";
import { evalProfileSchema, logIn, profileUpdateSchema, publicProfile, signUp, signupSchema, updateProfile } from "@/lib/users";
import { makeUser, useTestDb } from "./setup";

let db: Db;
beforeAll(async () => void (db = await useTestDb()));
beforeEach(() => jar.clear());

const code = (code: string) => expect.objectContaining({ code });
const account = (changes: object = {}) =>
  signupSchema.parse({
    name: "Ravi", email: "ravi@example.com", password: "long-enough", diet: "Vegetarian", allergens: ["Peanuts"], city: "bangalore",
    address: "1 MG Road", ...changes,
  });

describe("passwords", () => {
  it("verifies the right password only", async () => {
    const stored = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", stored)).toBe(true);
    expect(await verifyPassword("Correct horse", stored)).toBe(false);
  });

  it("salts, so equal passwords are stored differently and never in plain text", async () => {
    const [first, second] = [await hashPassword("same-password"), await hashPassword("same-password")];
    expect(first).not.toBe(second);
    expect(first).not.toContain("same-password");
  });
});

describe("sign-up details", () => {
  it("turns what people type into the labels the dataset uses", () => {
    expect(account()).toMatchObject({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: null });
    expect(account({ email: "  Ravi@Example.COM " }).email).toBe("ravi@example.com");
    expect(account({ allergens: ["nuts", "peanut"] }).allergens).toEqual(["peanut", "tree_nut"]);
    expect(account({ budget: 499.9 }).budget).toBe(499);
  });

  it.each([
    ["an unknown diet", { diet: "vegan" }],
    ["an allergen we can't check", { allergens: ["sesame"] }],
    ["a city we don't serve", { city: "Paris" }],
    ["a short password", { password: "short" }],
    ["a bad email", { email: "ravi" }],
    ["a blank name", { name: "  " }],
    ["a missing address", { address: "" }],
    ["a zero budget", { budget: 0 }],
    ["a negative budget", { budget: -5 }],
  ])("refuses %s", (_what, changes) => {
    expect(() => account(changes)).toThrow();
  });

  it("gives test users sensible defaults but insists on a diet", () => {
    expect(evalProfileSchema.parse({ diet: "jain" })).toEqual({ diet: "jain", allergens: [], city: "Bengaluru", budget: null });
    expect(evalProfileSchema.safeParse({}).success).toBe(false);
  });
});

describe("accounts", () => {
  it("signs up once per email, then logs in", async () => {
    const user = await signUp(account());
    await expect(signUp(account({ name: "Someone else" }))).rejects.toEqual(code("EMAIL_TAKEN"));
    expect((await logIn({ email: "ravi@example.com", password: "long-enough" })).id).toBe(user.id);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await signUp(account({ email: "known@example.com" }));
    const wrong = await logIn({ email: "known@example.com", password: "not-this" }).catch((error) => error);
    const unknown = await logIn({ email: "nobody@example.com", password: "not-this" }).catch((error) => error);
    expect(wrong).toEqual(code("UNAUTHENTICATED"));
    expect(unknown.toJSON()).toEqual(wrong.toJSON());
  });

  it("never shows the password hash", async () => {
    const user = await signUp(account({ email: "hash@example.com" }));
    expect(user.passwordHash).toBeTruthy();
    expect(JSON.stringify(publicProfile(user))).not.toContain(user.passwordHash);
  });

  it("updates only the fields given, for only that user", async () => {
    const [user, other] = [await makeUser({ budget: 300 }), await makeUser({ budget: 300 })];
    expect(await updateProfile(user.id, profileUpdateSchema.parse({ diet: "jain" }))).toMatchObject({ diet: "jain", budget: 300 });
    const [untouched] = await db.select().from(schema.users).where(eq(schema.users.id, other.id));
    expect(untouched.diet).toBe("nonveg");
    await expect(updateProfile(user.id, {})).rejects.toEqual(code("INVALID_INPUT"));
  });

  it("drops fields a user may not set", () => {
    expect(profileUpdateSchema.parse({ budget: 100, id: "usr_x", email: "a@b.co", passwordHash: "x" })).toEqual({ budget: 100 });
  });
});

describe("sessions and tokens", () => {
  it("stores only a hash of each token", async () => {
    const user = await makeUser();
    const { token } = await issueToken(user.id, "mcp");
    const rows = await db.select().from(schema.accessTokens).where(eq(schema.accessTokens.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect((await userFromToken(token))?.id).toBe(user.id);
  });

  it("refuses an expired or made-up token", async () => {
    const user = await makeUser();
    const { token } = await issueToken(user.id, "session");
    await db.update(schema.accessTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.accessTokens.userId, user.id));
    expect(await userFromToken(token)).toBeNull();
    expect(await userFromToken("twg_made_up")).toBeNull();
  });

  it("starts and ends a browser session", async () => {
    const user = await makeUser();
    await startSession(user.id);
    const [token] = jar.values();
    expect((await currentUser())?.id).toBe(user.id);
    await endSession();
    expect(await currentUser()).toBeNull();
    // Logging out also kills the token itself, so a copied cookie stops working.
    expect(await userFromToken(token)).toBeNull();
  });

  it("reads bearer tokens, and prefers one over the cookie", async () => {
    const request = (value?: string) => new Request("http://test", { headers: value ? { Authorization: value } : {} });
    expect(bearerToken(request("Bearer abc"))).toBe("abc");
    expect(bearerToken(request("bearer   abc"))).toBe("abc");
    expect(bearerToken(request("Basic abc"))).toBeNull();
    expect(bearerToken(request())).toBeNull();

    const [cookieUser, tokenUser] = [await makeUser(), await makeUser()];
    await startSession(cookieUser.id);
    const { token } = await issueToken(tokenUser.id, "mcp");
    expect((await requireUser(request())).id).toBe(cookieUser.id);
    expect((await requireUser(request(`Bearer ${token}`))).id).toBe(tokenUser.id);
    // A bad token is refused. It must not fall back to the cookie.
    await expect(requireUser(request("Bearer wrong"))).rejects.toEqual(code("UNAUTHENTICATED"));
  });
});

describe("rate limits", () => {
  it("allows the limit, then refuses, counting each key apart", async () => {
    for (let i = 0; i < 3; i++) await rateLimit("a", 3, 60);
    await expect(rateLimit("a", 3, 60)).rejects.toEqual(code("RATE_LIMITED"));
    await expect(rateLimit("b", 3, 60)).resolves.toBeUndefined();
  });

  it("starts again when the window has passed", async () => {
    await rateLimit("window", 1, 60);
    await expect(rateLimit("window", 1, 60)).rejects.toEqual(code("RATE_LIMITED"));
    await db.update(schema.rateLimits).set({ windowStart: new Date(Date.now() - 61_000) }).where(eq(schema.rateLimits.key, "window"));
    await expect(rateLimit("window", 1, 60)).resolves.toBeUndefined();
    await expect(rateLimit("window", 1, 60)).rejects.toEqual(code("RATE_LIMITED"));
  });

  it("counts simultaneous calls one by one", async () => {
    const calls = await Promise.allSettled(Array.from({ length: 6 }, () => rateLimit("burst", 4, 60)));
    expect(calls.filter((call) => call.status === "fulfilled")).toHaveLength(4);
  });

  it("uses the first forwarded address", () => {
    const from = (value?: string) => clientIp(new Request("http://test", { headers: value ? { "x-forwarded-for": value } : {} }));
    expect(from("1.2.3.4, 10.0.0.1")).toBe("1.2.3.4");
    expect(from()).toBe("unknown");
  });
});
