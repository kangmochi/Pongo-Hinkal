import type { NextConfig } from "next";

/**
 * Security headers (audit F-13). CSP keeps Next's inline bootstrap working via
 * 'unsafe-inline' for scripts/styles; tighten with nonces when the app moves to a
 * custom server/CDN that supports them.
 */
const securityHeaders = [
  { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // @hinkal/common & ethers are loaded as external Node CJS packages on the server (see src/lib/hinkal/sdk.ts)
  serverExternalPackages: ["@hinkal/common", "@hinkal/common/providers/prepareEthersHinkal", "ethers"],
  outputFileTracingIncludes: {
    "/api/**": ["./node_modules/@hinkal/common/**/*"],
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
