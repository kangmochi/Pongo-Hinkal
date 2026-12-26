import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { activateProgramSchema } from "@/lib/validation";
import { activateProgram } from "@/lib/services";
import { requireSession } from "@/lib/auth";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    enforceRateLimit(req, "programs:write", 30);
    const { id } = await ctx.params;
    const session = await requireSession(req);
    const input = await parseBody(req, activateProgramSchema);
    const program = await activateProgram(id, input.fundingTxHash, session);
    return NextResponse.json({ program });
  });
}
