/**
 * Strict decimal -> base-unit (wei) parser.
 * Rejects: empty, sign, multiple dots, non-digits, > `decimals` fraction digits, zero.
 * Never truncates precision silently. Returns null when invalid.
 */
export function parseUnitsStrict(human: string, decimals = 18): string | null {
  if (typeof human !== "string") return null;
  const s = human;
  if (!/^[0-9]+(\.[0-9]+)?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  if (whole.length > 60) return null;
  if (frac.length > decimals) return null;
  const scaledFrac = frac.padEnd(decimals, "0");
  const value = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(scaledFrac || "0");
  if (value <= 0n) return null;
  return value.toString();
}

/** True when s is a positive integer string of at most 78 digits (uint256-safe). */
export function isPositiveWeiString(s: string): boolean {
  return /^[1-9][0-9]{0,77}$/.test(s);
}
