import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { getAdapter } from "@/lib/hinkal";
import { isDemoEnabled, parsePongoMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    const adapter = getAdapter();
    const net = await adapter.checkHealth();
    return NextResponse.json(
      {
        ok: true,
        service: "pongo-web",
        pongoMode: parsePongoMode(),
        hinkalAdapter: adapter.kind,
        chainId: net.chainId,
        chainVerified: net.chainVerified,
        supportedPayoutModes: adapter.supportedPayoutModes(),
        supportedReportModes: adapter.supportedReportModes(),
        demoMode: isDemoEnabled(),
        commitSha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
        time: new Date().toISOString(),
      },
      {
        headers: {
          "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
          "CDN-Cache-Control": "no-store",
          "Vercel-CDN-Cache-Control": "no-store",
        },
      },
    );
  });
}
