import { NextResponse } from "next/server";
import { AppError, badRequest } from "./errors";
import type { ZodType } from "zod";

/** Wrap a route handler: AppError -> JSON {error, code}, anything else -> 500. */
export async function handle(fn: () => Promise<NextResponse | Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError) {
      return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    }
    console.error("[api] unhandled", e);
    return NextResponse.json({ error: "internal error", code: "INTERNAL" }, { status: 500 });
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
  return NextResponse.json({ error: message, code }, { status });
}
