/**
 * Pure evaluation of on-chain evidence (audit rounds 3–9 / P-01 hardened).
 * - Funding: the program owner must have shielded at least the allocated budget, in the
 *   program token, into a Hinkal contract on the same chain, from the owner/treasury wallet.
 * - Settlement (mode-specific, fail-closed against crafted receipts):
 *   * PRIVATE_SEND_BATCH (Mode A): tx MUST target a canonical Hinkal contract (`receipt.to`
 *     in HINKAL_BSC_ADDRESSES), satisfy any configured relayer allowlist (`allowedRelayers`),
 *     and contain an ERC-20 Transfer log originating FROM a canonical Hinkal contract
 *     (`t.from` in HINKAL_BSC_ADDRESSES) to the exact `item.recipientAddress` in `tokenAddress`
 *     within bounded relayer fee tolerance (`minNet <= got <= gross`).
 *   * DEPOSIT_FOR_OTHER (Mode B2): tx MUST come from `treasuryAddress`, target a canonical
 *     Hinkal contract, emit an exact ERC-20 Transfer from treasury into Hinkal for `item.amount`,
 *     AND carry a verified `recipientBindingHash` matching `sha256(item.recipientInfoRaw)`.
 *   * PRIVATE_TRANSFER (Mode B1): shielded-to-shielded transfers emit no public recipient or
 *     amount in ERC-20 logs; settlement is REFUSED (`MISMATCH`) unless an explicit verified
 *     `privateCreditProof` binds `(recipientInfoRaw, token, amount, hinkalLogIndex)`.
 */
import { createHash } from "node:crypto";

export type TransferLog = { token: string; from: string; to: string; amount: string; logIndex: number };

export type FundingEvidence = {
  found: boolean;
  success: boolean;
  confirmations: number;
  chainId: number | null;
  from: string | null;
  to: string | null;
  transfers: TransferLog[];
  /** addresses that emitted logs in the tx (proves contract interaction, not just a plain transfer) */
  logEmitters: string[];
};

export const HINKAL_BSC_ADDRESSES = new Set([
  "0x7cb60446d7635c68edf1c568cac74a1f98c1cfa4",
  "0x22ec8949e47795e01a8e42d60f7681075071fd95",
  "0x0fab8c78cc588d2dc2b96971685747fc980c08fb",
]);
export const NATIVE_TOKEN = "0x0000000000000000000000000000000000000000";
export const BSC_CHAIN_ID = 56;
/** Default max relayer fee tolerance on Mode A withdrawals (500 bps = 5%). */
export const DEFAULT_MODE_A_FEE_TOLERANCE_BPS = 500;

export function hashRecipientInfo(recipientInfoRaw: string): string {
  return createHash("sha256").update(recipientInfoRaw).digest("hex");
}

export type FundingRequirements = {
  ownerWallet: string;
  treasuryAddress: string | null;
  tokenAddress: string;
  minAmount: string;
  chainId: number;
  requiredConfirmations: number;
};

export function evaluateFundingEvidence(ev: FundingEvidence, req: FundingRequirements): { ok: boolean; reason?: string } {
  if (!ev.found) return { ok: false, reason: "funding transaction not found on chain" };
  if (!ev.success) return { ok: false, reason: "funding transaction reverted" };
  if (ev.chainId !== req.chainId) return { ok: false, reason: `funding transaction chain ${ev.chainId} is not ${req.chainId}` };
  if (ev.confirmations < req.requiredConfirmations) return { ok: false, reason: `funding transaction has ${ev.confirmations} confirmations, needs ${req.requiredConfirmations}` };
  if (!ev.from || ev.from.toLowerCase() !== req.ownerWallet.toLowerCase()) return { ok: false, reason: "funding transaction sender is not the program owner wallet" };
  if (req.treasuryAddress && ev.from.toLowerCase() !== req.treasuryAddress.toLowerCase()) {
    return { ok: false, reason: "program owner wallet is not the configured payout treasury wallet" };
  }
  if (!/^[1-9][0-9]{0,77}$/.test(req.minAmount) || BigInt(req.minAmount) <= 0n) return { ok: false, reason: "invalid required funding amount" };
  const token = req.tokenAddress.toLowerCase();
  const matching = ev.transfers.filter(
    (t) =>
      t.token.toLowerCase() === token &&
      t.from.toLowerCase() === req.ownerWallet.toLowerCase() &&
      HINKAL_BSC_ADDRESSES.has(t.to.toLowerCase()) &&
      /^[0-9]+$/.test(t.amount) &&
      BigInt(t.amount) > 0n,
  );
  const total = matching.reduce((acc, t) => acc + BigInt(t.amount), 0n);
  if (total < BigInt(req.minAmount)) {
    return { ok: false, reason: `funding transfers into Hinkal total ${total}, below allocated budget ${req.minAmount} in token ${req.tokenAddress}` };
  }
  const touchedHinkalContract =
    (ev.to ? HINKAL_BSC_ADDRESSES.has(ev.to.toLowerCase()) : false) ||
    ev.logEmitters.some((a) => HINKAL_BSC_ADDRESSES.has(a.toLowerCase()));
  if (!touchedHinkalContract) {
    return { ok: false, reason: "funding tx does not call or emit logs from a Hinkal contract (plain transfer is not a shield)" };
  }
  return { ok: true };
}

