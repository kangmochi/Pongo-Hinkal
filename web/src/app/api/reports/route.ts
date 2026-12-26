import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { listReports } from "@/lib/services";

export async function GET(req: Request) {
  return handle(async () => {
    const sp = new URL(req.url).searchParams;
    const reports = await listReports({
      programId: sp.get("programId") ?? undefined,
      status: sp.get("status") ?? undefined,
    });
    return NextResponse.json({ reports });
  });
}
