import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { issueNonce } from "@/lib/auth";

const schema = z.object({ address: z.string().regex(/^0x[a-fA-F0-9]{40}$/) });

export async function POST(req: Request) {
  return handle(async () => {
    enforceRateLimit(req, "auth:nonce", 20);
    const { address } = await parseBody(req, schema);
    return NextResponse.json(await issueNonce(address));
  });
}
