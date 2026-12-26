import { ZodError, type z } from "zod";
import { CommerceError } from "./errors";
import { requireUser } from "./session";
import type { User } from "./users";

const MAX_BODY_BYTES = 20_000;

function errorResponse(error: unknown): Response {
  if (error instanceof CommerceError) return Response.json({ error: error.toJSON() }, { status: error.httpStatus });
  if (error instanceof ZodError) {
    const { path, message } = error.issues[0];
    // Our own messages are full sentences. Zod's need the field's name to make sense.
    const text = path.length > 0 && !message.endsWith(".") ? `${path.join(".")}: ${message}` : message;
    return errorResponse(new CommerceError("INVALID_INPUT", text));
  }
  console.error("Unexpected API error:", error);
  return errorResponse(new CommerceError("INTERNAL", "Something went wrong on our side. Please try again."));
}

type Context<P> = { params: Promise<P> };

/** Turns a function that returns data into a route handler with uniform JSON errors. */
export function route<P = object>(handle: (request: Request, params: P) => Promise<unknown>) {
  return async (request: Request, context: Context<P>) => {
    try {
      const data = await handle(request, await context.params);
      return data instanceof Response ? data : Response.json(data);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** The same, for routes that need a signed-in user. */
export function userRoute<P = object>(handle: (user: User, request: Request, params: P) => Promise<unknown>) {
  return route<P>(async (request, params) => handle(await requireUser(request), request, params));
}

export async function readBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new CommerceError("INVALID_INPUT", "The request is too large.");
  let json: unknown;
  try {
    json = JSON.parse(text || "{}");
  } catch {
    throw new CommerceError("INVALID_INPUT", "The request body must be JSON.");
  }
  return schema.parse(json);
}
