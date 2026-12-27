/**
 * Thin wrapper around @hinkal/common 0.4.2.
 *
 * Two quirks of the package that this file works around:
 *  - Its ESM build transitively imports `@coral-xyz/anchor` (CJS) with a named
 *    import, which crashes under plain Node ESM (`does not provide an export
 *    named 'BN'`). Loading the package through its CJS build (`index.cjs` /
 *    `providers/prepareEthersHinkal.cjs`) avoids that. Under a bundler
 *    (Next.js / webpack / esbuild) the ESM build is fine.
 *  - The `exports` map only exposes `./providers/prepareEthersHinkal`; the
 *    other prepare helpers (FromSignature / FromNullifyingKey) live in the
 *    same file, so we require that .cjs by absolute path.
 *  - @hinkal/common bundles its own `ethers`, so signer types are cast.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Signer } from "ethers";

const require = createRequire(import.meta.url);

/** Structural copy of the SDK's HinkalConfig (not exported from the package root). */
export type HinkalConfig = {
  cacheFilePath?: string;
  useFileCache?: boolean;
  disableCaching?: boolean;
  generateProofRemotely?: boolean;
  disableMerkleTreeUpdates?: boolean;
};

type AnyHinkal = any; // SDK class type is generic over connector; keep it loose here.

let helpers: {
  prepareEthersHinkal: (signer: Signer, config?: HinkalConfig) => Promise<AnyHinkal>;
  prepareEthersHinkalFromNullifyingKey: (signer: Signer, key: string, config?: HinkalConfig) => Promise<AnyHinkal>;
  prepareEthersHinkalFromSignature: (signer: Signer, sig: string, config?: HinkalConfig) => Promise<AnyHinkal>;
} | null = null;

function loadHelpers() {
  if (helpers) return helpers;
  const pkgRoot = dirname(require.resolve("@hinkal/common"));
  helpers = require(join(pkgRoot, "providers", "prepareEthersHinkal.cjs"));
  return helpers!;
}

/** Re-exported from the CJS build for the same ESM-interop reason as above. */
export const ExternalActionId: Record<string, string> = require("@hinkal/common").ExternalActionId;

export async function hinkalFromWallet(signer: Signer, cfg: HinkalConfig): Promise<AnyHinkal> {
  return loadHelpers().prepareEthersHinkal(signer, cfg);
}

export async function hinkalReadOnlyFromKey(signer: Signer, nullifyingKey: string, cfg: HinkalConfig): Promise<AnyHinkal> {
  return loadHelpers().prepareEthersHinkalFromNullifyingKey(signer, nullifyingKey, cfg);
}

export { BNB_CHAIN_ID, BNB_RPC, HINKAL_BNB, TOKENS, DEFAULTS, assertBudget, defaultFeeHaircutUsd } from "./config.js";
