/** Central environment parsing (fail-closed). Every mode/demo/config check must go through here. */
export type PongoMode = "demo" | "production";
export type AdapterKind = "mock" | "sdk";

export function parsePongoMode(raw: string | undefined = process.env.PONGO_MODE): PongoMode {
  const v = (raw ?? "").trim();
  if (v === "" || v === "demo") return "demo";
  if (v === "production") return "production";
  throw new Error(`Invalid PONGO_MODE=${JSON.stringify(raw)}: must be unset, "demo" or "production"`);
}

export function isProductionMode(): boolean {
  return parsePongoMode() === "production";
}

/**
 * Strict adapter parser (P-03): never silently fall back to mock on typos or unknown values.
 * Only unset/empty (outside production), exact lowercase "mock", or exact lowercase "sdk" are valid.
 */
export function parseHinkalAdapter(raw: string | undefined = process.env.HINKAL_ADAPTER): AdapterKind {
  if (raw === undefined || raw === "") {
    if (isProductionMode()) {
      throw new Error("PONGO_MODE=production requires explicit HINKAL_ADAPTER=sdk");
    }
    return "mock";
  }
  if (raw === "mock") {
    if (isProductionMode()) {
      throw new Error("PONGO_MODE=production refuses HINKAL_ADAPTER=mock");
    }
    return "mock";
  }
  if (raw === "sdk") return "sdk";
  throw new Error(`Invalid HINKAL_ADAPTER=${JSON.stringify(raw)}: must be exact lowercase "mock" or "sdk"`);
}

/** In production / SDK mode, CHAIN_ID must be explicit 56 (BNB Smart Chain mainnet). */
export function assertProductionChainId(raw: string | undefined = process.env.CHAIN_ID): number {
  const v = (raw ?? "").trim();
  if (v !== "56") {
    throw new Error(`Production/SDK requires explicit CHAIN_ID=56 (got ${JSON.stringify(raw)})`);
  }
  return 56;
}

/**
 * Strict JSON-RPC QUANTITY parser for eth_chainId (P-03).
 * Rejects unprefixed numbers ("38"), trailing junk ("0x38junk"), decimals, newlines, and whitespace.
 * Accepts only canonical hex quantity equal to 56 (0x38).
 */
export function parseStrictBscChainIdHex(raw: unknown): number {
  if (typeof raw !== "string" || !/^0x[1-9a-fA-F][0-9a-fA-F]*$/.test(raw)) {
    throw new Error(`Invalid RPC eth_chainId quantity: ${JSON.stringify(raw)}`);
  }
  const n = BigInt(raw);
  if (n !== 56n) {
    throw new Error(`RPC eth_chainId mismatch: expected 56 (0x38), got ${n.toString()} (${raw})`);
  }
  return 56;
}

/** Durable PostgreSQL URL check used by both DB init and SDK adapter. */
export function assertDurableDatabaseUrl(url: string | undefined = process.env.DATABASE_URL): string {
  if (!url) throw new Error("DATABASE_URL is required (see .env.example)");
  if (!/^postgres(ql)?:\/\//i.test(url)) {
    throw new Error("Production/SDK requires a durable PostgreSQL DATABASE_URL (postgres:// or postgresql://)");
  }
  return url;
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
