import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @hinkal/common & ethers are loaded dynamically on the server (see src/lib/hinkal/sdk.ts)
  serverExternalPackages: ["@hinkal/common", "ethers"],
};

export default nextConfig;
