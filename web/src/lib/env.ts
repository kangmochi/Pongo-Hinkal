/** Central environment parsing (fail-closed). Every mode/demo/config check must go through here. */
export type PongoMode = "demo" | "production";

export function parsePongoMode(raw: string | undefined = process.env.PONGO_MODE): PongoMode {
  const v = (raw ?? "").trim();
  if (v === "" || v === "demo") return "demo";
  if (v === "production") return "production";
  throw new Error(`Invalid PONGO_MODE=${JSON.stringify(raw)}: must be unset, "demo" or "production"`);
}

export function isProductionMode(): boolean {
  return parsePongoMode() === "production";
}

/** Demo login is allowed only when explicitly opted in AND not in production mode. */
export function isDemoEnabled(): boolean {
  return parsePongoMode() !== "production" && process.env.PONGO_DEMO_MODE === "1";
}

export function parseConfirmationsRequired(raw: string | undefined = process.env.CONFIRMATIONS_REQUIRED): number {
  const v = (raw ?? "2").trim();
  if (!/^[0-9]+$/.test(v)) throw new Error(`Invalid CONFIRMATIONS_REQUIRED=${JSON.stringify(raw)}: must be a positive integer`);
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1 || n > 64) throw new Error(`Invalid CONFIRMATIONS_REQUIRED=${JSON.stringify(raw)}: must be between 1 and 64`);
  return n;
}
