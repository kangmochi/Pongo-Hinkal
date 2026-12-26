import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { getAdapter } from "@/lib/hinkal";

export async function GET() {
  return handle(async () =>
    NextResponse.json({ ok: true, service: "pongo-web", hinkalAdapter: getAdapter().kind, time: new Date().toISOString() }),
  );
}
