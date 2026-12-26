import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { createReportSchema } from "@/lib/validation";
import { listReports, submitReport } from "@/lib/services";
import { requireSession, sessionFromRequest } from "@/lib/auth";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const session = await sessionFromRequest(req);
    return NextResponse.json({ reports: await listReports({ programId: id }, session) });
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
