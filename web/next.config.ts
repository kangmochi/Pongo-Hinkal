import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @hinkal/common & ethers dimuat dinamis di server (lihat src/lib/hinkal/sdk.ts)
  serverExternalPackages: ["@hinkal/common", "ethers"],
};

export default nextConfig;
