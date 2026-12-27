import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { resolveItemSchema } from "@/lib/validation";
import { resolvePayoutItem } from "@/lib/services";
import { requireRole } from "@/lib/auth";

/** Staff reconciliation for UNKNOWN payout legs (crash or timeout before a tx hash was persisted). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    enforceRateLimit(req, "payouts:resolve", 30);
    const session = await requireRole(req, "FINANCE", "SECURITY_LEAD");
    const { id } = await ctx.params;
    const input = await parseBody(req, resolveItemSchema);
    return NextResponse.json({ payout: await resolvePayoutItem(id, input, session) });
  });
}
