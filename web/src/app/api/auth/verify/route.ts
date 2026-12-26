import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, parseBody } from "@/lib/http";
import { enforceRateLimit } from "@/lib/ratelimit";
import { verifyLogin, sessionCookie } from "@/lib/auth";

const schema = z.object({
  address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  nonce: z.string().min(8).max(128),
  signature: z.string().min(10).max(300),
});

export async function POST(req: Request) {
  return handle(async () => {
    enforceRateLimit(req, "auth:verify", 20);
    const { address, nonce, signature } = await parseBody(req, schema);
    const res = await verifyLogin(address, nonce, signature);
    return NextResponse.json({ address: res.address, role: res.role, expiresAt: res.expiresAt, token: res.token }, { headers: { "set-cookie": sessionCookie(res.token) } });
  });
}
