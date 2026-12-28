import { assertDurableDatabaseUrl, assertProductionChainId, isProductionMode, parseHinkalAdapter } from "../env";
import { MockHinkalAdapter } from "./mock";
import { SdkHinkalAdapter } from "./sdk";
import type { HinkalAdapter } from "./types";

export type * from "./types";

let cached: HinkalAdapter | null = null;
let injectedForTest = false;

export { isProductionMode } from "../env";

export function getAdapter(): HinkalAdapter {
  // Revalidate all configuration invariants on EVERY access, including when an adapter is cached (P-03).
  const production = isProductionMode();
  const adapterKind = parseHinkalAdapter();

  if (production && process.env.PONGO_DEMO_MODE === "1") {
    throw new Error("PONGO_DEMO_MODE must be off in PONGO_MODE=production");
  }
  if (production && adapterKind !== "sdk") {
    throw new Error("PONGO_MODE=production requires HINKAL_ADAPTER=sdk; mock adapter is refused in production");
  }
  if (adapterKind === "sdk" && !production) {
    throw new Error("HINKAL_ADAPTER=sdk requires explicit PONGO_MODE=production");
  }
  if (production) {
    assertProductionChainId();
    assertDurableDatabaseUrl();
  }

  if (cached) {
    if (cached.kind !== adapterKind) {
      if (injectedForTest) {
        throw new Error(`Injected adapter kind "${cached.kind}" does not match configured HINKAL_ADAPTER="${adapterKind}"`);
      }
      cached = null;
    } else {
      return cached;
    }
  }

  cached = adapterKind === "sdk" ? new SdkHinkalAdapter() : new MockHinkalAdapter();
  return cached;
}

/** For tests: inject an adapter, then reset with setAdapter(null). */
export function setAdapter(a: HinkalAdapter | null): void {
  cached = a;
  injectedForTest = a !== null;
}
