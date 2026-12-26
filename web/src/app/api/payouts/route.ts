import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { resolveActor } from "@/lib/actor";
import { createPayoutSchema } from "@/lib/validation";
import { createPayout, listPayouts } from "@/lib/services";

export async function GET(req: Request) {
  return handle(async () => {
    const programId = new URL(req.url).searchParams.get("programId") ?? undefined;
    return NextResponse.json({ payouts: await listPayouts({ programId }) });
  });
}

/** POST = execute a payout (FINANCE only). Mode A -> PENDING + scheduleId; Mode B -> COMPLETED + txHash. */
export async function POST(req: Request) {
  return handle(async () => {
    const actor = resolveActor(req);
    const input = await parseBody(req, createPayoutSchema);
    const payout = await createPayout(input, actor);
    return NextResponse.json({ payout }, { status: 201 });
  });
}
