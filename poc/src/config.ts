/**
 * Shared config for the Pongo Hinkal POC.
 * Everything chain-related is BNB Smart Chain mainnet (chainId 56).
 */
import "dotenv/config";

export const BNB_CHAIN_ID = 56;
export const BNB_RPC = process.env.BNB_RPC_URL || "https://bsc-dataseed.bnbchain.org";

/** Common BSC mainnet tokens used for bounty budgets. */
export const TOKENS = {
  USDT: "0x55d398326f99059fF775485246999027B3197955", // BSC-USD (18 decimals)
  USDC: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", // BSC-USD (18 decimals)
  WBNB: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
  NATIVE: "0x0000000000000000000000000000000000000000",
} as const;

/** Hinkal deployment on BNB mainnet, read from @hinkal/common deploy-data-bnbMainnet. */
export const HINKAL_BNB = {
  hinkal: "0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4",
  hinkalHelper: "0x22EC8949E47795E01A8e42D60f7681075071fD95",
  hinkalWrapper: "0x0fAb8C78cC588D2dc2B96971685747FC980c08fb",
  emporium: "0x0AEcD18E04FB5263155476059fDcAA41a8efF0F9",
  hinkalWallet: "0xb34e79F356aBd059DF1B1ef0A136Db65f6659e49",
  receiveVaultFactory: "0xB2445b1f2fB462F4cF4EAdb90584ce19DBB0acfd",
} as const;

function parseMaxUsd(raw: string | undefined): number {
  const v = (raw ?? "5").trim();
  const n = Number(v);
  // fail closed: an unparseable or non-positive cap must never silently disable the guard
  if (v === "" || !Number.isFinite(n) || n <= 0) throw new Error(`Invalid POC_MAX_USD=${JSON.stringify(raw)} (must be a finite positive number)`);
  return n;
}

function parsePositive(raw: string | undefined, fallback: string, name: string): number {
  const v = (raw ?? fallback).trim();
  const n = Number(v);
  if (v === "" || !Number.isFinite(n) || n <= 0) throw new Error(`Invalid ${name}=${JSON.stringify(raw)} (must be a finite positive number)`);
  return n;
}

export const DEFAULTS = {
  cacheFile: process.env.HINKAL_CACHE_FILE || ".hinkal-cache.json",
  /** Max total budget per POC run, in USD. Anything above this is refused by the guard. */
  maxUsd: parseMaxUsd(process.env.POC_MAX_USD),
  /** Conservative BNB price used to convert the gas/fee haircut to USD. */
  bnbUsd: parsePositive(process.env.POC_BNB_USD, "700", "POC_BNB_USD"),
  /** Max gas+fee allowance per POC run in BNB; the USD haircut is derived from this, not hardcoded. */
  maxGasBnb: parsePositive(process.env.POC_MAX_GAS_BNB, "0.002", "POC_MAX_GAS_BNB"),
};

/** Worst-case fee haircut in USD = max gas allowance * conservative BNB price. */
export function defaultFeeHaircutUsd(): number {
  return DEFAULTS.maxGasBnb * DEFAULTS.bnbUsd;
}

/**
 * Guard so a live POC can never move more than POC_MAX_USD.
 * Pass the SUM of every leg (all token legs + a gas/fee haircut), not a single leg.
 */
export function assertBudget(totalUsd: number, feeHaircutUsd = defaultFeeHaircutUsd()): void {
  if (!Number.isFinite(totalUsd) || totalUsd <= 0) throw new Error(`Bad POC amount: ${totalUsd}`);
  if (!Number.isFinite(feeHaircutUsd) || feeHaircutUsd < 0) throw new Error(`Bad fee haircut: ${feeHaircutUsd}`);
  const total = totalUsd + feeHaircutUsd;
  if (total > DEFAULTS.maxUsd) {
    throw new Error(`Refusing ${total} USD (legs ${totalUsd} + fee haircut ${feeHaircutUsd}): above POC_MAX_USD=${DEFAULTS.maxUsd}`);
  }
}
