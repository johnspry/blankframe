import { withAui } from "@assistant-ui/next";
import type { NextConfig } from "next";

// The AI docs endpoints read these files at request time, so they need to ship with the routes.
const AI_DOCS_FILES = [
  "./docs/**/*.md",
  "./examples/**/*.ts",
  "./mocks/**/*.ts",
  "./packages/sdk/**/*",
  "./packages/blocks/**/*",
];

const nextConfig: NextConfig = {
  // The landing page moved to the home page; the app moved to /demo.
  async redirects() {
    return [{ source: "/welcome", destination: "/", permanent: true }];
  },
  outputFileTracingIncludes: {
    "/api/docs/*": AI_DOCS_FILES,
    "/api/mcp": AI_DOCS_FILES,
    "/llms-full.txt": AI_DOCS_FILES,
  },
};

export default withAui(nextConfig);
