import { NextResponse } from "next/server";
import { handle, parseBody } from "@/lib/http";
import { createProgramSchema } from "@/lib/validation";
import { createProgram, listPrograms } from "@/lib/services";

export async function GET(req: Request) {
  return handle(async () => {
    const status = new URL(req.url).searchParams.get("status") ?? undefined;
    return NextResponse.json({ programs: await listPrograms({ status }) });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const input = await parseBody(req, createProgramSchema);
    const program = await createProgram(input);
    return NextResponse.json({ program }, { status: 201 });
  });
}
