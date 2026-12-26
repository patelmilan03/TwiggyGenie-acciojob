import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["{tests,src}/**/*.test.{ts,tsx}"],
    // Every cart change asks for the weather. Only the tests that are about it switch it on, with a stand-in.
    env: { SUGGESTIONS: "off" },
    testTimeout: 30_000,
    hookTimeout: 60_000,
    coverage: {
      provider: "v8",
      // Pages and browser-only components are covered by the production build and the smoke test instead.
      include: ["src/lib/**/*.ts", "src/app/**/route.ts"],
      exclude: ["**/*.test.ts"],
      reporter: ["text", "json-summary", "html"],
      // A little below today's figures, so a change that arrives without tests fails.
      thresholds: { lines: 92, statements: 92, functions: 85, branches: 85 },
    },
  },
});
