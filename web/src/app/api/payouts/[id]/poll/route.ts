import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { pollPayout } from "@/lib/services";
import { requireRole } from "@/lib/auth";

export const maxDuration = 60;

/** Poll tracker (staff only): checks relayer schedule / on-chain receipts and settles item + report status. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    enforceRateLimit(req, "payouts:poll", 30);
    const { id } = await ctx.params;
    const session = await requireRole(req, "FINANCE", "SECURITY_LEAD");
    return NextResponse.json({ payout: await pollPayout(id, session) });
  });
}
