import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit, parsePagination } from "@/lib/ratelimit";
import { createReportSchema } from "@/lib/validation";
import { listReports, submitReport } from "@/lib/services";
import { requireSession, sessionFromRequest } from "@/lib/auth";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    enforceRateLimit(req, "reports:list", 120);
    const { id } = await ctx.params;
    const session = await sessionFromRequest(req);
    const { limit, cursor } = parsePagination(req.url);
    const { reports, nextCursor } = await listReports({ programId: id, limit, cursor }, session);
    return NextResponse.json({ reports, nextCursor });
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    enforceRateLimit(req, "reports:write", 30);
    const { id } = await ctx.params;
    const session = await requireSession(req);
    const input = await parseBody(req, createReportSchema);
    const report = await submitReport(id, input, session);
    return NextResponse.json({ report }, { status: 201 });
  });
}
