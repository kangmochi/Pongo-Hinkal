/**
 * Pure evaluation of on-chain evidence (audit round 3).
 * - Funding: the program owner must have shielded at least the allocated budget, in the
 *   program token, into a Hinkal contract on the same chain, from the owner/treasury wallet.
 * - Settlement: a payout leg receipt must prove success, enough confirmations, and a token
 *   transfer of the exact payout amount to the intended recipient (or into Hinkal for shielded legs).
 */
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
  // A plain ERC-20 transfer to a Hinkal address is NOT a shield: the tx must call/emit from a Hinkal contract.
  const touchedHinkalContract =
    (ev.to ? HINKAL_BSC_ADDRESSES.has(ev.to.toLowerCase()) : false) ||
    ev.logEmitters.some((a) => HINKAL_BSC_ADDRESSES.has(a.toLowerCase()));
  if (!touchedHinkalContract) {
    return { ok: false, reason: "funding tx does not call or emit logs from a Hinkal contract (plain transfer is not a shield)" };
  }
  return { ok: true };
}

export type SettlementItem = { recipientAddress: string | null; amount: string; recipientInfoRaw: string | null };
export type SettlementReceipt = {
  found: boolean;
  success: boolean;
  confirmations: number;
  chainId: number | null;
  from: string | null;
  to: string | null;
  transfers: TransferLog[];
};
export type SettlementVerdict = "SETTLED" | "PENDING" | "REVERTED" | "MISMATCH" | "NOT_FOUND";

export function evaluateSettlementReceipt(
  item: SettlementItem,
  receipt: SettlementReceipt,
  ctx: { tokenAddress: string; treasuryAddress: string | null; requiredConfirmations: number; chainId: number },
): { ok: boolean; verdict: SettlementVerdict; reason?: string; logIndex?: number } {
  if (!receipt.found) return { ok: false, verdict: "NOT_FOUND", reason: "receipt not found yet" };
  // Chain, sender and finality are checked BEFORE reverted/settled verdicts (a reverted receipt also needs finality).
  if (receipt.chainId === null || receipt.chainId !== ctx.chainId) return { ok: false, verdict: "MISMATCH", reason: "receipt chain is missing or does not match payout chain" };
  if (ctx.treasuryAddress && (!receipt.from || receipt.from.toLowerCase() !== ctx.treasuryAddress.toLowerCase())) {
    return { ok: false, verdict: "MISMATCH", reason: "settlement transaction sender is not the configured treasury wallet" };
  }
  if (!receipt.success) {
    if (receipt.confirmations < ctx.requiredConfirmations) {
      return { ok: false, verdict: "PENDING", reason: `reverted tx has only ${receipt.confirmations} confirmations (not final)` };
    }
    return { ok: false, verdict: "REVERTED", reason: "transaction reverted with final confirmations" };
  }
  if (receipt.confirmations < ctx.requiredConfirmations) return { ok: false, verdict: "PENDING", reason: `only ${receipt.confirmations} confirmations` };
  const token = ctx.tokenAddress.toLowerCase();
  const amt = BigInt(item.amount);
  const match = receipt.transfers.find((t) => {
    if (t.token.toLowerCase() !== token) return false;
    if (!/^[0-9]+$/.test(t.amount) || BigInt(t.amount) !== amt) return false;
    if (item.recipientAddress) return t.to.toLowerCase() === item.recipientAddress.toLowerCase();
    return HINKAL_BSC_ADDRESSES.has(t.to.toLowerCase());
  });
  if (!match) {
    return { ok: false, verdict: "MISMATCH", reason: "receipt does not contain a matching token transfer for this leg (token/recipient/amount)" };
  }
  return { ok: true, verdict: "SETTLED", logIndex: match.logIndex };
}
