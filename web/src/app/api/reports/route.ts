import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { enforceRateLimit, parsePagination } from "@/lib/ratelimit";
import { listReports } from "@/lib/services";
import { sessionFromRequest } from "@/lib/auth";

export async function GET(req: Request) {
  return handle(async () => {
    enforceRateLimit(req, "reports:list", 120);
    const sp = new URL(req.url).searchParams;
    const session = await sessionFromRequest(req);
    const { limit, cursor } = parsePagination(req.url);
    const { reports, nextCursor } = await listReports(
      { programId: sp.get("programId") ?? undefined, status: sp.get("status") ?? undefined, limit, cursor },
      session,
    );
    return NextResponse.json({ reports, nextCursor });
  });
}
