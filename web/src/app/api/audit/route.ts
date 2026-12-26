import { NextResponse } from "next/server";
import { badRequest } from "@/lib/errors";
import { handle } from "@/lib/http";
import { auditSummary } from "@/lib/services";
import { viewingKeySchema } from "@/lib/validation";

/** GET /api/audit?viewingKey=0x... - selective disclosure read-only. */
export async function GET(req: Request) {
  return handle(async () => {
    const key = new URL(req.url).searchParams.get("viewingKey") ?? "";
    const parsed = viewingKeySchema.safeParse(key);
    if (!parsed.success) throw badRequest("BAD_VIEWING_KEY", "viewingKey must be 0x + 64 hex chars");
    return NextResponse.json(await auditSummary(parsed.data));
  });
}
