import { tooManyRequests } from "./errors";

type Bucket = { count: number; resetAt: number };
const store = globalThis as unknown as { __pongoBuckets?: Map<string, Bucket> };
const buckets = (store.__pongoBuckets ??= new Map<string, Bucket>());

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "local";
}

/**
 * Fixed-window in-memory rate limiter (per IP + route scope).
 * Not shared across serverless instances — pair with an edge/WAF limiter in production.
 */
export function enforceRateLimit(req: Request, scope: string, limitOverride?: number): void {
  if (process.env.RATE_LIMIT_DISABLED === "1") return;
  const limit = limitOverride ?? Number(process.env.RATE_LIMIT_PER_MIN || 120);
  const windowMs = 60_000;
  const key = `${scope}:${clientIp(req)}`;
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  b.count += 1;
  if (b.count > limit) {
    throw tooManyRequests("RATE_LIMITED", `rate limit exceeded; retry in ${Math.ceil((b.resetAt - now) / 1000)}s`);
  }
}
