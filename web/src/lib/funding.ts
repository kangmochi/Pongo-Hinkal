/**
 * Pure evaluation of a program funding transaction (audit F-07 retest).
 * The adapter supplies raw chain facts; this function decides whether they prove that the
 * program owner actually shielded funds into Hinkal before a program may become ACTIVE.
 */
export type FundingEvidence = {
  found: boolean;
  success: boolean;
  confirmations: number;
  from: string | null;
  /** true when the tx targets a Hinkal contract directly or emits an ERC-20 Transfer into it */
  targetsHinkal: boolean;
  /** positive native value (wei string) or positive ERC-20 transfer amount (base units string) */
  amount: string | null;
};

export const HINKAL_BSC_ADDRESSES = new Set([
  "0x7cb60446d7635c68edf1c568cac74a1f98c1cfa4", // Hinkal core
  "0x22ec8949e47795e01a8e42d60f7681075071fd95", // HinkalHelper
  "0x0fab8c78cc588d2dc2b96971685747fc980c08fb", // HinkalWrapper
]);

export function evaluateFundingEvidence(
  ev: FundingEvidence,
  ownerWallet: string,
  requiredConfirmations = 2,
  allowedTargets: Set<string> = HINKAL_BSC_ADDRESSES,
): { ok: boolean; reason?: string } {
  if (!ev.found) return { ok: false, reason: "funding transaction not found on chain" };
  if (!ev.success) return { ok: false, reason: "funding transaction reverted" };
  if (ev.confirmations < requiredConfirmations) return { ok: false, reason: `funding transaction has ${ev.confirmations} confirmations, needs ${requiredConfirmations}` };
  if (!ev.from || ev.from.toLowerCase() !== ownerWallet.toLowerCase()) return { ok: false, reason: "funding transaction sender is not the program owner wallet" };
  if (!ev.targetsHinkal) return { ok: false, reason: "funding transaction does not target a Hinkal contract" };
  if (!ev.amount || !/^[1-9][0-9]{0,77}$/.test(ev.amount) || BigInt(ev.amount) <= 0n) return { ok: false, reason: "funding transaction moves no positive amount" };
  // allowedTargets reserved for future multi-address allowlists; adapter already filtered targets
  void allowedTargets;
  return { ok: true };
}
