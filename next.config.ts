import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pg and PGlite load files at run time, so they must not be bundled.
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" }, // no other site can put ours in a frame and trick people into clicking
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
  ],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
