import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { getProgram } from "@/lib/services";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    return NextResponse.json({ program: await getProgram(id) });
  });
}
