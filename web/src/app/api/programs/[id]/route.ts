import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { getProgram } from "@/lib/services";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    enforceRateLimit(req, "program:detail", 120);
    const { id } = await ctx.params;
    return NextResponse.json({ program: await getProgram(id) });
  });
}
