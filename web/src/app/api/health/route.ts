import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { getAdapter } from "@/lib/hinkal";
import { isDemoEnabled, parsePongoMode } from "@/lib/env";

export async function GET() {
  return handle(async () => {
    const adapter = getAdapter();
    return NextResponse.json({
      ok: true,
      service: "pongo-web",
      pongoMode: parsePongoMode(),
      hinkalAdapter: adapter.kind,
      chainId: 56,
      demoMode: isDemoEnabled(),
      time: new Date().toISOString(),
    });
  });
}
