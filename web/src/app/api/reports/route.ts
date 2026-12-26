import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { listReports } from "@/lib/services";
import { sessionFromRequest } from "@/lib/auth";

export async function GET(req: Request) {
  return handle(async () => {
    const sp = new URL(req.url).searchParams;
    const session = await sessionFromRequest(req);
    const reports = await listReports({ programId: sp.get("programId") ?? undefined, status: sp.get("status") ?? undefined }, session);
    return NextResponse.json({ reports });
  });
}
