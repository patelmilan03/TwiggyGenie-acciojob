import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "./db";
import { DEMO_LOGIN } from "./demo";
import { ALLERGENS, CITIES, DIETS, parseAllergen, parseCity, parseDiet } from "./domain";
import { CommerceError } from "./errors";
import { hashPassword, verifyPassword } from "./passwords";

export type User = typeof schema.users.$inferSelect;

const dietField = z.string().transform((value, ctx) => {
  const diet = parseDiet(value);
  if (!diet) ctx.addIssue({ code: "custom", message: `Diet must be one of ${DIETS.join(", ")}` });
  return diet ?? z.NEVER;
});

const cityField = z.string().transform((value, ctx) => {
  const city = parseCity(value);
  if (!city) ctx.addIssue({ code: "custom", message: `Twiggy delivers in ${CITIES.join(", ")}` });
  return city ?? z.NEVER;
});

const allergensField = z.array(z.string()).max(20).transform((values, ctx) => {
  const labels = values.flatMap((value) => {
    const mapped = parseAllergen(value);
    if (!mapped) {
      ctx.addIssue({ code: "custom", message: `We can't check for "${value}". Known allergens: ${ALLERGENS.join(", ")}` });
    }
    return mapped ?? [];
  });
  return [...new Set(labels)];
});

const budgetField = z.number().positive().max(100_000).transform(Math.floor).nullable();

export const profileSchema = z.object({
  name: z.string().trim().min(1).max(80),
  diet: dietField,
  allergens: allergensField,
  city: cityField,
  address: z.string().trim().min(5).max(200),
  budget: budgetField,
});

export const profileUpdateSchema = profileSchema.partial();

const emailField = z.string().trim().toLowerCase().pipe(z.email());

export const signupSchema = profileSchema.extend({
  email: emailField,
  password: z.string().min(8).max(200),
  budget: budgetField.default(null),
});

export const loginSchema = z.object({ email: emailField, password: z.string().max(200) });

export const evalProfileSchema = z.object({
  diet: dietField,
  allergens: allergensField.default([]),
  city: cityField.default("Bengaluru"),
  budget: budgetField.default(null),
});

const newId = () => `usr_${randomUUID()}`;

export async function signUp({ password, ...profile }: z.output<typeof signupSchema>): Promise<User> {
  const [user] = await db()
    .insert(schema.users)
    .values({ id: newId(), ...profile, passwordHash: await hashPassword(password) })
    .onConflictDoNothing({ target: schema.users.email })
    .returning();
  if (!user) throw new CommerceError("EMAIL_TAKEN", "An account with this email already exists.");
  return user;
}

export async function logIn({ email, password }: z.output<typeof loginSchema>): Promise<User> {
  const [user] = await db().select().from(schema.users).where(eq(schema.users.email, email));
  // Hash even when the email is unknown, so timing doesn't reveal which emails exist.
  const matches = user?.passwordHash
    ? await verifyPassword(password, user.passwordHash)
    : (await hashPassword(password), false);
  if (!matches) throw new CommerceError("UNAUTHENTICATED", "Wrong email or password.");
  return email === DEMO_LOGIN.email ? createDemoUser() : user;
}

async function createDemoUser(): Promise<User> {
  const { name, diet, allergens, city, address, budget } = DEMO_LOGIN;
  const [user] = await db()
    .insert(schema.users)
    .values({ id: newId(), name, diet, allergens: [...allergens], city, address, budget })
    .returning();
  return user;
}

export async function createEvalUser(profile: z.output<typeof evalProfileSchema>): Promise<User> {
  const [user] = await db()
    .insert(schema.users)
    .values({ id: newId(), name: "Test user", address: `Test address, ${profile.city}`, ...profile })
    .returning();
  return user;
}

export async function updateProfile(userId: string, changes: z.output<typeof profileUpdateSchema>): Promise<User> {
  if (Object.keys(changes).length === 0) throw new CommerceError("INVALID_INPUT", "Nothing to change.");
  const [user] = await db().update(schema.users).set(changes).where(eq(schema.users.id, userId)).returning();
  return user;
}

/** The profile as the browser may see it: no password hash. */
export function publicProfile(user: User) {
  const { id, name, email, diet, allergens, city, address, budget } = user;
  return { id, name, email, diet, allergens, city, address, budget };
}
