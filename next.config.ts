import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pg and PGlite load files at run time, so they must not be bundled.
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
