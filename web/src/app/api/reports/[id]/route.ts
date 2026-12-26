import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { getReport } from "@/lib/services";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    return NextResponse.json({ report: await getReport(id) });
  });
}
