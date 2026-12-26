import { conflict } from "./errors";
import { assertPayable } from "./embargo";
import type { PayoutMode } from "./constants";

export type AllocationForPayout = {
  id: string;
  role: string;
  recipientAddress: string | null;
  recipientInfoRaw: string | null;
  amount: string;
};

export type ReportForPayout = {
  id: string;
  programId: string;
  severity: string;
  status: string;
  releaseAt: Date | null;
  payoutMode: string;
  recipientAddress: string | null;
  recipientInfoRaw: string | null;
  payoutId: string | null;
  allocations: AllocationForPayout[];
};

export type PlannedItem = {
  allocationId: string;
  reportId: string;
  role: string;
  amount: string;
  recipientAddress?: string;
  recipientInfoRaw?: string;
};

export type PayoutPlan = {
  mode: PayoutMode;
  chainId: number;
  tokenAddress: string;
  reportIds: string[];
  items: PlannedItem[];
  totalAmount: string;
};

export function parseRewardTiers(rewardTiersJson: string): Record<string, string> {
  const tiers = JSON.parse(rewardTiersJson) as Record<string, string>;
  for (const [sev, v] of Object.entries(tiers)) {
    if (!/^[0-9]+$/.test(v)) throw conflict("BAD_TIERS", `reward tier ${sev} is not an integer string`);
  }
  return tiers;
}

function isAddressish(v: string | null): boolean {
  return !!v && /^0x[a-fA-F0-9]{40}$/.test(v);
}

/**
 * Plan a payout from RewardAllocations (no chain/adapter calls).
 * Invariants enforced:
 *  - every report READY, past embargo, unique, same program, not already in a payout
 *  - allocations exist and sum EXACTLY to the severity tier (bigint), roles unique, amounts > 0
 *  - PUBLIC_ROUTING reports pay out via Mode A only; SHIELDED_BALANCE via Mode B only (1 report, 1 allocation)
 *  - total <= remaining program budget (allocatedBudget - committed)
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

  const tiers = parseRewardTiers(program.rewardTiersJson);
  const seen = new Set<string>();
  const items: PlannedItem[] = [];

  for (const r of reports) {
    if (seen.has(r.id)) throw conflict("DUPLICATE_REPORT", `duplicate report ${r.id}`);
    seen.add(r.id);
    if (r.programId !== program.id) throw conflict("PROGRAM_MISMATCH", `report ${r.id} does not belong to this program`);
    if (r.payoutId) throw conflict("ALREADY_PAID", `report ${r.id} is already in payout ${r.payoutId}`);
    assertPayable({ id: r.id, status: r.status, releaseAt: r.releaseAt }, now);

    const tierRaw = tiers[r.severity];
    if (!tierRaw || BigInt(tierRaw) <= 0n) throw conflict("TIER_MISSING", `program has no reward tier for severity ${r.severity}`);
    const tier = BigInt(tierRaw);

    if (!r.allocations || r.allocations.length === 0) throw conflict("ALLOCATIONS_MISSING", `report ${r.id} has no reward allocations`);
    const roles = new Set<string>();
    let sum = 0n;
    for (const a of r.allocations) {
      if (roles.has(a.role)) throw conflict("DUPLICATE_ROLE", `report ${r.id} has duplicate allocation role ${a.role}`);
      roles.add(a.role);
      if (a.role !== "FINDER" && a.role !== "TRIAGER") throw conflict("BAD_ROLE", `unknown allocation role ${a.role}`);
      if (!/^[1-9][0-9]{0,77}$/.test(a.amount)) throw conflict("BAD_AMOUNT", `allocation ${a.id} has invalid amount`);
      sum += BigInt(a.amount);
    }
    if (sum !== tier) throw conflict("ALLOCATION_SUM_MISMATCH", `allocations of report ${r.id} sum to ${sum}, expected tier ${tier}`);

    if (mode === "PRIVATE_SEND_BATCH") {
      if (r.payoutMode !== "PUBLIC_ROUTING") {
        throw conflict("MODE_MISMATCH", `report ${r.id} is SHIELDED_BALANCE and cannot be paid through Mode A (public routing)`);
      }
      for (const a of r.allocations) {
        if (!isAddressish(a.recipientAddress)) throw conflict("RECIPIENT_ADDRESS_REQUIRED", `allocation ${a.id} has no public recipient address`);
        items.push({ allocationId: a.id, reportId: r.id, role: a.role, amount: a.amount, recipientAddress: a.recipientAddress! });
      }
    } else {
      if (r.payoutMode !== "SHIELDED_BALANCE") {
        throw conflict("MODE_MISMATCH", `report ${r.id} is PUBLIC_ROUTING and cannot be paid through ${mode}`);
      }
      if (reports.length !== 1) throw conflict("MODE_B_SINGLE", `${mode} supports exactly 1 report (and 1 allocation) per payout`);
      if (r.allocations.length !== 1) throw conflict("MODE_B_SINGLE", `${mode} supports exactly 1 allocation per payout`);
      const a = r.allocations[0];
      if (!a.recipientInfoRaw) throw conflict("RECIPIENT_INFO_REQUIRED", `allocation ${a.id} has no recipientInfoRaw`);
      items.push({ allocationId: a.id, reportId: r.id, role: a.role, amount: a.amount, recipientInfoRaw: a.recipientInfoRaw });
    }
  }

  const total = items.reduce((acc, x) => acc + BigInt(x.amount), 0n);
  const budget = BigInt(program.allocatedBudget);
  if (spentSoFar + total > budget) throw conflict("BUDGET_EXCEEDED", `total ${total} + committed ${spentSoFar} exceeds budget ${budget}`);

  return {
    mode,
    chainId: program.chainId,
    tokenAddress: program.tokenAddress,
    reportIds: reports.map((r) => r.id),
    items,
    totalAmount: total.toString(),
  };
}

/** Aggregate payout status from per-leg item statuses (partial batches keep successful legs counted). */
export function payoutStatusFromItems(items: { status: string }[]): string {
  if (items.length === 0) return "PENDING";
  const completed = items.filter((i) => i.status === "COMPLETED").length;
  const failed = items.filter((i) => i.status === "FAILED").length;
  if (completed === items.length) return "COMPLETED";
  if (failed === items.length) return "FAILED";
  if (completed > 0 && completed + failed === items.length) return "PARTIAL";
  if (items.some((i) => i.status === "UNKNOWN")) return "RECONCILING";
  return "PENDING";
}
