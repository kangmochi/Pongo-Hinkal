import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { getPayout } from "@/lib/services";
import { sessionFromRequest } from "@/lib/auth";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    enforceRateLimit(req, "payout:detail", 120);
    const { id } = await ctx.params;
    const session = await sessionFromRequest(req);
    return NextResponse.json({ payout: await getPayout(id, session) });
  });
}
