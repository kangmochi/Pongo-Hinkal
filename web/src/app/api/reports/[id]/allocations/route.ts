import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { setAllocationsSchema } from "@/lib/validation";
import { setAllocations } from "@/lib/services";
import { requireRole } from "@/lib/auth";

/** PUT = SECURITY_LEAD sets the Finder/Triager reward split (bigint-exact sum to the severity tier). */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    enforceRateLimit(req, "reports:triage", 60);
    const { id } = await ctx.params;
    const session = await requireRole(req, "SECURITY_LEAD");
    const input = await parseBody(req, setAllocationsSchema);
    const allocations = await setAllocations(id, input, session);
    return NextResponse.json({ allocations });
  });
}
