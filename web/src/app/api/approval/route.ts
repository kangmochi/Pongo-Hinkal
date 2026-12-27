import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { getApprovalTrail } from "@/lib/services";
import { requireRole } from "@/lib/auth";

/** Staff-only approval trail verification: hash-chain validity, external anchor match, recent entries. */
export async function GET(req: Request) {
  return handle(async () => {
    enforceRateLimit(req, "approval:read", 60);
    const session = await requireRole(req, "FINANCE", "SECURITY_LEAD");
    const limit = Math.min(500, Math.max(0, Number(new URL(req.url).searchParams.get("limit") ?? 50)));
    return NextResponse.json({ trail: await getApprovalTrail(limit, session) });
  });
}
