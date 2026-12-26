import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { clearSessionCookie, revokeSession, sessionFromRequest } from "@/lib/auth";

export async function GET(req: Request) {
  return handle(async () => {
    const s = await sessionFromRequest(req);
    return NextResponse.json({ address: s?.address ?? null, role: s?.role ?? null });
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    await revokeSession(req);
    return NextResponse.json({ ok: true }, { headers: { "set-cookie": clearSessionCookie() } });
  });
}
