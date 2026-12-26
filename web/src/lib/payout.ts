import { conflict } from "./errors";
import { assertPayable } from "./embargo";
import type { PayoutMode } from "./constants";

export type ReportForPayout = {
  id: string;
  programId: string;
  severity: string;
  status: string;
  releaseAt: Date | null;
  payoutMode: string;
  recipientAddress: string;
  recipientInfoRaw: string | null;
  payoutId: string | null;
};

export type PlannedRecipient =
  | { reportId: string; address: string; amount: string }
  | { reportId: string; recipientInfoRaw: string; amount: string };

export type PayoutPlan = {
  mode: PayoutMode;
  chainId: number;
  tokenAddress: string;
  recipients: PlannedRecipient[];
  totalAmount: string;
};

export function parseRewardTiers(rewardTiersJson: string): Record<string, string> {
  const tiers = JSON.parse(rewardTiersJson) as Record<string, string>;
  for (const [sev, v] of Object.entries(tiers)) {
    if (!/^[0-9]+$/.test(v)) throw conflict("BAD_TIERS", `reward tier ${sev} is not an integer string`);
  }
  return tiers;
}

/**
 * Plan a payout (no chain/adapter calls).
 * Rules:
 *  - every report must be READY, past embargo, and never paid (payoutId null)
 *  - amount per report = its severity reward tier
 *  - PRIVATE_SEND_BATCH (Mode A): 1..n public-address recipients
 *  - PRIVATE_TRANSFER / DEPOSIT_FOR_OTHER (Mode B): exactly 1 SHIELDED_BALANCE report + recipientInfoRaw
 *  - total <= remaining program budget (allocatedBudget - spentSoFar)
 */
export function planPayout(args: {
  program: { id: string; allocatedBudget: string; rewardTiersJson: string; tokenAddress: string; chainId: number };
  reports: ReportForPayout[];
  spentSoFar: bigint;
  mode: PayoutMode;
  now?: Date;
}): PayoutPlan {
  const { program, reports, spentSoFar, mode } = args;
  const now = args.now ?? new Date();
  if (reports.length === 0) throw conflict("NO_REPORTS", "reportIds is empty");

  const seen = new Set<string>();
  for (const r of reports) {
    if (seen.has(r.id)) throw conflict("DUPLICATE_REPORT", `duplicate report ${r.id}`);
    seen.add(r.id);
    if (r.programId !== program.id) throw conflict("PROGRAM_MISMATCH", `report ${r.id} does not belong to this program`);
    if (r.payoutId) throw conflict("ALREADY_PAID", `report ${r.id} is already in payout ${r.payoutId}`);
    assertPayable({ id: r.id, status: r.status, releaseAt: r.releaseAt }, now);
  }

  const tiers = parseRewardTiers(program.rewardTiersJson);
  const amountFor = (r: ReportForPayout): bigint => {
    const raw = tiers[r.severity];
    if (!raw || BigInt(raw) <= 0n) throw conflict("TIER_MISSING", `program has no reward tier for severity ${r.severity}`);
    return BigInt(raw);
  };

  let recipients: PlannedRecipient[];
  if (mode === "PRIVATE_SEND_BATCH") {
    recipients = reports.map((r) => ({
      reportId: r.id,
      address: r.recipientAddress,
      amount: amountFor(r).toString(),
    }));
  } else {
    if (reports.length !== 1) throw conflict("MODE_B_SINGLE", `${mode} supports exactly 1 report per payout`);
    const r = reports[0];
    if (r.payoutMode !== "SHIELDED_BALANCE" || !r.recipientInfoRaw) {
      throw conflict("RECIPIENT_INFO_REQUIRED", `report ${r.id} has no recipientInfoRaw for mode ${mode}`);
    }
    recipients = [{ reportId: r.id, recipientInfoRaw: r.recipientInfoRaw, amount: amountFor(r).toString() }];
  }

  const total = recipients.reduce((acc, x) => acc + BigInt(x.amount), 0n);
  const budget = BigInt(program.allocatedBudget);
  if (spentSoFar + total > budget) {
    throw conflict("BUDGET_EXCEEDED", `total ${total} + committed ${spentSoFar} exceeds budget ${budget}`);
  }

  return {
    mode,
    chainId: program.chainId,
    tokenAddress: program.tokenAddress,
    recipients,
    totalAmount: total.toString(),
  };
}
