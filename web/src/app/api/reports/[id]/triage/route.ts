import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { triageActionSchema } from "@/lib/validation";
import { triageReport } from "@/lib/services";
import { requireRole } from "@/lib/auth";

/** PATCH = role-gated triage action; actor + role come from the signed session, never from headers. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    enforceRateLimit(req, "reports:triage", 60);
    const { id } = await ctx.params;
    const session = await requireRole(req, "SECURITY_LEAD", "FINANCE");
    const input = await parseBody(req, triageActionSchema);
    const report = await triageReport(id, input, session);
    return NextResponse.json({ report });
  });
}
