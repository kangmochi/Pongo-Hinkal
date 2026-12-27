import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { demoLogin, sessionCookie } from "@/lib/auth";
import { isDemoEnabled } from "@/lib/env";

const schema = z.object({ role: z.enum(["SECURITY_LEAD", "FINANCE"]) });

/** Only reachable when PONGO_DEMO_MODE=1 (explicit local-demo opt-in). */
export async function POST(req: Request) {
  return handle(async () => {
    enforceRateLimit(req, "auth:demo", 20);
    if (!isDemoEnabled()) {
      return NextResponse.json({ error: "demo login is disabled", code: "DEMO_DISABLED" }, { status: 403 });
    }
    const { role } = await parseBody(req, schema);
    const res = await demoLogin(role);
    return NextResponse.json({ address: res.address, role: res.role, expiresAt: res.expiresAt, token: res.token }, { headers: { "set-cookie": sessionCookie(res.token) } });
  });
}
