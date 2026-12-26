import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "./db";
import { CommerceError } from "./errors";
import type { User } from "./users";

const SESSION_COOKIE = "twiggy_session";
const LIFETIME_DAYS = { session: 14, mcp: 60, eval: 60 } as const;

/** Tokens are long and random, so a fast hash is enough. Only the hash is stored. */
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function issueToken(userId: string, kind: keyof typeof LIFETIME_DAYS) {
  const token = `twg_${randomBytes(32).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + LIFETIME_DAYS[kind] * 86_400_000);
  await db().insert(schema.accessTokens).values({ tokenHash: hashToken(token), userId, kind, expiresAt });
  return { token, expiresAt };
}

export async function userFromToken(token: string): Promise<User | null> {
  const { accessTokens, users } = schema;
  const [row] = await db()
    .select({ user: users })
    .from(accessTokens)
    .innerJoin(users, eq(users.id, accessTokens.userId))
    .where(and(eq(accessTokens.tokenHash, hashToken(token)), gt(accessTokens.expiresAt, new Date())));
  return row?.user ?? null;
}

export function bearerToken(request: Request): string | null {
  return request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;
}

/** The session cookie's value. It also works as a bearer token for /mcp. */
export async function sessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

export async function currentUser(): Promise<User | null> {
  const token = await sessionToken();
  return token ? userFromToken(token) : null;
}

/** For API routes: accepts a bearer token or the session cookie. */
export async function requireUser(request: Request): Promise<User> {
  const token = bearerToken(request) ?? (await sessionToken());
  const user = token ? await userFromToken(token) : null;
  if (!user) throw new CommerceError("UNAUTHENTICATED", "Please log in.");
  return user;
}

export async function startSession(userId: string) {
  const { token, expiresAt } = await issueToken(userId, "session");
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const token = await sessionToken();
  if (token) await db().delete(schema.accessTokens).where(eq(schema.accessTokens.tokenHash, hashToken(token)));
  (await cookies()).delete(SESSION_COOKIE);
}
