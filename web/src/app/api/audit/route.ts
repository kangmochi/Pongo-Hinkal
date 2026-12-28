import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { auditSchema } from "@/lib/validation";
import { auditVerify } from "@/lib/services";

export const maxDuration = 60;

/** POST /api/audit { viewingKey } — key travels in the body, never in a URL/query string. */
export async function POST(req: Request) {
  return handle(async () => {
    enforceRateLimit(req, "audit", 30);
    const { viewingKey } = await parseBody(req, auditSchema);
    return NextResponse.json(await auditVerify(viewingKey));
  });
}
