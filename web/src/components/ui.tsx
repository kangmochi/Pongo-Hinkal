export function SeverityPill({ value }: { value: string }) {
  const map: Record<string, string> = {
    CRITICAL: "pill-critical",
    HIGH: "pill-high",
    MEDIUM: "pill-medium",
    LOW: "pill-low",
  };
  return <span className={`pill ${map[value] ?? "pill-low"}`}>{value}</span>;
}

export function StatusPill({ value }: { value: string }) {
  const map: Record<string, string> = {
    SUBMITTED: "pill-submitted",
    TRIAGING: "pill-triaging",
    EMBARGOED: "pill-embargoed",
    READY: "pill-ready",
    PAID: "pill-paid",
    REJECTED: "pill-rejected",
    PENDING: "pill-triaging",
    SENT: "pill-medium",
    RECONCILING: "pill-critical",
    PARTIAL: "pill-high",
    UNKNOWN: "pill-critical",
    COMPLETED: "pill-paid",
    FAILED: "pill-critical",
    CREATED: "pill-submitted",
    ACTIVE: "pill-ready",
    PENDING_FUNDING: "pill-triaging",
    PAUSED: "pill-embargoed",
    CLOSED: "pill-rejected",
  };
  return <span className={`pill ${map[value] ?? "pill-low"}`}>{value}</span>;
}

/** wei/base-unit string -> human string with thousands separators. */
export function fmtUnits(raw: string, decimals = 18, maxFrac = 2): string {
  try {
    const v = BigInt(raw);
    const base = 10n ** BigInt(decimals);
    const whole = v / base;
    const frac = v % base;
    const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    if (maxFrac <= 0 || frac === 0n) return wholeStr;
    const fracStr = frac.toString().padStart(decimals, "0").slice(0, maxFrac).replace(/0+$/, "");
    return fracStr ? `${wholeStr}.${fracStr}` : wholeStr;
  } catch {
    return raw;
  }
}

export function shortAddr(a: string | null | undefined, head = 6, tail = 4): string {
  if (!a) return "—";
  return `${a.slice(0, head)}…${a.slice(-tail)}`;
}

export function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return "just now";
  const m = Math.floor(diff / 60_000);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function countdown(ms: number): string {
  if (ms <= 0) return "0s";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${sec}s`;
}

export type ApiError = { error: string; code: string };

export async function apiCall<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  if (!res.ok) {
    const e = (json ?? {}) as Partial<ApiError>;
    throw new Error(e.error ?? `HTTP ${res.status}`);
  }
  return json as T;
}
