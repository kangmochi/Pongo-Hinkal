import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { createProgramSchema } from "@/lib/validation";
import { createProgram, listPrograms } from "@/lib/services";
import { requireSession } from "@/lib/auth";

export async function GET(req: Request) {
  return handle(async () => {
    enforceRateLimit(req, "programs:list", 120);
    const status = new URL(req.url).searchParams.get("status") ?? undefined;
    return NextResponse.json({ programs: await listPrograms({ status }) });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    enforceRateLimit(req, "programs:write", 30);
    const session = await requireSession(req);
    const input = await parseBody(req, createProgramSchema);
    const program = await createProgram(input, session);
    return NextResponse.json({ program }, { status: 201 });
  });
}