export type SettlementMode = "PRIVATE_SEND_BATCH" | "PRIVATE_TRANSFER" | "DEPOSIT_FOR_OTHER";
export type SettlementItem = { recipientAddress: string | null; amount: string; recipientInfoRaw: string | null };
export type PrivateCreditProof = {
  recipientBindingHash: string;
  token: string;
  amount: string;
  logIndex: number;
};
export type SettlementReceipt = {
  found: boolean;
  success: boolean;
  confirmations: number;
  chainId: number | null;
  from: string | null;
  to: string | null;
  transfers: TransferLog[];
  logEmitters?: string[];
  hinkalLogIndex?: number | null;
  /** Cryptographic hash of recipientInfoRaw proven by depositForOther commitment/calldata (Mode B2). */
  recipientBindingHash?: string | null;
  /** Verified recipient-bound shielded credit proof (required for Mode B1 PRIVATE_TRANSFER). */
  privateCreditProof?: PrivateCreditProof | null;
};
export type SettlementVerdict = "SETTLED" | "PENDING" | "REVERTED" | "MISMATCH" | "NOT_FOUND";

export type SettlementContext = {
  tokenAddress: string;
  treasuryAddress: string | null;
  requiredConfirmations: number;
  chainId: number;
  mode?: SettlementMode;
  maxRelayerFeeBps?: number;
  /** Optional explicit Mode A relayer sender allowlist (lowercase 0x addresses). */
  allowedRelayers?: Set<string> | null;
};

export function evaluateSettlementReceipt(
  item: SettlementItem,
  receipt: SettlementReceipt,
  ctx: SettlementContext,
): { ok: boolean; verdict: SettlementVerdict; reason?: string; logIndex?: number } {
  if (!receipt.found) return { ok: false, verdict: "NOT_FOUND", reason: "receipt not found yet" };
  if (receipt.chainId === null || receipt.chainId !== ctx.chainId) {
    return { ok: false, verdict: "MISMATCH", reason: "receipt chain is missing or does not match payout chain" };
  }
  if (!receipt.from) {
    return { ok: false, verdict: "MISMATCH", reason: "settlement receipt is missing transaction sender" };
  }

  const mode: SettlementMode = ctx.mode ?? (item.recipientAddress ? "PRIVATE_SEND_BATCH" : "DEPOSIT_FOR_OTHER");

  // Sender rules checked BEFORE reverted verdict:
  if (mode === "DEPOSIT_FOR_OTHER") {
    if (ctx.treasuryAddress && receipt.from.toLowerCase() !== ctx.treasuryAddress.toLowerCase()) {
      return { ok: false, verdict: "MISMATCH", reason: "depositForOther sender is not the configured treasury wallet" };
    }
  } else if (mode === "PRIVATE_SEND_BATCH") {
    if (ctx.allowedRelayers && ctx.allowedRelayers.size > 0) {
      const fromLc = receipt.from.toLowerCase();
      const isTreasury = ctx.treasuryAddress ? fromLc === ctx.treasuryAddress.toLowerCase() : false;
      if (!isTreasury && !ctx.allowedRelayers.has(fromLc)) {
        return { ok: false, verdict: "MISMATCH", reason: "Mode A withdrawal sender is not in the configured Hinkal relayer allowlist" };
      }
    }
  }

  if (!receipt.success) {
    if (receipt.confirmations < ctx.requiredConfirmations) {
      return { ok: false, verdict: "PENDING", reason: `reverted tx has only ${receipt.confirmations} confirmations (not final)` };
    }
    return { ok: false, verdict: "REVERTED", reason: "transaction reverted with final confirmations" };
  }
  if (receipt.confirmations < ctx.requiredConfirmations) {
    return { ok: false, verdict: "PENDING", reason: `only ${receipt.confirmations} confirmations` };
  }

  // Every successful settlement MUST directly target a canonical Hinkal contract (blocks attacker multicall spoofing).
  const directHinkalTarget = receipt.to ? HINKAL_BSC_ADDRESSES.has(receipt.to.toLowerCase()) : false;
  if (!directHinkalTarget) {
    return { ok: false, verdict: "MISMATCH", reason: "settlement transaction target (receipt.to) is not a canonical Hinkal contract" };
  }

  const token = ctx.tokenAddress.toLowerCase();
  const amt = BigInt(item.amount);

  if (mode === "PRIVATE_SEND_BATCH") {
    if (!item.recipientAddress) {
      return { ok: false, verdict: "MISMATCH", reason: "Mode A item is missing recipientAddress" };
    }
    const feeBps = ctx.maxRelayerFeeBps ?? DEFAULT_MODE_A_FEE_TOLERANCE_BPS;
    const minNet = amt - (amt * BigInt(feeBps)) / 10_000n;
    // Transfer MUST originate directly FROM a canonical Hinkal contract to the intended recipient (blocks unrelated transfers).
    const match = receipt.transfers.find((t) => {
      if (t.token.toLowerCase() !== token) return false;
      if (!HINKAL_BSC_ADDRESSES.has(t.from.toLowerCase())) return false;
      if (t.to.toLowerCase() !== item.recipientAddress!.toLowerCase()) return false;
      if (!/^[0-9]+$/.test(t.amount)) return false;
      const got = BigInt(t.amount);
      return got > 0n && got <= amt && got >= minNet;
    });
    if (!match) {
      return {
        ok: false,
        verdict: "MISMATCH",
        reason: "Mode A receipt does not contain a canonical Hinkal-origin token transfer to the recipient within fee tolerance",
      };
    }
    return { ok: true, verdict: "SETTLED", logIndex: match.logIndex };
  }

  if (mode === "DEPOSIT_FOR_OTHER") {
    if (!item.recipientInfoRaw) {
      return { ok: false, verdict: "MISMATCH", reason: "Mode B2 item is missing recipientInfoRaw" };
    }
    const expectedBinding = hashRecipientInfo(item.recipientInfoRaw);
    if (!receipt.recipientBindingHash || receipt.recipientBindingHash !== expectedBinding) {
      return {
        ok: false,
        verdict: "MISMATCH",
        reason: "Mode B2 depositForOther receipt does not cryptographically bind the intended recipientInfoRaw",
      };
    }
    const match = receipt.transfers.find((t) => {
      if (t.token.toLowerCase() !== token) return false;
      if (!HINKAL_BSC_ADDRESSES.has(t.to.toLowerCase())) return false;
      if (ctx.treasuryAddress && t.from.toLowerCase() !== ctx.treasuryAddress.toLowerCase()) return false;
      if (!/^[0-9]+$/.test(t.amount) || BigInt(t.amount) !== amt) return false;
      return true;
    });
    if (!match) {
      return {
        ok: false,
        verdict: "MISMATCH",
        reason: "Mode B2 depositForOther receipt does not contain an exact token transfer from treasury into Hinkal",
      };
    }
    return { ok: true, verdict: "SETTLED", logIndex: match.logIndex };
  }

  // Mode B1 (PRIVATE_TRANSFER): fail closed unless an explicit recipient-bound private credit proof is verified.
  if (!item.recipientInfoRaw) {
    return { ok: false, verdict: "MISMATCH", reason: "Mode B1 item is missing recipientInfoRaw" };
  }
  const proof = receipt.privateCreditProof;
  const expectedBinding = hashRecipientInfo(item.recipientInfoRaw);
  if (
    !proof ||
    proof.recipientBindingHash !== expectedBinding ||
    proof.token.toLowerCase() !== token ||
    !/^[0-9]+$/.test(proof.amount) ||
    BigInt(proof.amount) !== amt
  ) {
    return {
      ok: false,
      verdict: "MISMATCH",
      reason: "Mode B1 private transfer cannot be settled from public logs alone; verified recipient-bound credit proof is required",
    };
  }
  return { ok: true, verdict: "SETTLED", logIndex: proof.logIndex };
}

