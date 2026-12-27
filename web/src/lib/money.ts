const UINT256_MAX = (1n << 256n) - 1n;

/**
 * Strict decimal -> base-unit (wei) parser.
 * Rejects: empty, sign, multiple dots, non-digits, > `decimals` fraction digits, zero,
 * and values above uint256 max. Never truncates precision silently. Returns null when invalid.
 */
export function parseUnitsStrict(human: string, decimals = 18): string | null {
  if (typeof human !== "string") return null;
  if (!/^[0-9]+(\.[0-9]+)?$/.test(human)) return null;
  const [whole, frac = ""] = human.split(".");
  if (whole.length > 78) return null;
  if (frac.length > decimals) return null;
  const scaledFrac = frac.padEnd(decimals, "0");
  const value = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(scaledFrac || "0");
  if (value <= 0n || value > UINT256_MAX) return null;
  return value.toString();
}

/** True when s is a positive integer string that fits uint256 (max 78 digits and <= 2^256-1). */
export function isPositiveWeiString(s: string): boolean {
  if (!/^[1-9][0-9]{0,77}$/.test(s)) return false;
  return BigInt(s) <= UINT256_MAX;
}

export { UINT256_MAX };
