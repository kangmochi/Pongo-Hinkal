import { tooManyRequests } from "./errors";

type Bucket = { count: number; resetAt: number };
const store = globalThis as unknown as { __pongoBuckets?: Map<string, Bucket> };
const buckets = (store.__pongoBuckets ??= new Map<string, Bucket>());

/**
 * Client IP. Forwarding headers are only trusted when TRUST_PROXY=1 (set behind a trusted
 * reverse proxy / platform edge such as Vercel). Without it every caller shares the "local"
 * bucket, which is deliberately conservative instead of trusting spoofable headers.
 */
function clientIp(req: Request): string {
  if (process.env.TRUST_PROXY === "1") {
    const real = req.headers.get("x-real-ip");
    if (real) return real.trim();
    const fwd = req.headers.get("x-forwarded-for");
    if (fwd) return fwd.split(",")[0].trim();
  }
  return "local";
}

/**
 * Fixed-window in-memory rate limiter (per IP + route scope).
 * Per-instance only; pair with an edge/WAF limiter for multi-instance serverless deployments.
 */
export function parseRateLimit(raw: string | undefined, fallback = 120): number {
  const v = (raw ?? "").trim();
  if (v === "") return fallback;
  if (!/^[0-9]+$/.test(v)) return fallback;
  const n = Number(v);
  return n >= 1 && n <= 100000 ? n : fallback;
}

export function enforceRateLimit(req: Request, scope: string, limitOverride?: number): void {
  if (process.env.RATE_LIMIT_DISABLED === "1") return;
  const limit = limitOverride ?? parseRateLimit(process.env.RATE_LIMIT_PER_MIN);
  const windowMs = 60_000;
  const key = `${scope}:${clientIp(req)}`;
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }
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

/** Shared pagination parsing: limit clamped to 1..100 (default 50), cursor = id of the last item seen. */
export function parsePagination(url: string): { limit: number; cursor: string | null } {
  const sp = new URL(url).searchParams;
  const raw = Number(sp.get("limit") ?? 50);
  const limit = Number.isFinite(raw) ? Math.min(100, Math.max(1, Math.floor(raw))) : 50;
  return { limit, cursor: sp.get("cursor") };
}
