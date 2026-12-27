import { NextResponse } from "next/server";
import { AppError, badRequest } from "./errors";
import type { ZodType } from "zod";

const NO_STORE = "private, no-store, max-age=0";

function harden(res: Response): Response {
  res.headers.set("Cache-Control", NO_STORE);
  res.headers.set("X-Content-Type-Options", "nosniff");
  return res;
}

/** Wrap a route handler: AppError -> JSON {error, code}, anything else -> 500. All API responses are no-store. */
export async function handle(fn: () => Promise<NextResponse | Response>): Promise<Response> {
  try {
    return harden(await fn());
  } catch (e) {
    if (e instanceof AppError) {
      return harden(NextResponse.json({ error: e.message, code: e.code }, { status: e.status }));
    }
    console.error("[api] unhandled", e);
    return harden(NextResponse.json({ error: "internal error", code: "INTERNAL" }, { status: 500 }));
  }
}

/** Parse a JSON body with a zod schema; failure -> 400 with a clear message. */
export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw badRequest("BAD_JSON", "body is not valid JSON");
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
    throw badRequest("VALIDATION_ERROR", msg);
  }
  return r.data;
}

export function jsonError(code: string, message: string, status: number): Response {
  return harden(NextResponse.json({ error: message, code }, { status }));
}
