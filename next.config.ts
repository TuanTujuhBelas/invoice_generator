import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  // cacheComponents/partialPrefetching stay off: Next 16.4 schedules Cache Components
  // renders with Node timer internals that workerd lacks, so pages hang (Error 1101).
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

// Exposes wrangler bindings (DB, R2, BROWSER) to `next dev` via getCloudflareContext().
initOpenNextCloudflareForDev();
