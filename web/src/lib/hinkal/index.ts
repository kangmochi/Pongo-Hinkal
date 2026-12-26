import { MockHinkalAdapter } from "./mock";
import { SdkHinkalAdapter } from "./sdk";
import type { HinkalAdapter } from "./types";

export type * from "./types";

let cached: HinkalAdapter | null = null;

export function getAdapter(): HinkalAdapter {
  if (cached) return cached;
  cached = process.env.HINKAL_ADAPTER === "sdk" ? new SdkHinkalAdapter() : new MockHinkalAdapter();
  return cached;
}

/** Untuk test: pasang adapter sendiri lalu reset dengan setAdapter(null). */
export function setAdapter(a: HinkalAdapter | null): void {
  cached = a;
}
