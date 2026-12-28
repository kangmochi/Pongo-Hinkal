import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { sessionFromRequest } from "@/lib/auth";
import { getProgram } from "@/lib/services";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    enforceRateLimit(req, "program:detail", 120);
    const { id } = await ctx.params;
    const session = await sessionFromRequest(req);
    return NextResponse.json({ program: await getProgram(id, session) });
  });
}
