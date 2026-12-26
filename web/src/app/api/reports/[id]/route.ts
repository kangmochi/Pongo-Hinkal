import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { getReport } from "@/lib/services";
import { sessionFromRequest } from "@/lib/auth";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const session = await sessionFromRequest(req);
    return NextResponse.json({ report: await getReport(id, session) });
  });
}
