import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @hinkal/common & ethers are loaded dynamically on the server (see src/lib/hinkal/sdk.ts)
  serverExternalPackages: ["@hinkal/common", "ethers"],
  // Include pre-seeded SQLite demo database for ephemeral Vercel previews
  outputFileTracingIncludes: {
    "/**": ["./prisma/demo-seed.db"],
  },
};

export default nextConfig;
