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
        demoMode: isDemoEnabled(),
        commitSha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
        time: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  });
}