/**
 * Checks whether a found, successful Mode A receipt actually transfers the expected token from a
 * canonical Hinkal contract to this item's recipientAddress within fee bounds (independent of
 * confirmation count). Used before binding a candidate relayer txHash so reordered schedule
 * responses can never permanently bind another leg's hash (P-02).
 */
export function receiptMatchesModeAItem(
  item: SettlementItem,
  receipt: SettlementReceipt,
  ctx: SettlementContext,
): boolean {
  if (!receipt.found || !receipt.success) return false;
  if (receipt.chainId === null || receipt.chainId !== ctx.chainId) return false;
  if (!receipt.from) return false;
  if (ctx.allowedRelayers && ctx.allowedRelayers.size > 0) {
    const fromLc = receipt.from.toLowerCase();
    const isTreasury = ctx.treasuryAddress ? fromLc === ctx.treasuryAddress.toLowerCase() : false;
    if (!isTreasury && !ctx.allowedRelayers.has(fromLc)) return false;
  }
  if (!receipt.to || !HINKAL_BSC_ADDRESSES.has(receipt.to.toLowerCase())) return false;
  if (!item.recipientAddress) return false;
  const token = ctx.tokenAddress.toLowerCase();
  const amt = BigInt(item.amount);
  const feeBps = ctx.maxRelayerFeeBps ?? DEFAULT_MODE_A_FEE_TOLERANCE_BPS;
  const minNet = amt - (amt * BigInt(feeBps)) / 10_000n;
  return receipt.transfers.some((t) => {
    if (t.token.toLowerCase() !== token) return false;
    if (!HINKAL_BSC_ADDRESSES.has(t.from.toLowerCase())) return false;
    if (t.to.toLowerCase() !== item.recipientAddress!.toLowerCase()) return false;
    if (!/^[0-9]+$/.test(t.amount)) return false;
    const got = BigInt(t.amount);
    return got > 0n && got <= amt && got >= minNet;
  });
}
