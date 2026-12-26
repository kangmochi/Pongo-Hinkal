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
    if (!/^[0-9]+$/.test(v)) throw conflict("BAD_TIERS", `reward tier ${sev} bukan integer string`);
  }
  return tiers;
}

/**
 * Rencanakan payout (tanpa menyentuh chain/adapter).
 * Aturan:
 *  - semua report harus READY + embargo lewat + belum pernah dibayar (payoutId null)
 *  - nominal per report = reward tier severity-nya
 *  - PRIVATE_SEND_BATCH (Mode A): 1..n penerima alamat publik
 *  - PRIVATE_TRANSFER / DEPOSIT_FOR_OTHER (Mode B): tepat 1 report SHIELDED_BALANCE + recipientInfoRaw
 *  - total ≤ sisa budget program (allocatedBudget − spentSoFar)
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
  if (reports.length === 0) throw conflict("NO_REPORTS", "reportIds kosong");

  const seen = new Set<string>();
  for (const r of reports) {
    if (seen.has(r.id)) throw conflict("DUPLICATE_REPORT", `report ${r.id} duplikat`);
    seen.add(r.id);
    if (r.programId !== program.id) throw conflict("PROGRAM_MISMATCH", `report ${r.id} bukan milik program ini`);
    if (r.payoutId) throw conflict("ALREADY_PAID", `report ${r.id} sudah masuk payout ${r.payoutId}`);
    assertPayable({ id: r.id, status: r.status, releaseAt: r.releaseAt }, now);
  }

  const tiers = parseRewardTiers(program.rewardTiersJson);
  const amountFor = (r: ReportForPayout): bigint => {
    const raw = tiers[r.severity];
    if (!raw || BigInt(raw) <= 0n) throw conflict("TIER_MISSING", `program tidak punya reward tier untuk severity ${r.severity}`);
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
    if (reports.length !== 1) throw conflict("MODE_B_SINGLE", `${mode} hanya mendukung 1 report per payout`);
    const r = reports[0];
    if (r.payoutMode !== "SHIELDED_BALANCE" || !r.recipientInfoRaw) {
      throw conflict("RECIPIENT_INFO_REQUIRED", `report ${r.id} tidak punya recipientInfoRaw untuk mode ${mode}`);
    }
    recipients = [{ reportId: r.id, recipientInfoRaw: r.recipientInfoRaw, amount: amountFor(r).toString() }];
  }

  const total = recipients.reduce((acc, x) => acc + BigInt(x.amount), 0n);
  const budget = BigInt(program.allocatedBudget);
  if (spentSoFar + total > budget) {
    throw conflict("BUDGET_EXCEEDED", `total ${total} + sudah terpakai ${spentSoFar} melebihi budget ${budget}`);
  }

  return {
    mode,
    chainId: program.chainId,
    tokenAddress: program.tokenAddress,
    recipients,
    totalAmount: total.toString(),
  };
}
