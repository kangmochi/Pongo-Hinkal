import { MockHinkalAdapter } from "./mock";
import { SdkHinkalAdapter } from "./sdk";
import type { HinkalAdapter } from "./types";

export type * from "./types";

let cached: HinkalAdapter | null = null;

export function isProductionMode(): boolean {
  const mode = (process.env.PONGO_MODE ?? "").trim();
  if (mode === "" || mode === "demo") return false;
  if (mode === "production") return true;
  throw new Error(`Invalid PONGO_MODE=${JSON.stringify(process.env.PONGO_MODE)}: must be unset, "demo" or "production"`);
}

export function getAdapter(): HinkalAdapter {
  if (cached) return cached;
  const kind = process.env.HINKAL_ADAPTER === "sdk" ? "sdk" : "mock";
  // Production mode must never run the mock adapter (audit round 3). Demo/preview deployments stay on mock.
  if (kind === "mock" && isProductionMode()) {
    throw new Error("PONGO_MODE=production requires HINKAL_ADAPTER=sdk; mock adapter is refused in production");
  }
  cached = kind === "sdk" ? new SdkHinkalAdapter() : new MockHinkalAdapter();
  return cached;
}

/** For tests: inject an adapter, then reset with setAdapter(null). */
export function setAdapter(a: HinkalAdapter | null): void {
  cached = a;
}
