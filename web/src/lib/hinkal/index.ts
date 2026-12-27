import { isProductionMode } from "../env";
import { MockHinkalAdapter } from "./mock";
import { SdkHinkalAdapter } from "./sdk";
import type { HinkalAdapter } from "./types";

export type * from "./types";

let cached: HinkalAdapter | null = null;

export { isProductionMode } from "../env";

export function getAdapter(): HinkalAdapter {
  // Revalidate environment on every access, including when an adapter instance is cached.
  const production = isProductionMode();
  if (production && process.env.PONGO_DEMO_MODE === "1") throw new Error("PONGO_DEMO_MODE must be off in PONGO_MODE=production");
  const adapterKind = process.env.HINKAL_ADAPTER === "sdk" ? "sdk" : "mock";
  if (production && adapterKind === "mock") throw new Error("PONGO_MODE=production requires HINKAL_ADAPTER=sdk; mock adapter is refused in production");
  if (cached) return cached;
  const kind = adapterKind;
  if (production && process.env.PONGO_DEMO_MODE === "1") throw new Error("PONGO_DEMO_MODE must be off in PONGO_MODE=production");
  if (production && process.env.CHAIN_ID && Number(process.env.CHAIN_ID) !== 56) throw new Error("production requires CHAIN_ID=56");
  cached = kind === "sdk" ? new SdkHinkalAdapter() : new MockHinkalAdapter();
  return cached;
}

/** For tests: inject an adapter, then reset with setAdapter(null). */
export function setAdapter(a: HinkalAdapter | null): void {
  cached = a;
}
