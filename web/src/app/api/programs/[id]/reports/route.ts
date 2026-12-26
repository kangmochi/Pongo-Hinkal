import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { createReportSchema } from "@/lib/validation";
import { listReports, submitReport } from "@/lib/services";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    return NextResponse.json({ reports: await listReports({ programId: id }) });
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const input = await parseBody(req, createReportSchema);
    const report = await submitReport(id, input);
    return NextResponse.json({ report }, { status: 201 });
  });
}
