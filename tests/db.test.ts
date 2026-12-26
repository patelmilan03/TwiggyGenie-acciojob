import { Client } from "pg";
import { afterEach, expect, it, vi } from "vitest";
import { createPool } from "@/lib/db";

afterEach(() => vi.restoreAllMocks());

it.each([
  ["?sslmode=require&channel_binding=require", "?sslmode=verify-full&channel_binding=require"],
  ["?channel_binding=require&sslmode=require", "?channel_binding=require&sslmode=verify-full"],
  ["?sslmode=disable", "?sslmode=disable"],
  ["", ""],
])("checks certificates fully and without a warning for %s", (given, used) => {
  const warn = vi.spyOn(process, "emitWarning").mockImplementation(() => {});
  const pool = createPool(`postgres://user:secret@db.test/app${given}`);
  expect(pool.options.connectionString).toBe(`postgres://user:secret@db.test/app${used}`);
  // The warning comes when a client reads the address.
  new Client(pool.options);
  expect(warn).not.toHaveBeenCalled();
});
