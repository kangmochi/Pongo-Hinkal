import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { resolveActor } from "@/lib/actor";
import { triageActionSchema } from "@/lib/validation";
import { triageReport } from "@/lib/services";

/** PATCH = role-gated triage action (SECURITY_LEAD / FINANCE) + approval_logs. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const actor = resolveActor(req);
    const input = await parseBody(req, triageActionSchema);
    const report = await triageReport(id, input, actor);
    return NextResponse.json({ report });
  });
}
