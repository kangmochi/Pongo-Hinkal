import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { prisma } from "@/lib/db";
import { notFound } from "@/lib/errors";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const payout = await prisma.payout.findUnique({ where: { id } });
    if (!payout) throw notFound("PAYOUT_NOT_FOUND", `payout ${id} not found`);
    return NextResponse.json({ payout });
  });
}
