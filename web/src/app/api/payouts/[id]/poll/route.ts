import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { pollPayout } from "@/lib/services";

/** Polling live tracker: panggil checkSendTransactionStatus(scheduleId) lewat adapter. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    return NextResponse.json({ payout: await pollPayout(id) });
  });
}
