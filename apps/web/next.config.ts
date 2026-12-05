import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Le paquet partagé `@mb/shared` vit à la racine du monorepo (sources TS).
  transpilePackages: ["@mb/shared"],
  outputFileTracingRoot: path.join(process.cwd(), "../../"),
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
