import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { createPayoutSchema } from "@/lib/validation";
import { createPayout, listPayouts } from "@/lib/services";
import { requireRole, sessionFromRequest } from "@/lib/auth";

export async function GET(req: Request) {
  return handle(async () => {
    const programId = new URL(req.url).searchParams.get("programId") ?? undefined;
    const session = await sessionFromRequest(req);
    return NextResponse.json({ payouts: await listPayouts({ programId }, session) });
  });
}

/** POST = execute a payout (FINANCE session only). */
export async function POST(req: Request) {
  return handle(async () => {
    enforceRateLimit(req, "payouts:write", 30);
    const session = await requireRole(req, "FINANCE");
    const input = await parseBody(req, createPayoutSchema);
    const payout = await createPayout(input, session);
    return NextResponse.json({ payout }, { status: 201 });
  });
}
