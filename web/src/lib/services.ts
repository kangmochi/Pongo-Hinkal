import { randomUUID } from "node:crypto";
import { ethers } from "ethers";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { AppError, badRequest, conflict, forbidden, notFound } from "./errors";
import { embargoState } from "./embargo";
import { applyTriageAction, type TriageAction } from "./triage";
import { planPayout, parseRewardTiers, payoutStatusFromItems, type ReportForPayout } from "./payout";
import { getAdapter } from "./hinkal";
import { appendApproval } from "./approval";
import { evaluateFundingEvidence, evaluateSettlementReceipt, receiptMatchesModeAItem, type SettlementMode } from "./funding";
import { isStaff, type SessionInfo } from "./auth";
import { publicProgram, publicReport, privateReport, publicPayout, privatePayout, isPublicReportPublished } from "./dto";
import { BNB_CHAIN_ID, DEFAULT_TOKEN, type Role } from "./constants";

import { parseConfirmationsRequired } from "./env";
export { parseConfirmationsRequired };
function confirmationsRequired(): number {
  return parseConfirmationsRequired();
}
function dispatchLeaseMs(): number {
  const raw = process.env.PONGO_DISPATCH_LEASE_MS;
  if (!raw) return 120_000;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 100 ? n : 120_000;
}
function isPostgres(): boolean {
  const url = process.env.DATABASE_URL ?? "";
  return url.startsWith("postgres://") || url.startsWith("postgresql://");
}
function assertStaff(s: SessionInfo): void {
  if (!isStaff(s.role)) throw forbidden("ROLE_NOT_ALLOWED", "staff role required");
}
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const TX_RE = /^0x[a-fA-F0-9]{64}$/;

/** Serialize mutations per program inside a transaction (Postgres row lock / SQLite write lock). */
async function lockProgram(tx: Prisma.TransactionClient, programId: string): Promise<void> {
  if (isPostgres()) await tx.$queryRawUnsafe(`SELECT id FROM "Program" WHERE id = $1 FOR UPDATE`, programId);
  else await tx.$executeRawUnsafe(`UPDATE "Program" SET id = id WHERE id = ?`, programId);
}

async function lockPayout(tx: Prisma.TransactionClient, payoutId: string): Promise<void> {
  if (isPostgres()) await tx.$queryRawUnsafe(`SELECT id FROM "Payout" WHERE id = $1 FOR UPDATE`, payoutId);
  else await tx.$executeRawUnsafe(`UPDATE "Payout" SET id = id WHERE id = ?`, payoutId);
}

// ---------- Programs ----------

export async function createProgram(
  input: { name: string; slug: string; scope: unknown; rewardTiers: unknown; allocatedBudget: string; tokenAddress?: string },
  session: SessionInfo,
) {
  // In sdk mode payout can only come from the configured treasury, so only the treasury wallet can own programs.
  const treasury = getAdapter().getTreasuryAddress();
  if (treasury && treasury.toLowerCase() !== session.address.toLowerCase()) {
    throw forbidden("NOT_TREASURY", "program creation in sdk mode is restricted to the configured treasury wallet");
  }
  try {
    return await prisma.$transaction(async (tx) => {
      const p = await tx.program.create({
        data: {
          name: input.name,
          slug: input.slug,
          ownerWallet: session.address,
          scopeJson: JSON.stringify(input.scope),
          rewardTiersJson: JSON.stringify(input.rewardTiers),
          allocatedBudget: input.allocatedBudget,
          tokenAddress: input.tokenAddress ?? DEFAULT_TOKEN,
          status: "PENDING_FUNDING",
        },
      });
      await appendApproval(tx, { entityId: p.id, actorRole: session.role, actorAddress: session.address, action: "PROGRAM_CREATED" });
      return p;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw conflict("SLUG_TAKEN", `slug ${input.slug} is already taken`);
    }
    throw e;
  }
}

/**
 * Activate a program only when the funding tx proves the owner shielded funds into Hinkal:
 * receipt success, enough confirmations, sender == ownerWallet, target is a Hinkal contract,
 * and the tx moves a positive native or ERC-20 amount. (audit F-07 retest)
 */
export async function activateProgram(id: string, fundingTxHash: string | undefined, session: SessionInfo) {
  const program = await prisma.program.findUnique({ where: { id } });
  if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${id} not found`);
  if (program.ownerWallet.toLowerCase() !== session.address.toLowerCase()) {
    throw forbidden("NOT_OWNER", "only the program owner wallet can activate it");
  }
  if (program.status !== "PENDING_FUNDING") throw conflict("BAD_STATUS", `program status is ${program.status}`);
  if (!fundingTxHash || !TX_RE.test(fundingTxHash)) {
    throw badRequest("FUNDING_TX_REQUIRED", "a valid fundingTxHash (0x + 64 hex) is required to activate a program");
  }
  const adapter = getAdapter();
  const treasuryAddress = adapter.getTreasuryAddress();
  if (treasuryAddress && treasuryAddress.toLowerCase() !== program.ownerWallet.toLowerCase()) {
    throw forbidden("OWNER_NOT_TREASURY", "in sdk mode the program owner wallet must equal the configured payout treasury wallet");
  }
  let evidence;
  try {
    evidence = await adapter.getFundingEvidence(fundingTxHash, {
      from: session.address,
      token: program.tokenAddress,
      minAmount: program.allocatedBudget,
    });
  } catch (e) {
    throw conflict("FUNDING_NOT_VERIFIED", `could not load funding transaction: ${(e as Error).message}`);
  }
  const verdict = evaluateFundingEvidence(evidence, {
    ownerWallet: session.address,
    treasuryAddress,
    tokenAddress: program.tokenAddress,
    minAmount: program.allocatedBudget,
    chainId: program.chainId,
    requiredConfirmations: confirmationsRequired(),
  });
  if (!verdict.ok) throw conflict("FUNDING_NOT_VERIFIED", verdict.reason ?? "funding transaction not verified");
  try {
    return await prisma.$transaction(async (tx) => {
      // conditional transition + unique fundingTxHash consumption (one tx can fund only one program)
      const res = await tx.program.updateMany({
        where: { id, status: "PENDING_FUNDING" },
        data: { status: "ACTIVE", activatedAt: new Date(), fundingTxHash },
      });
      if (res.count !== 1) throw conflict("BAD_STATUS", "program is no longer PENDING_FUNDING");
      await appendApproval(tx, { entityId: id, actorRole: session.role, actorAddress: session.address, action: "PROGRAM_ACTIVATED" });
      return tx.program.findUniqueOrThrow({ where: { id } });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw conflict("FUNDING_TX_ALREADY_USED", "fundingTxHash has already been used to activate another program");
    }
    throw e;
  }
}

export async function listPrograms(filter?: { status?: string }) {
  const programs = await prisma.program.findMany({
    where: filter?.status ? { status: filter.status } : undefined,
    orderBy: { createdAt: "desc" },
    include: { reports: { select: { status: true } } },
  });
  return programs.map((p) => ({
    ...publicProgram({ ...p, _count: { reports: p.reports.filter((r) => isPublicReportPublished(r.status)).length } }),
  }));
}

/**
 * X-05: A payout is publicly visible ONLY once it is COMPLETED AND every report linked via its
 * items is explicitly published (PAID). Prevents inferring hidden report severity or payoutMode
 * from pending/in-flight payouts or budget commitments.
 */
function isPayoutPubliclyVisible(p: { status: string; items: { allocation: { report: { status: string } } }[] }): boolean {
  if (p.status !== "COMPLETED") return false;
  if (p.items.length === 0) return false;
  return p.items.every((i) => isPublicReportPublished(i.allocation.report.status));
}

/**
 * Program detail (P-04 & X-05 default-deny).
 * - Anonymous callers see only published (PAID) report metadata, published (COMPLETED+PAID) payouts,
 *   and public budget.committed computed strictly from published settlements.
 * - Staff callers see full live payouts and full live budget commitments.
 */
export async function getProgram(id: string, session: SessionInfo | null = null) {
  const program = await prisma.program.findUnique({
    where: { id },
    include: { reports: { orderBy: { createdAt: "desc" } } },
  });
  if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${id} not found`);
  const staff = !!session && isStaff(session.role);
  const payouts = await prisma.payout.findMany({
    where: { programId: id },
    orderBy: { createdAt: "desc" },
    include: { items: { include: { allocation: { include: { report: { select: { status: true } } } } } } },
  });
  const visiblePayouts = staff ? payouts : payouts.filter(isPayoutPubliclyVisible);
  const committed = staff ? await committedAmount(id) : await publicCommittedAmount(id);
  const allocated = BigInt(program.allocatedBudget);
  const visibleCount = program.reports.filter((r) => isPublicReportPublished(r.status)).length;
  return {
    ...publicProgram({ ...program, _count: { reports: visibleCount } }),
    reports: program.reports.map((r) => publicReport(r)),
    payouts: visiblePayouts.map((p) => (staff ? privatePayout(p) : publicPayout(p))),
    budget: { allocated: program.allocatedBudget, committed: committed.toString(), remaining: (allocated - committed).toString() },
  };
}

/** Committed spend = every payout item that is not terminally FAILED (failed legs never consumed budget). */
async function committedAmount(programId: string, tx: Prisma.TransactionClient | typeof prisma = prisma): Promise<bigint> {
  const items = await tx.payoutItem.findMany({
    where: { payout: { programId }, status: { not: "FAILED" } },
    select: { amount: true },
  });
  return items.reduce((a, i) => a + BigInt(i.amount), 0n);
}

/** Publicly disclosed spend (X-05): counts ONLY COMPLETED items whose parent payout is COMPLETED and report is PAID. */
async function publicCommittedAmount(programId: string, tx: Prisma.TransactionClient | typeof prisma = prisma): Promise<bigint> {
  const items = await tx.payoutItem.findMany({
    where: {
      status: "COMPLETED",
      payout: { programId, status: "COMPLETED" },
      allocation: { report: { status: "PAID" } },
    },
    select: { amount: true },
  });
  return items.reduce((a, i) => a + BigInt(i.amount), 0n);
}

// ---------- Reports ----------

function defaultAllocation(report: { payoutMode: string; recipientAddress: string | null; recipientInfoRaw: string | null }, tier: string) {
  if (report.payoutMode === "PUBLIC_ROUTING") {
    if (!report.recipientAddress) throw conflict("RECIPIENT_ADDRESS_REQUIRED", "PUBLIC_ROUTING needs a recipient address");
    return { role: "FINDER", amount: tier, recipientAddress: report.recipientAddress, recipientInfoRaw: null as string | null };
  }
  if (!report.recipientInfoRaw) throw conflict("RECIPIENT_INFO_REQUIRED", "SHIELDED_BALANCE needs recipientInfoRaw");
  return { role: "FINDER", amount: tier, recipientAddress: null as string | null, recipientInfoRaw: report.recipientInfoRaw };
}

function recipientOwnershipMessage(entity: string, recipientAddress: string, label: string): string {
  return ["Pongo payout recipient", `Entity: ${entity}`, `Recipient: ${recipientAddress.toLowerCase()}`, `Label: ${label}`].join("\n");
}

function verifyRecipientSignature(entity: string, recipientAddress: string, label: string, signature: string): boolean {
  try {
    const recovered = ethers.verifyMessage(recipientOwnershipMessage(entity, recipientAddress, label), signature);
    return recovered.toLowerCase() === recipientAddress.toLowerCase();
  } catch {
    return false;
  }
}

export async function submitReport(
  programId: string,
  input: {
    title: string;
    severity: string;
    pocSummary: string;
    payoutMode: string;
    recipientAddress?: string;
    recipientInfoRaw?: string;
    recipientSignature?: string;
  },
  session: SessionInfo,
) {
  // X-06: Reject unsupported report payout modes BEFORE any DB write (e.g., SHIELDED_BALANCE in Mode A-only SDK production).
  const adapter = getAdapter();
  const allowedReportModes = adapter.supportedReportModes();
  if (!allowedReportModes.includes(input.payoutMode as "PUBLIC_ROUTING" | "SHIELDED_BALANCE")) {
    throw badRequest(
      "PAYOUT_MODE_DISABLED",
      `report payoutMode ${input.payoutMode} is disabled in the current adapter configuration; supported: ${allowedReportModes.join(", ")}`,
    );
  }
  const program = await prisma.program.findUnique({ where: { id: programId } });
  if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${programId} not found`);
  if (program.status !== "ACTIVE") throw conflict("PROGRAM_NOT_ACTIVE", `program status ${program.status}`);
  const tiers = parseRewardTiers(program.rewardTiersJson);
  if (!tiers[input.severity]) throw badRequest("TIER_NOT_OFFERED", `program does not offer severity ${input.severity}`);

  if (input.recipientAddress && input.recipientAddress.toLowerCase() !== session.address.toLowerCase()) {
    if (!input.recipientSignature) throw forbidden("RECIPIENT_PROOF_REQUIRED", "recipientAddress differs from your session wallet; provide recipientSignature");
    if (!verifyRecipientSignature(programId, input.recipientAddress, input.title, input.recipientSignature)) {
      throw forbidden("RECIPIENT_PROOF_INVALID", "recipientSignature was not produced by recipientAddress");
    }
  }

  const report = await prisma.$transaction(async (tx) => {
    const r = await tx.report.create({
      data: {
        programId,
        reporterAddress: session.address,
        title: input.title,
        severity: input.severity,
        pocSummary: input.pocSummary,
        payoutMode: input.payoutMode,
        recipientAddress: input.payoutMode === "PUBLIC_ROUTING" ? (input.recipientAddress ?? null) : null,
        recipientInfoRaw: input.payoutMode === "SHIELDED_BALANCE" ? (input.recipientInfoRaw ?? null) : null,
      },
    });
    await tx.rewardAllocation.create({ data: { reportId: r.id, ...defaultAllocation(r, tiers[input.severity]) } });
    await appendApproval(tx, { entityId: r.id, actorRole: session.role, actorAddress: session.address, action: "REPORT_SUBMITTED" });
    return r;
  });
  return privateReport({ ...report, embargo: embargoState(report) });
}

export async function listReports(
  filter: { programId?: string; status?: string; limit: number; cursor: string | null },
  session: SessionInfo | null,
) {
  const where: Prisma.ReportWhereInput = {};
  if (filter.programId) where.programId = filter.programId;
  if (filter.status) where.status = filter.status;
  const rows = await prisma.report.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: filter.limit + 1,
    ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > filter.limit;
  const reports = hasMore ? rows.slice(0, filter.limit) : rows;
  const nextCursor = hasMore ? reports[reports.length - 1].id : null;
  if (session && isStaff(session.role)) {
    return { reports: reports.map((r) => privateReport({ ...r, embargo: embargoState(r) })), nextCursor };
  }
  return { reports: reports.map((r) => publicReport(r)), nextCursor };
}

export async function getReport(id: string, session: SessionInfo | null) {
  const report = await prisma.report.findUnique({ where: { id }, include: { allocations: true } });
  if (!report) throw notFound("REPORT_NOT_FOUND", `report ${id} not found`);
  const canSeePrivate = !!session && (isStaff(session.role) || session.address.toLowerCase() === report.reporterAddress.toLowerCase());
  if (!canSeePrivate) return publicReport(report);

  const logs = await prisma.approvalLog.findMany({ where: { entityId: id }, orderBy: { timestamp: "asc" } });
  const items = await prisma.payoutItem.findMany({ where: { allocationId: { in: report.allocations.map((a) => a.id) } }, orderBy: { createdAt: "asc" } });
  return privateReport({
    ...report,
    embargo: embargoState(report),
    allocations: report.allocations.map((a) => {
      const latest = items.filter((i) => i.allocationId === a.id).at(-1);
      const active = items.find((i) => i.allocationId === a.id && i.activeKey !== null);
      return {
        id: a.id,
        role: a.role,
        recipientAddress: a.recipientAddress,
        recipientInfoRaw: a.recipientInfoRaw,
        amount: a.amount,
        payoutItemStatus: (active ?? latest)?.status ?? null,
        payoutId: (active ?? latest)?.payoutId ?? null,
        txHash: (active ?? latest)?.txHash ?? null,
      };
    }),
    approvalLogs: logs.map((l) => ({ id: l.id, actorRole: l.actorRole, actorAddress: l.actorAddress, action: l.action, timestamp: l.timestamp, hash: l.hash })),
  });
}

export async function triageReport(
  id: string,
  input: { action: TriageAction; releaseAt?: string; reason?: string; severity?: string },
  session: SessionInfo,
) {
  const pre = await prisma.report.findUnique({ where: { id }, include: { allocations: true } });
  if (!pre) throw notFound("REPORT_NOT_FOUND", `report ${id} not found`);
  const releaseAt = input.releaseAt ? new Date(input.releaseAt) : undefined;
  // Validate the transition against the fresh state inside the locked transaction (race with payout).
  return prisma.$transaction(async (tx) => {
    await lockProgram(tx, pre.programId);
    const report = await tx.report.findUniqueOrThrow({ where: { id }, include: { allocations: true } });
    if (report.payoutId && input.action !== "RELEASE") {
      throw conflict("REPORT_IN_PAYOUT", `report ${id} is already in payout ${report.payoutId}`);
    }
    if (["PAID", "REJECTED"].includes(report.status)) throw conflict("INVALID_TRANSITION", `report ${id} is ${report.status}`);
    const { to } = applyTriageAction(report, input.action, session.role, { releaseAt, reason: input.reason });
    const program = await tx.program.findUniqueOrThrow({ where: { id: report.programId } });
    const tiers = parseRewardTiers(program.rewardTiersJson);
    let newSeverity: string | undefined;
    if (input.action === "EMBARGO") {
      if (!input.severity) throw badRequest("SEVERITY_REQUIRED", "EMBARGO requires the final severity chosen by SECURITY_LEAD");
      if (!tiers[input.severity]) throw badRequest("TIER_NOT_OFFERED", `program does not offer severity ${input.severity}`);
      newSeverity = input.severity;
    }
    const finalSeverity = newSeverity ?? report.severity;
    const paid = await tx.payoutItem.count({ where: { allocationId: { in: report.allocations.map((a) => a.id) } } });
    if (paid === 0 && (newSeverity || report.allocations.length === 0)) {
      await tx.rewardAllocation.deleteMany({ where: { reportId: id } });
      await tx.rewardAllocation.create({
        data: { reportId: id, ...defaultAllocation({ ...report, payoutMode: report.payoutMode }, tiers[finalSeverity]) },
      });
    }
    // Conditional update: only applies when status and payoutId are still what we validated on.
    const res = await tx.report.updateMany({
      where: { id, status: report.status, payoutId: report.payoutId },
      data: {
        status: to,
        ...(newSeverity ? { severity: newSeverity } : {}),
        ...(input.action === "EMBARGO" ? { releaseAt } : {}),
        ...(input.action === "EARLY_RELEASE" ? { releaseAt: new Date() } : {}),
      },
    });
    if (res.count !== 1) throw conflict("CONCURRENT_UPDATE", "report changed concurrently; reload and retry the triage action");
    await appendApproval(tx, {
      entityId: id,
      actorRole: session.role,
      actorAddress: session.address,
      action: input.reason ? `${input.action}: ${input.reason}` : input.action,
    });
    const updated = await tx.report.findUniqueOrThrow({ where: { id } });
    return privateReport({ ...updated, embargo: embargoState(updated), allocations: await tx.rewardAllocation.findMany({ where: { reportId: id } }) });
  });
}

/**
 * Split a reward between FINDER and TRIAGER (audit F-07 / F-14 retest).
 * Recipient proof is required for every PUBLIC_ROUTING allocation whose address is neither
 * the reporter wallet nor the acting SECURITY_LEAD: an EIP-191 recipientSignature must recover
 * to that address. SHIELDED_BALANCE splits are allowed only toward the report's own shielded
 * recipient (recipientInfoRaw must match the report), since a shield key cannot be re-owned silently.
 */
export async function setAllocations(
  reportId: string,
  input: { allocations: { role: string; amount: string; recipientAddress?: string; recipientInfoRaw?: string; recipientSignature?: string }[] },
  session: SessionInfo,
) {
  if (session.role !== "SECURITY_LEAD") throw forbidden("ROLE_NOT_ALLOWED", "only SECURITY_LEAD can set reward allocations");
  const pre = await prisma.report.findUnique({ where: { id: reportId }, select: { programId: true } });
  if (!pre) throw notFound("REPORT_NOT_FOUND", `report ${reportId} not found`);

  return prisma.$transaction(async (tx) => {
    // Serialize with createPayout via the program lock; every read happens inside the transaction.
    await lockProgram(tx, pre.programId);
    const report = await tx.report.findUnique({ where: { id: reportId }, include: { allocations: true, program: true } });
    if (!report) throw notFound("REPORT_NOT_FOUND", `report ${reportId} not found`);
    if (["PAID", "REJECTED", "SUBMITTED", "TRIAGING"].includes(report.status)) {
      throw conflict("BAD_STATUS", `allocations can only be set on EMBARGOED/READY reports (current: ${report.status})`);
    }
    if (report.payoutId) throw conflict("REPORT_IN_PAYOUT", "report is linked to a payout; allocations are frozen");
    const existingItems = await tx.payoutItem.count({ where: { allocationId: { in: report.allocations.map((a) => a.id) } } });
    if (existingItems > 0) throw conflict("REPORT_IN_PAYOUT", "report already has payout items");
    const tiers = parseRewardTiers(report.program.rewardTiersJson);
    const tier = BigInt(tiers[report.severity]);
    const roles = new Set<string>();
    let sum = 0n;
    for (const a of input.allocations) {
      if (roles.has(a.role)) throw conflict("DUPLICATE_ROLE", `duplicate role ${a.role}`);
      roles.add(a.role);
      if (a.role !== "FINDER" && a.role !== "TRIAGER") throw conflict("BAD_ROLE", `unknown role ${a.role}`);
      if (!/^[1-9][0-9]{0,77}$/.test(a.amount)) throw conflict("BAD_AMOUNT", "amount must be a positive wei string");
      if (report.payoutMode === "PUBLIC_ROUTING") {
        if (!a.recipientAddress || !ADDRESS_RE.test(a.recipientAddress)) throw conflict("RECIPIENT_ADDRESS_REQUIRED", "PUBLIC_ROUTING allocation needs a public recipientAddress");
        if (a.recipientInfoRaw) throw conflict("MODE_MISMATCH", "PUBLIC_ROUTING allocation must not include recipientInfoRaw");
        const addr = a.recipientAddress.toLowerCase();
        // Only the reporter wallet is trusted without a signature; every other recipient signs recipient+role+amount.
        if (addr !== report.reporterAddress.toLowerCase()) {
          if (!a.recipientSignature) throw forbidden("ALLOCATION_PROOF_REQUIRED", `allocation recipient ${a.recipientAddress} is not the reporter; recipientSignature required`);
          if (!verifyRecipientSignature(report.programId, a.recipientAddress, `allocation:${reportId}:${a.role}:${a.amount}`, a.recipientSignature)) {
            throw forbidden("ALLOCATION_PROOF_INVALID", `recipientSignature does not match allocation recipient/role/amount for ${a.recipientAddress}`);
          }
        }
      } else {
        if (!a.recipientInfoRaw) throw conflict("RECIPIENT_INFO_REQUIRED", "SHIELDED_BALANCE allocation needs recipientInfoRaw");
        if (a.recipientAddress) throw conflict("MODE_MISMATCH", "SHIELDED_BALANCE allocation must not include a public address");
        if (a.recipientInfoRaw !== report.recipientInfoRaw) throw conflict("SHIELDED_RECIPIENT_MISMATCH", "SHIELDED_BALANCE split must pay into the report's own shielded recipient");
      }
      sum += BigInt(a.amount);
    }
    if (sum !== tier) throw conflict("ALLOCATION_SUM_MISMATCH", `allocations sum to ${sum}, expected tier ${tier}`);

    await tx.rewardAllocation.deleteMany({ where: { reportId } });
    for (const a of input.allocations) {
      await tx.rewardAllocation.create({
        data: {
          reportId,
          role: a.role,
          amount: a.amount,
          recipientAddress: a.recipientAddress ?? null,
          recipientInfoRaw: a.recipientInfoRaw ?? null,
        },
      });
    }
    await appendApproval(tx, {
      entityId: reportId,
      actorRole: session.role,
      actorAddress: session.address,
      action: `ALLOCATIONS_SET: ${input.allocations.map((a) => `${a.role}=${a.amount}:${a.recipientAddress ?? "shielded"}:${a.recipientSignature ? a.recipientSignature.slice(0, 18) : "self"}`).join(",")}`,
    });
    return tx.rewardAllocation.findMany({ where: { reportId } });
  });
}

// ---------- Payout item state helpers ----------

type AllocationState = "ACTIVE" | "COMPLETED" | "FAILED" | null;

function deriveState(items: { status: string; activeKey: string | null }[]): AllocationState {
  const active = items.find((i) => i.activeKey !== null);
  if (active) return active.status === "COMPLETED" ? "COMPLETED" : "ACTIVE";
  // Any non-terminal status blocks retry even if the idempotency key was not restored yet.
  if (items.some((i) => ["CREATED", "PENDING", "SENT", "UNKNOWN"].includes(i.status))) return "ACTIVE";
  if (items.some((i) => i.status === "COMPLETED")) return "COMPLETED";
  if (items.length > 0) return "FAILED";
  return null;
}

/** Recompute report status/payoutId from ALL payout items of its allocations. */
async function finalizeReports(tx: Prisma.TransactionClient, reportIds: string[]) {
  for (const reportId of reportIds) {
    const allocations = await tx.rewardAllocation.findMany({ where: { reportId }, include: { payoutItems: true } });
    if (allocations.length === 0) continue;
    const states = allocations.map((a) => deriveState(a.payoutItems));
    const allPaid = states.every((s) => s === "COMPLETED");
    const anyActive = states.some((s) => s === "ACTIVE");
    if (allPaid) {
      const lastCompleted = allocations.flatMap((a) => a.payoutItems).filter((i) => i.status === "COMPLETED").sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      await tx.report.update({ where: { id: reportId }, data: { status: "PAID", payoutId: lastCompleted?.payoutId ?? null } });
    } else if (!anyActive) {
      // nothing in flight: clear the report so FAILED/remaining allocations can be retried safely
      await tx.report.update({ where: { id: reportId }, data: { payoutId: null } });
    } else {
      // something is in flight again (reopen/reorg): a previously PAID report must go back to READY
      await tx.report.updateMany({ where: { id: reportId, status: "PAID" }, data: { status: "READY" } });
    }
  }
}

// ---------- Payouts ----------

function isRetryableTxError(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2034" || e.code === "P2028")) return true;
  const msg = (e as Error)?.message ?? "";
  return /SQLITE_BUSY|database is locked|deadlock|write conflict|could not serialize/i.test(msg);
}

/**
 * Step 1: atomically persist the payout intent (payout + items + report links) under the program lock.
 * No chain call happens here; dispatchPayout performs the broadcast with a durable dispatch state.
 */
/**
 * P-02: Verify without trusting array position that a hashless Mode A item's leg is genuinely
 * terminal `deposit_failed` (withdrawal never attempted), with strict schedule completeness and
 * exact 1:1 cardinality:
 *  1) `st.transactions.length === totalPayoutItems` (schedule MUST be complete — incomplete
 *     schedules fail closed immediately).
 *  2) Every schedule entry NOT already bound to a sibling item in this payout MUST be
 *     `status === "deposit_failed"` with `txHash === null` (zero ambiguous entries).
 *  3) `claimedBySiblings === expectedBoundItems` AND `unclaimedDepositFailed === expectedHashlessItems`
 *     (exact 1:1 bijection — one terminal entry can NEVER authenticate two hashless items!).
 *  4) No hashed entry anywhere in the schedule matches this item's recipient/token/amount.
 */
async function verifyUnattemptedModeADepositFailed(
  adapter: ReturnType<typeof getAdapter>,
  scheduleId: string,
  targetItem: { id: string; recipientAddress: string | null; amount: string; recipientInfoRaw: string | null },
  allPayoutItems: { id: string; txHash: string | null }[],
  ctx: { tokenAddress: string; treasuryAddress: string | null; requiredConfirmations: number; chainId: number; mode: SettlementMode; allowedRelayers?: Set<string> | null },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const st = await adapter.getSendStatus(scheduleId);
  const totalPayoutItems = allPayoutItems.length;
  if (totalPayoutItems < 1 || st.transactions.length !== totalPayoutItems) {
    return {
      ok: false,
      reason: `incomplete schedule: expected ${totalPayoutItems} entries, got ${st.transactions.length}`,
    };
  }
  const siblingBoundHashes = new Set(allPayoutItems.filter((i) => i.id !== targetItem.id && i.txHash).map((i) => i.txHash!.toLowerCase()));
  const expectedHashlessItems = allPayoutItems.filter((i) => !i.txHash).length;
  const matchedSiblingHashes = new Set<string>();
  let unclaimedDepositFailed = 0;

  for (const entry of st.transactions) {
    if (entry.txHash) {
      const h = entry.txHash.toLowerCase();
      // X-04: Check unique bound sibling hash FIRST so a legitimately settled sibling never blocks
      // target verification, and check unclaimed hashes against targetItem to catch late settlement.
      if (siblingBoundHashes.has(h) && !matchedSiblingHashes.has(h)) {
        matchedSiblingHashes.add(h);
        continue; // uniquely accounted for by a bound sibling leg
      }
      const r = await adapter.getTransactionReceipt(entry.txHash);
      if (receiptMatchesModeAItem(targetItem, r, ctx)) {
        return { ok: false, reason: "a schedule transaction settled this recipient; cannot mark FAILED" };
      }
      return { ok: false, reason: `unclaimed or duplicate hashed schedule entry (${entry.status}) prevents proving unattempted deposit_failed` };
    }
    if (entry.status === "deposit_failed") {
      unclaimedDepositFailed += 1;
      continue;
    }
    return {
      ok: false,
      reason: `unclaimed schedule entry is ${entry.status} (not deposit_failed); cannot prove target leg was never attempted`,
    };
  }
  if (matchedSiblingHashes.size !== siblingBoundHashes.size) {
    return {
      ok: false,
      reason: `schedule missing ${siblingBoundHashes.size - matchedSiblingHashes.size} bound sibling hash(es); cannot verify completeness`,
    };
  }
  if (unclaimedDepositFailed !== expectedHashlessItems || unclaimedDepositFailed < 1) {
    return {
      ok: false,
      reason: `deposit_failed count (${unclaimedDepositFailed}) does not match hashless payout item count (${expectedHashlessItems})`,
    };
  }
  return { ok: true };
}

export async function createPayout(
  input: { programId: string; reportIds: string[]; mode: import("./constants").PayoutMode; txCompletionTime?: string },
  session: SessionInfo,
) {
  if (session.role !== "FINANCE") throw forbidden("ROLE_NOT_ALLOWED", "payout is FINANCE-only");
  // X-06: Reject disabled payout modes BEFORE opening any DB transaction (zero durable dead intents).
  const adapterForCapability = getAdapter();
  const allowedModes = adapterForCapability.supportedPayoutModes();
  if (!allowedModes.includes(input.mode)) {
    throw badRequest(
      "PAYOUT_MODE_DISABLED",
      `payout mode ${input.mode} is disabled in the current adapter configuration; supported: ${allowedModes.join(", ")}`,
    );
  }
  const completion = input.txCompletionTime ? new Date(input.txCompletionTime) : undefined;
  if (completion && completion.getTime() <= Date.now()) throw badRequest("COMPLETION_IN_PAST", "txCompletionTime must be in the future");

  let payoutId: string | null = null;
  let attempt = 0;
  let reopenedGlobal = false;
  while (!payoutId) {
    attempt += 1;
    let guardPhase: { active: boolean; payoutId: string; reportId: string; txHash: string | null } = {
      active: false,
      payoutId: "",
      reportId: "",
      txHash: null,
    };
    try {
      const txResult = await prisma.$transaction(
        async (tx) => {
          await lockProgram(tx, input.programId);
          const program = await tx.program.findUnique({ where: { id: input.programId } });
          if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${input.programId} not found`);
          if (program.status !== "ACTIVE") throw conflict("PROGRAM_NOT_ACTIVE", `program status is ${program.status}`);

          const reports = await tx.report.findMany({ where: { id: { in: input.reportIds } }, include: { allocations: true } });
          if (reports.length !== input.reportIds.length) {
            const missing = input.reportIds.filter((id) => !reports.some((r) => r.id === id));
            throw notFound("REPORT_NOT_FOUND", `reports not found: ${missing.join(", ")}`);
          }
          const allocIds = reports.flatMap((r) => r.allocations.map((a) => a.id));
          // GLOBAL fail-closed retry guard: recheck every FAILED item of the WHOLE program under the lock before
          // committedAmount is computed. Late success -> reopen (committed, durable) and block this retry;
          // activeKey collision with a replacement -> pause program, force RECONCILING, withdraw PAID, and log critical conflict (X-01).
          const adapterForRecheck = getAdapter();
          const failedItems = await tx.payoutItem.findMany({
            where: { payout: { programId: program.id }, status: "FAILED" },
            select: {
              id: true,
              txHash: true,
              legIndex: true,
              recipientAddress: true,
              recipientInfoRaw: true,
              amount: true,
              allocationId: true,
              payoutId: true,
              allocation: { select: { reportId: true } },
              payout: { select: { mode: true, scheduleId: true } },
            },
          });
          let anyReopened = false;
          const conflictPayoutIds = new Set<string>();
          const conflictReportIds = new Set<string>();
          const conflictHashes: string[] = [];

          const reopenOrRecordConflict = async (fi: (typeof failedItems)[number]) => {
            const existingActive = await tx.payoutItem.findFirst({
              where: { activeKey: fi.allocationId, id: { not: fi.id } },
              select: { id: true, payoutId: true },
            });
            if (existingActive) {
              conflictPayoutIds.add(fi.payoutId);
              conflictReportIds.add(fi.allocation.reportId);
              if (fi.txHash) conflictHashes.push(fi.txHash);
              return;
            }
            guardPhase = { active: true, payoutId: fi.payoutId, reportId: fi.allocation.reportId, txHash: fi.txHash };
            const res = await tx.payoutItem.updateMany({ where: { id: fi.id, status: "FAILED" }, data: { status: "UNKNOWN", activeKey: fi.allocationId } });
            guardPhase.active = false;
            if (res.count === 1) {
              anyReopened = true;
              // X-03: Supersede any prior CONFIRMED resolution so a fresh dual-control cycle is possible once evidence recovers.
              await tx.payoutResolution.updateMany({
                where: { payoutItemId: fi.id, status: "CONFIRMED" },
                data: { status: "SUPERSEDED", confirmedByAddress: null, confirmedByRole: null },
              });
              await tx.payout.updateMany({ where: { id: fi.payoutId }, data: { status: "RECONCILING" } });
            }
          };

          for (const fi of failedItems) {
            const recheckCtx = {
              tokenAddress: program.tokenAddress,
              treasuryAddress: adapterForRecheck.getTreasuryAddress(),
              requiredConfirmations: confirmationsRequired(),
              chainId: program.chainId,
              mode: fi.payout.mode as SettlementMode,
              allowedRelayers: adapterForRecheck.getAllowedRelayers?.() ?? null,
            };
            if (!fi.txHash) {
              // Hashless FAILED item is ONLY valid when EVERY unclaimed schedule entry is terminal deposit_failed (P-02).
              if (fi.payout.mode !== "PRIVATE_SEND_BATCH" || !fi.payout.scheduleId) {
                throw conflict("RETRY_UNVERIFIED", "a FAILED item in this program has no bound tx hash; retry is blocked");
              }
              const allItems = await tx.payoutItem.findMany({
                where: { payoutId: fi.payoutId },
                select: { id: true, txHash: true },
              });
              const check = await verifyUnattemptedModeADepositFailed(adapterForRecheck, fi.payout.scheduleId, fi, allItems, recheckCtx);
              if (!check.ok) {
                await reopenOrRecordConflict(fi);
              }
              continue;
            }
            const rcpt = await adapterForRecheck.getTransactionReceipt(fi.txHash);
            const ev = evaluateSettlementReceipt(fi, rcpt, recheckCtx);
            if (rcpt.found && rcpt.success && ev.ok) {
              await reopenOrRecordConflict(fi);
              continue;
            }
            if (!(rcpt.found && !rcpt.success && ev.verdict === "REVERTED")) {
              throw conflict("RETRY_UNVERIFIED", `FAILED item ${fi.id} is no longer provably non-settled (verdict ${ev.verdict}); retry blocked`);
            }
          }
          if (conflictPayoutIds.size > 0) {
            await tx.program.update({ where: { id: program.id }, data: { status: "PAUSED" } });
            await tx.payout.updateMany({
              where: { id: { in: Array.from(conflictPayoutIds) } },
              data: { status: "RECONCILING" },
            });
            await tx.report.updateMany({
              where: { id: { in: Array.from(conflictReportIds) }, status: "PAID" },
              data: { status: "READY" },
            });
            for (const cPid of conflictPayoutIds) {
              await appendApproval(tx, {
                entityId: cPid,
                actorRole: session.role,
                actorAddress: session.address,
                action: `CRITICAL_DOUBLE_PAYMENT_CONFLICT program=${program.id} txs=${conflictHashes.join(",")}`,
              });
            }
            return { reopened: false as const, conflict: true as const, id: null as string | null };
          }
          if (anyReopened) {
            // Commit the reopening durably and refuse this retry (budget must be revalidated with the reopened leg committed).
            return { reopened: true as const, conflict: false as const, id: null as string | null };
          }
          const items = await tx.payoutItem.findMany({ where: { allocationId: { in: allocIds } }, select: { allocationId: true, status: true, activeKey: true } });
          const reportsForPlan: ReportForPayout[] = reports.map((r) => ({
            ...r,
            allocations: r.allocations.map((a) => ({ ...a, existing: deriveState(items.filter((i) => i.allocationId === a.id)) })),
          }));
          const spentSoFar = await committedAmount(program.id, tx);
          const plan = planPayout({ program, reports: reportsForPlan, spentSoFar, mode: input.mode });

          const created = await tx.payout.create({
            data: {
              programId: program.id,
              reportIdsJson: JSON.stringify(plan.reportIds),
              totalAmount: plan.totalAmount,
              tokenAddress: plan.tokenAddress,
              chainId: plan.chainId,
              mode: plan.mode,
              txCompletionTime: completion,
              status: "CREATED",
              dispatchState: "PENDING",
              items: {
                create: plan.items.map((i) => ({
                  allocationId: i.allocationId,
                  activeKey: i.allocationId,
                  legIndex: i.legIndex,
                  recipientAddress: i.recipientAddress ?? null,
                  recipientInfoRaw: i.recipientInfoRaw ?? null,
                  amount: i.amount,
                  status: "CREATED",
                })),
              },
            },
            include: { items: true },
          });
          // Conditional report linking: succeeds only when the report is still READY with the payoutId we validated on.
          // Report.payoutId is indexed but NOT unique (one batch payout legitimately links many reports).
          for (const r of reports) {
            const res = await tx.report.updateMany({
              where: { id: r.id, status: "READY", OR: [{ payoutId: null }, { payoutId: r.payoutId }] },
              data: { payoutId: created.id },
            });
            if (res.count !== 1) throw conflict("BAD_STATUS", `report ${r.id} is no longer READY`);
          }
          await appendApproval(tx, { entityId: created.id, actorRole: session.role, actorAddress: session.address, action: `PAYOUT_CREATED ${plan.mode}` });
          return { reopened: false as const, conflict: false as const, id: created.id as string | null };
        },
        isPostgres() ? { isolationLevel: "Serializable", timeout: 15000 } : { timeout: 15000 },
      );
      if (txResult.conflict) {
        throw conflict(
          "DOUBLE_PAYMENT_CONFLICT",
          "a previously FAILED leg settled late while a replacement already holds activeKey; program has been PAUSED for manual reconciliation",
        );
      }
      if (txResult.reopened) {
        reopenedGlobal = true;
        throw conflict("RETRY_BLOCKED_REOPENED", "a previously FAILED leg in this program has settled late; it was reopened and the retry is refused until the budget is revalidated");
      }
      payoutId = txResult.id;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        if (guardPhase.active && guardPhase.payoutId) {
          // Fallback fresh transaction for residual global-guard P2002 so Postgres never hits 25P02.
          await prisma.$transaction(async (tx) => {
            await lockProgram(tx, input.programId);
            await lockPayout(tx, guardPhase.payoutId);
            await tx.program.update({ where: { id: input.programId }, data: { status: "PAUSED" } });
            await tx.payout.updateMany({ where: { id: guardPhase.payoutId }, data: { status: "RECONCILING" } });
            await tx.report.updateMany({ where: { id: guardPhase.reportId, status: "PAID" }, data: { status: "READY" } });
            await appendApproval(tx, {
              entityId: guardPhase.payoutId,
              actorRole: session.role,
              actorAddress: session.address,
              action: `CRITICAL_DOUBLE_PAYMENT_CONFLICT program=${input.programId} p2002=true${guardPhase.txHash ? ` txs=${guardPhase.txHash}` : ""}`,
            });
          });
          throw conflict(
            "DOUBLE_PAYMENT_CONFLICT",
            "a previously FAILED leg settled late while a replacement already holds activeKey; program has been PAUSED for manual reconciliation",
          );
        }
        throw conflict("ALREADY_PAID", "an allocation in this payout already has an active or completed payout item");
      }
      if (isRetryableTxError(e) && attempt < 3) {
        await new Promise((r) => setTimeout(r, 60 * attempt));
        continue;
      }
      if (isRetryableTxError(e)) throw conflict("CONCURRENT_PAYOUT", "a concurrent payout changed the budget; retry with fresh state");
      throw e;
    }
  }
  return dispatchPayout(payoutId, session);
}

/**
 * Step 2: durable, lease-fenced dispatch (P-02). Claims PENDING -> ATTEMPTED conditionally with a
 * unique attempt ID and lease deadline so concurrent polls never quarantine an in-flight broadcast
 * or erase returned hashes. If a lease expires after a real crash, recovery quarantines under lock
 * and any late completion still binds txHash without overwriting the newer reconciliation state.
 */
export async function dispatchPayout(payoutId: string, session: SessionInfo) {
  if (session.role !== "FINANCE") throw forbidden("ROLE_NOT_ALLOWED", "only FINANCE can dispatch payout broadcasts");
  const attemptId = randomUUID();
  const leaseUntil = new Date(Date.now() + dispatchLeaseMs());
  const claim = await prisma.payout.updateMany({
    where: { id: payoutId, dispatchState: "PENDING" },
    data: { dispatchState: "ATTEMPTED", dispatchAttemptId: attemptId, dispatchLeaseUntil: leaseUntil },
  });
  if (claim.count !== 1) {
    const existing = await prisma.payout.findUnique({ where: { id: payoutId }, include: { items: true } });
    if (!existing) throw notFound("PAYOUT_NOT_FOUND", `payout ${payoutId} not found`);
    return privatePayout(existing);
  }
  const payout = await prisma.payout.findUniqueOrThrow({ where: { id: payoutId }, include: { items: { orderBy: { legIndex: "asc" } } } });
  const adapter = getAdapter();

  if (payout.mode === "PRIVATE_SEND_BATCH") {
    // A batch broadcast may only contain items that are still CREATED; stale/retried items are never re-broadcast.
    if (payout.items.some((i) => i.status !== "CREATED")) {
      return markDispatchUnknown(payoutId, attemptId, session, "batch contains non-CREATED items; manual reconciliation required");
    }
    // X-02: Separate adapter broadcast errors from DB persistence errors.
    // ONLY adapter-originated errors may call markDispatchUnknown(). Once broadcast returns
    // { depositTxHash, scheduleId }, retry persistence and NEVER discard the returned evidence!
    let res: { depositTxHash: string; scheduleId: string };
    try {
      res = await adapter.privateSendBatch({
        chainId: payout.chainId,
        token: payout.tokenAddress,
        recipients: payout.items.map((i) => i.recipientAddress as string),
        amounts: payout.items.map((i) => i.amount),
        completionUnixSec: payout.txCompletionTime ? Math.floor(payout.txCompletionTime.getTime() / 1000) : undefined,
      });
    } catch (e) {
      return markDispatchUnknown(payoutId, attemptId, session, (e as Error).message);
    }

    let lastPersistErr: unknown = null;
    for (let persistAttempt = 1; persistAttempt <= 3; persistAttempt++) {
      try {
        const updated = await prisma.$transaction(async (tx) => {
          await lockPayout(tx, payoutId);
          const cur = await tx.payout.findUniqueOrThrow({ where: { id: payoutId }, include: { items: true } });
          const ownsLease = cur.dispatchState === "ATTEMPTED" && cur.dispatchAttemptId === attemptId;
          if (ownsLease) {
            await tx.payoutItem.updateMany({ where: { payoutId, status: "CREATED" }, data: { status: "PENDING" } });
            const p = await tx.payout.update({
              where: { id: payoutId },
              data: { status: "PENDING", depositTxHash: res.depositTxHash, scheduleId: res.scheduleId, dispatchState: "DISPATCHED", dispatchLeaseUntil: null },
              include: { items: true },
            });
            await appendApproval(tx, { entityId: payoutId, actorRole: session.role, actorAddress: session.address, action: "PAYOUT_PENDING_RELAYER" });
            return p;
          }
          // Lease was superseded (e.g., expired -> QUARANTINED): persist schedule/deposit evidence without overwriting reconciliation status.
          const p = await tx.payout.update({
            where: { id: payoutId },
            data: {
              depositTxHash: cur.depositTxHash ?? res.depositTxHash,
              scheduleId: cur.scheduleId ?? res.scheduleId,
            },
            include: { items: true },
          });
          await appendApproval(tx, { entityId: payoutId, actorRole: session.role, actorAddress: session.address, action: "PAYOUT_LATE_BATCH_EVIDENCE_BOUND" });
          return p;
        });
        return privatePayout(updated);
      } catch (e) {
        lastPersistErr = e;
        if (persistAttempt < 3) await new Promise((r) => setTimeout(r, 100 * persistAttempt));
      }
    }
    // Critical recovery signal: broadcast succeeded but DB persistence failed after retries.
    // Do NOT call markDispatchUnknown (which would discard scheduleId/depositTxHash into hashless UNKNOWN).
    console.error("[dispatch] CRITICAL post-broadcast evidence persistence failed", {
      payoutId,
      scheduleId: res.scheduleId,
      depositTxHash: res.depositTxHash,
      error: (lastPersistErr as Error)?.message,
    });
    throw new AppError(
      "DISPATCH_EVIDENCE_PERSIST_FAILED",
      `Broadcast succeeded (scheduleId=${res.scheduleId}, depositTxHash=${res.depositTxHash}) but DB persistence failed; payout remains locked for operator evidence recovery`,
      503,
    );
  }

  // Mode B: one adapter call per allocation leg (supports Finder + Triager shielded split).
  let failure: string | null = null;
  let lastHash: string | null = null;
  for (const item of payout.items) {
    if (item.status !== "CREATED") continue;
    // Before broadcasting each leg, verify this attempt still holds the active lease and item is still CREATED/hashless.
    const live = await prisma.payout.findUnique({
      where: { id: payoutId },
      select: { dispatchState: true, dispatchAttemptId: true, items: { where: { id: item.id }, select: { status: true, txHash: true } } },
    });
    const liveItem = live?.items[0];
    if (!live || live.dispatchState !== "ATTEMPTED" || live.dispatchAttemptId !== attemptId || !liveItem || liveItem.status !== "CREATED" || liveItem.txHash) {
      failure = "dispatch lease lost before broadcasting remaining leg";
      break;
    }
    try {
      const res =
        payout.mode === "PRIVATE_TRANSFER"
          ? await adapter.privateTransfer({ chainId: payout.chainId, token: payout.tokenAddress, amount: item.amount, recipientInfoRaw: item.recipientInfoRaw as string })
          : await adapter.depositForOther({ chainId: payout.chainId, token: payout.tokenAddress, amount: item.amount, recipientInfoRaw: item.recipientInfoRaw as string });
      lastHash = res.txHash;
      // Persist returned txHash durably: move CREATED -> SENT, or if lease expired and item moved to UNKNOWN,
      // STILL bind txHash (where txHash is null) so real on-chain evidence is NEVER lost.
      const moved = await prisma.payoutItem.updateMany({ where: { id: item.id, status: "CREATED", txHash: null }, data: { status: "SENT", txHash: res.txHash } });
      if (moved.count === 0) {
        await prisma.payoutItem.updateMany({ where: { id: item.id, txHash: null }, data: { txHash: res.txHash } });
      }
    } catch (e) {
      failure = (e as Error).message.slice(0, 160);
      break;
    }
  }
  const updated = await prisma.$transaction(async (tx) => {
    await lockPayout(tx, payoutId);
    const cur = await tx.payout.findUniqueOrThrow({ where: { id: payoutId }, include: { items: true } });
    const ownsLease = cur.dispatchState === "ATTEMPTED" && cur.dispatchAttemptId === attemptId;
    if (!ownsLease) {
      // Do not overwrite QUARANTINED / RECONCILING state set by lease-expiry recovery; only bind lastHash if absent.
      const p = await tx.payout.update({
        where: { id: payoutId },
        data: { txHash: cur.txHash ?? lastHash },
        include: { items: true },
      });
      await appendApproval(tx, { entityId: payoutId, actorRole: session.role, actorAddress: session.address, action: "PAYOUT_LATE_DISPATCH_FENCED" });
      return p;
    }
    if (failure) await tx.payoutItem.updateMany({ where: { payoutId, status: "CREATED" }, data: { status: "UNKNOWN" } });
    const p = await tx.payout.update({
      where: { id: payoutId },
      data: {
        status: failure ? "RECONCILING" : "PENDING",
        txHash: lastHash ?? cur.txHash,
        dispatchLeaseUntil: null,
        ...(failure ? {} : { dispatchState: "DISPATCHED" }),
      },
      include: { items: true },
    });
    await appendApproval(tx, { entityId: payoutId, actorRole: session.role, actorAddress: session.address, action: failure ? `PAYOUT_UNKNOWN: ${failure}` : "PAYOUT_SENT_AWAITING_RECEIPT" });
    return p;
  });
  return privatePayout(updated);
}

async function markDispatchUnknown(payoutId: string, attemptId: string, session: SessionInfo, message: string) {
  const reconciled = await prisma.$transaction(async (tx) => {
    await lockPayout(tx, payoutId);
    const cur = await tx.payout.findUniqueOrThrow({ where: { id: payoutId }, include: { items: true } });
    if (cur.dispatchState !== "ATTEMPTED" || cur.dispatchAttemptId !== attemptId) {
      return cur;
    }
    await tx.payoutItem.updateMany({ where: { payoutId, status: "CREATED" }, data: { status: "UNKNOWN" } });
    const p = await tx.payout.update({ where: { id: payoutId }, data: { status: "RECONCILING", dispatchLeaseUntil: null }, include: { items: true } });
    await appendApproval(tx, { entityId: payoutId, actorRole: session.role, actorAddress: session.address, action: `PAYOUT_UNKNOWN: ${message.slice(0, 120)}` });
    return p;
  });
  return privatePayout(reconciled);
}

/** Conditional per-item transition: applies only if the item is still in the expected status. */
async function transitionItem(itemId: string, expected: string, data: Prisma.PayoutItemUpdateManyMutationInput): Promise<boolean> {
  try {
    const res = await prisma.payoutItem.updateMany({ where: { id: itemId, status: expected }, data });
    return res.count === 1;
  } catch (e) {
    // composite unique (settlementChainId, txHash, settlementLogIndex): another item already claimed this settlement
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
    throw e;
  }
}

type LegVerdict = { status: string; logIndex?: number };

async function classifyReceipt(
  adapter: ReturnType<typeof getAdapter>,
  item: { id: string; txHash: string | null; recipientAddress: string | null; amount: string; recipientInfoRaw: string | null },
  txHash: string,
  ctx: { tokenAddress: string; treasuryAddress: string | null; requiredConfirmations: number; chainId: number; mode: SettlementMode; allowedRelayers?: Set<string> | null },
): Promise<LegVerdict> {
  const r = await adapter.getTransactionReceipt(txHash);
  const ev = evaluateSettlementReceipt(item, r, ctx);
  if (ev.ok) {
    // A settlement log (txHash + logIndex) can complete at most ONE payout item.
    // Claim check against ALL items (FAILED history included) on the same chain; the DB composite unique enforces the race.
    const claimed = await prisma.payoutItem.findFirst({
      where: { settlementChainId: ctx.chainId, txHash, settlementLogIndex: ev.logIndex ?? 0, id: { not: item.id } },
      select: { id: true },
    });
    if (claimed) return { status: "UNKNOWN" };
    return { status: "COMPLETED", logIndex: ev.logIndex };
  }
  if (ev.verdict === "REVERTED") return { status: "FAILED" };
  if (ev.verdict === "PENDING") return { status: "SENT" };
  return { status: "UNKNOWN" };
}

/**
 * Recheck terminal payouts (X-01 & X-03): serialized under lockProgram() (the exact same advisory/row
 * lock used by createPayout) so terminal receipt recheck and retry can NEVER race.
 * - A COMPLETED receipt that disappears/reverts (reorg) reopens the leg to UNKNOWN/RECONCILING.
 * - A FAILED leg whose tx later succeeds (late success) reopens and supersedes its old resolution.
 * - If a residual P2002 occurs (a replacement already settled before the old tx succeeded),
 *   halt the program (PAUSED), force the old payout RECONCILING, pull conflicting reports out of
 *   PAID, and record a CRITICAL_DOUBLE_PAYMENT_CONFLICT audit log entry.
 */
async function recheckTerminalPayout(
  payout: { id: string; programId: string; tokenAddress: string; chainId: number; mode: string; status: string; items: { id: string; status: string; txHash: string | null; activeKey: string | null; allocationId: string; recipientAddress: string | null; amount: string; recipientInfoRaw: string | null; allocation: { reportId: string } }[] },
  session: SessionInfo,
) {
  const adapter = getAdapter();
  const ctx = {
    tokenAddress: payout.tokenAddress,
    treasuryAddress: adapter.getTreasuryAddress(),
    requiredConfirmations: confirmationsRequired(),
    chainId: payout.chainId,
    mode: payout.mode as SettlementMode,
    allowedRelayers: adapter.getAllowedRelayers?.() ?? null,
  };

  const run = async (tx: Prisma.TransactionClient) => {
    await lockProgram(tx, payout.programId);
    await lockPayout(tx, payout.id);
    const fresh = await tx.payout.findUniqueOrThrow({
      where: { id: payout.id },
      include: { items: { include: { allocation: true } } },
    });

    let changed = false;
    const conflictReportIds = new Set<string>();
    const conflictHashes: string[] = [];

    for (const item of fresh.items) {
      if (!item.txHash) continue;
      if (item.status === "COMPLETED") {
        const r = await adapter.getTransactionReceipt(item.txHash);
        const ev = evaluateSettlementReceipt(item, r, ctx);
        if (!ev.ok) {
          const res = await tx.payoutItem.updateMany({ where: { id: item.id, status: "COMPLETED" }, data: { status: "UNKNOWN" } });
          if (res.count === 1) changed = true;
        }
      } else if (item.status === "FAILED") {
        const r = await adapter.getTransactionReceipt(item.txHash);
        const ev = evaluateSettlementReceipt(item, r, ctx);
        if (r.found && r.success && ev.ok) {
          // Check under lock if another item already holds activeKey for this allocation (replacement exists).
          const existingActive = await tx.payoutItem.findFirst({
            where: { activeKey: item.allocationId, id: { not: item.id } },
            select: { id: true, payoutId: true },
          });
          if (existingActive) {
            conflictReportIds.add(item.allocation.reportId);
            conflictHashes.push(item.txHash);
            continue;
          }
          // Do NOT catch P2002 inside the Postgres transaction (which aborts the tx -> 25P02).
          // Because lockProgram + existingActive run first, P2002 is only reachable in a theoretical race,
          // and if it happens it is caught outside prisma.$transaction to persist conflict state cleanly.
          const res = await tx.payoutItem.updateMany({ where: { id: item.id, status: "FAILED" }, data: { status: "UNKNOWN", activeKey: item.allocationId } });
          if (res.count === 1) {
            changed = true;
            await tx.payoutResolution.updateMany({
              where: { payoutItemId: item.id, status: "CONFIRMED" },
              data: { status: "SUPERSEDED", confirmedByAddress: null, confirmedByRole: null },
            });
          }
        }
      }
    }

    const doubleRisk = conflictReportIds.size > 0;
    if (!changed && !doubleRisk) {
      return fresh;
    }

    const items = await tx.payoutItem.findMany({ where: { payoutId: payout.id }, include: { allocation: true } });
    const status = doubleRisk ? "RECONCILING" : payoutStatusFromItems(items);
    const p = await tx.payout.update({ where: { id: payout.id }, data: { status }, include: { items: true } });
    if (doubleRisk) {
      // Halt all further payouts on this program and pull affected reports out of PAID until reconciled.
      await tx.program.update({ where: { id: payout.programId }, data: { status: "PAUSED" } });
      await tx.report.updateMany({
        where: { id: { in: Array.from(conflictReportIds) }, status: "PAID" },
        data: { status: "READY" },
      });
      await appendApproval(tx, {
        entityId: payout.id,
        actorRole: session.role,
        actorAddress: session.address,
        action: `CRITICAL_DOUBLE_PAYMENT_CONFLICT program=${payout.programId} txs=${conflictHashes.join(",")}`,
      });
    } else {
      await finalizeReports(tx, Array.from(new Set(items.map((i) => i.allocation.reportId))));
      await appendApproval(tx, { entityId: payout.id, actorRole: session.role, actorAddress: session.address, action: `PAYOUT_RECHECK: ${status}` });
    }
    return p;
  };

  try {
    const final = isPostgres()
      ? await prisma.$transaction(run, { isolationLevel: "Serializable", timeout: 15000 })
      : await prisma.$transaction(run, { timeout: 15000 });
    return privatePayout(final);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      // Fallback fresh transaction for residual unique-key collision so Postgres never hits 25P02.
      const fallback = await prisma.$transaction(async (tx) => {
        await lockProgram(tx, payout.programId);
        await lockPayout(tx, payout.id);
        const cur = await tx.payout.update({
          where: { id: payout.id },
          data: { status: "RECONCILING" },
          include: { items: { include: { allocation: true } } },
        });
        await tx.program.update({ where: { id: payout.programId }, data: { status: "PAUSED" } });
        const repIds = Array.from(new Set(cur.items.map((i) => i.allocation.reportId)));
        await tx.report.updateMany({ where: { id: { in: repIds }, status: "PAID" }, data: { status: "READY" } });
        await appendApproval(tx, {
          entityId: payout.id,
          actorRole: session.role,
          actorAddress: session.address,
          action: `CRITICAL_DOUBLE_PAYMENT_CONFLICT program=${payout.programId} p2002=true`,
        });
        return cur;
      });
      return privatePayout(fallback);
    }
    throw e;
  }
}

export async function pollPayout(id: string, session: SessionInfo) {
  assertStaff(session);
  let payout = await prisma.payout.findUnique({ where: { id }, include: { items: { include: { allocation: true } } } });
  if (!payout) throw notFound("PAYOUT_NOT_FOUND", `payout ${id} not found`);
  if (!payout.items.length) return privatePayout(payout);
  if (["COMPLETED", "FAILED", "PARTIAL"].includes(payout.status)) return recheckTerminalPayout(payout, session);

  // Quarantined payouts are NEVER auto-dispatched, but if a late Mode A scheduleId or Mode B item txHash
  // was bound after lease expiry, allow polling to bind relayer leg hashes and verify receipts (P-02).
  const hasRecoverableEvidence =
    (payout.mode === "PRIVATE_SEND_BATCH" && !!payout.scheduleId) || payout.items.some((i) => !!i.txHash);
  if (payout.dispatchState === "QUARANTINED" && !hasRecoverableEvidence) return privatePayout(payout);
  // Crash recovery: intent committed but broadcast never started. ONLY FINANCE may trigger a dispatch.
  if (payout.dispatchState === "PENDING") {
    if (session.role !== "FINANCE") throw forbidden("ROLE_NOT_ALLOWED", "only FINANCE can dispatch a pending payout");
    await dispatchPayout(id, session);
    payout = await prisma.payout.findUniqueOrThrow({ where: { id }, include: { items: { include: { allocation: true } } } });
    if (["COMPLETED", "FAILED", "PARTIAL"].includes(payout.status)) return privatePayout(payout);
  }
  // Crash recovery (P-02): ATTEMPTED with CREATED items is ONLY quarantined once its dispatch lease has expired.
  // While the lease is live, an in-flight dispatch owns the row and a concurrent poll must not wipe its CREATED legs.
  if (payout.dispatchState === "ATTEMPTED" && payout.items.some((i) => i.status === "CREATED")) {
    if (payout.dispatchLeaseUntil && payout.dispatchLeaseUntil.getTime() > Date.now()) {
      return privatePayout(payout);
    }
    await prisma.$transaction(async (tx) => {
      await lockPayout(tx, id);
      const cur = await tx.payout.findUniqueOrThrow({ where: { id }, include: { items: true } });
      if (cur.dispatchState !== "ATTEMPTED") return;
      if (cur.dispatchLeaseUntil && cur.dispatchLeaseUntil.getTime() > Date.now()) return;
      if (!cur.items.some((i) => i.status === "CREATED")) return;
      await tx.payoutItem.updateMany({ where: { payoutId: id, status: "CREATED" }, data: { status: "UNKNOWN" } });
      await tx.payout.update({ where: { id }, data: { status: "RECONCILING", dispatchState: "QUARANTINED", dispatchLeaseUntil: null } });
      await appendApproval(tx, { entityId: id, actorRole: session.role, actorAddress: session.address, action: "PAYOUT_LEASE_EXPIRED_QUARANTINED" });
    });
    payout = await prisma.payout.findUniqueOrThrow({ where: { id }, include: { items: { include: { allocation: true } } } });
    const recoverableAfterQuarantine =
      (payout.mode === "PRIVATE_SEND_BATCH" && !!payout.scheduleId) || payout.items.some((i) => !!i.txHash);
    if (payout.dispatchState === "QUARANTINED" && !recoverableAfterQuarantine) {
      return privatePayout(payout);
    }
  }

  const adapter = getAdapter();
  const need = confirmationsRequired();
  const settlementCtx = {
    tokenAddress: payout.tokenAddress,
    treasuryAddress: adapter.getTreasuryAddress(),
    requiredConfirmations: need,
    chainId: payout.chainId,
    mode: payout.mode as SettlementMode,
    allowedRelayers: adapter.getAllowedRelayers?.() ?? null,
  };
  let tracker: { status: string; items: unknown } | undefined;
  let settlementConflict = false;
  const isQuarantined = payout.dispatchState === "QUARANTINED";

  if (payout.mode === "PRIVATE_SEND_BATCH" && payout.scheduleId) {
    let st;
    try {
      st = await adapter.getSendStatus(payout.scheduleId);
    } catch (e) {
      throw new AppError("STATUS_UNAVAILABLE", `schedule status unavailable: ${(e as Error).message}`, 502);
    }
    tracker = { status: st.transactions.at(-1)?.status ?? "pending", items: st.transactions };
    const claimedHashes = new Set(payout.items.filter((i) => i.txHash).map((i) => i.txHash!.toLowerCase()));
    const receiptCache = new Map<string, Awaited<ReturnType<typeof adapter.getTransactionReceipt>>>();
    const getReceiptCached = async (h: string) => {
      const k = h.toLowerCase();
      if (!receiptCache.has(k)) receiptCache.set(k, await adapter.getTransactionReceipt(h));
      return receiptCache.get(k)!;
    };

    const activeItems = payout.items.filter((i) => i.status !== "COMPLETED" && i.status !== "FAILED");
    const boundItems = activeItems.filter((i) => !!i.txHash);
    const unboundItems = activeItems.filter((i) => !i.txHash);

    // Pass 0: evaluate items that already have an immutable bound txHash.
    for (const item of boundItems) {
      const boundHash = item.txHash!;
      // Conflict check: if another distinct schedule entry ALSO transfers to this item's recipient, quarantine.
      let hashConflict = false;
      for (const entry of st.transactions) {
        if (!entry.txHash || entry.txHash.toLowerCase() === boundHash.toLowerCase()) continue;
        const r = await getReceiptCached(entry.txHash);
        if (receiptMatchesModeAItem(item, r, settlementCtx)) {
          hashConflict = true;
          break;
        }
      }
      if (hashConflict) {
        await transitionItem(item.id, item.status, { status: "UNKNOWN" });
        continue;
      }
      const rc = await classifyReceipt(adapter, item, boundHash, settlementCtx);
      const next: LegVerdict =
        rc.status === "FAILED"
          ? { status: "UNKNOWN" }
          : isQuarantined && rc.status !== "COMPLETED"
            ? { status: "UNKNOWN" }
            : rc;
      const moved = await transitionItem(item.id, item.status, {
        status: next.status,
        ...(next.logIndex !== undefined ? { settlementLogIndex: next.logIndex, settlementChainId: payout.chainId } : {}),
      });
      if (!moved && next.status === "COMPLETED") {
        settlementConflict = true;
        await prisma.payout.updateMany({ where: { id }, data: { status: "RECONCILING" } });
        await appendApproval(prisma, { entityId: id, actorRole: session.role, actorAddress: session.address, action: `SETTLEMENT_CONFLICT item=${item.id}` });
      }
    }

    // Pass 1 (P-02, zero array-position trust): bind unbound items ONLY when an unclaimed schedule entry's
    // receipt cryptographically matches this item's recipient/token/amount via receiptMatchesModeAItem().
    const stillUnbound: typeof unboundItems = [];
    for (const item of unboundItems) {
      let matchedEntry: (typeof st.transactions)[number] | null = null;
      for (const cand of st.transactions) {
        if (!cand.txHash) continue;
        if (claimedHashes.has(cand.txHash.toLowerCase())) continue;
        const rcpt = await getReceiptCached(cand.txHash);
        if (rcpt.found && rcpt.success && receiptMatchesModeAItem(item, rcpt, settlementCtx)) {
          matchedEntry = cand;
          break;
        }
      }
      if (!matchedEntry?.txHash) {
        stillUnbound.push(item);
        continue;
      }
      const validatedHash = matchedEntry.txHash;
      claimedHashes.add(validatedHash.toLowerCase());
      const rc = await classifyReceipt(adapter, item, validatedHash, settlementCtx);
      const next: LegVerdict =
        matchedEntry.status === "failed" || matchedEntry.status === "deposit_failed"
          ? rc.status === "COMPLETED"
            ? rc
            : { status: "UNKNOWN" }
          : rc.status === "FAILED"
            ? { status: "UNKNOWN" }
            : isQuarantined && rc.status !== "COMPLETED"
              ? { status: "UNKNOWN" }
              : rc;
      const moved = await transitionItem(item.id, item.status, {
        status: next.status,
        txHash: validatedHash,
        ...(next.logIndex !== undefined ? { settlementLogIndex: next.logIndex, settlementChainId: payout.chainId } : {}),
      });
      if (!moved && next.status === "COMPLETED") {
        settlementConflict = true;
        await prisma.payout.updateMany({ where: { id }, data: { status: "RECONCILING" } });
        await appendApproval(prisma, { entityId: id, actorRole: session.role, actorAddress: session.address, action: `SETTLEMENT_CONFLICT item=${item.id}` });
      }
    }

    // Pass 2 (P-02 pigeonhole elimination for reverted/unmatched legs):
    // A reverted receipt has no ERC-20 transfer logs to identify a recipient, so NEVER bind it by array index
    // when multiple unbound items exist. Bind ONLY when there is a UNIQUE remaining unbound item AND a UNIQUE
    // remaining unclaimed schedule entry whose receipt is reverted.
    const unclaimedEntries = st.transactions.filter((t) => !t.txHash || !claimedHashes.has(t.txHash.toLowerCase()));
    if (stillUnbound.length === 1 && unclaimedEntries.length === 1 && unclaimedEntries[0].txHash) {
      const soleItem = stillUnbound[0];
      const soleEntry = unclaimedEntries[0];
      const rcpt = await getReceiptCached(soleEntry.txHash!);
      if (rcpt.found && !rcpt.success) {
        claimedHashes.add(soleEntry.txHash!.toLowerCase());
        await transitionItem(soleItem.id, soleItem.status, { status: "UNKNOWN", txHash: soleEntry.txHash! });
        stillUnbound.length = 0;
      }
    }

    // Any remaining unbound items stay hashless (never polluted with an unproven sibling hash).
    const allUnclaimedInProgress =
      unclaimedEntries.length > 0 &&
      unclaimedEntries.every((e) => !e.txHash && (e.status === "pending" || e.status === "processing" || e.status === "waiting_for_relayer"));
    for (const item of stillUnbound) {
      const nextStatus = isQuarantined ? "UNKNOWN" : allUnclaimedInProgress ? (item.status === "SENT" ? "SENT" : "PENDING") : "UNKNOWN";
      await transitionItem(item.id, item.status, { status: nextStatus });
    }
  } else {
    for (const item of payout.items) {
      if (item.status === "COMPLETED") continue;
      if (item.status === "FAILED") {
        if (item.txHash) {
          const rcpt = await adapter.getTransactionReceipt(item.txHash);
          const ev = evaluateSettlementReceipt(item, rcpt, settlementCtx);
          if (rcpt.found && rcpt.success && ev.ok) {
            try {
              await prisma.payoutItem.updateMany({ where: { id: item.id, status: "FAILED" }, data: { status: "UNKNOWN", activeKey: item.allocationId } });
              await prisma.payout.updateMany({ where: { id }, data: { status: "RECONCILING" } });
            } catch (e) {
              if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
            }
          }
        }
        continue;
      }
      if (!item.txHash) continue; // hashless UNKNOWN stays locked for evidence-based reconciliation
      const next = await classifyReceipt(adapter, item, item.txHash, settlementCtx);
      // Under quarantine, never auto-release activeKey on FAILED — require explicit dual-control resolvePayoutItem (P-02).
      const effectiveStatus = isQuarantined && next.status === "FAILED" ? "UNKNOWN" : next.status;
      if (effectiveStatus === item.status) continue;
      await transitionItem(item.id, item.status, {
        status: effectiveStatus,
        ...(next.logIndex !== undefined ? { settlementLogIndex: next.logIndex, settlementChainId: payout.chainId } : {}),
        ...(effectiveStatus === "FAILED" ? { activeKey: null } : {}),
      });
      tracker = { status: effectiveStatus === "COMPLETED" ? "completed" : effectiveStatus === "FAILED" ? "failed" : "pending", items: [item.txHash] };
    }
  }

  const final = await prisma.$transaction(async (tx) => {
    await lockPayout(tx, id);
    const items = await tx.payoutItem.findMany({ where: { payoutId: id }, include: { allocation: true } });
    const computed = payoutStatusFromItems(items);
    const status = settlementConflict ? "RECONCILING" : computed;
    const p = await tx.payout.update({ where: { id }, data: { status }, include: { items: true } });
    const reportIds = Array.from(new Set(items.map((i) => i.allocation.reportId)));
    await finalizeReports(tx, reportIds);
    await appendApproval(tx, { entityId: id, actorRole: session.role, actorAddress: session.address, action: `PAYOUT_POLL: ${status}` });
    return p;
  });
  return { ...privatePayout(final), ...(tracker ? { tracker } : {}) };
}

/**
 * Evidence-based, dual-control reconciliation for UNKNOWN legs.
 * Proposer (FINANCE or SECURITY_LEAD) submits a proposal; a second staff member with the other
 * role and a different address confirms. COMPLETED needs a verified matching receipt; FAILED is
 * only accepted with a reverted receipt for that leg's tx (proof of non-settlement) - a hashless
 * or pending/mismatched leg can never be marked FAILED and therefore can never be retried.
 */
export async function resolvePayoutItem(
  payoutId: string,
  input: { itemId: string; outcome: "FAILED" | "COMPLETED"; txHash?: string; reason: string },
  session: SessionInfo,
) {
  assertStaff(session);
  const adapter = getAdapter();
  const need = confirmationsRequired();

  const run = async (tx: Prisma.TransactionClient) => {
    await lockPayout(tx, payoutId);
    const payout = await tx.payout.findUnique({ where: { id: payoutId }, include: { items: { include: { allocation: true } } } });
    if (!payout) throw notFound("PAYOUT_NOT_FOUND", `payout ${payoutId} not found`);
    const item = payout.items.find((i) => i.id === input.itemId);
    if (!item) throw notFound("ITEM_NOT_FOUND", `payout item ${input.itemId} not found`);
    if (item.status !== "UNKNOWN") throw conflict("BAD_STATUS", `item status is ${item.status}; only UNKNOWN items can be resolved`);

    const ctx = {
      tokenAddress: payout.tokenAddress,
      treasuryAddress: adapter.getTreasuryAddress(),
      requiredConfirmations: need,
      chainId: payout.chainId,
      mode: payout.mode as SettlementMode,
      allowedRelayers: adapter.getAllowedRelayers?.() ?? null,
    };

    // P-02: Distinguish genuinely ambiguous hashless broadcasts (permanently quarantined) from
    // authenticated Mode A terminal `deposit_failed` legs where Hinkal confirmed no withdrawal was attempted.
    const isHashlessModeADepositFailedPath =
      !item.txHash &&
      input.outcome === "FAILED" &&
      payout.mode === "PRIVATE_SEND_BATCH" &&
      !!payout.scheduleId &&
      item.legIndex !== null;

    if (!item.txHash && !isHashlessModeADepositFailedPath) {
      throw conflict("HASH_NOT_BOUND", "this leg has no tx hash bound at dispatch; it cannot be resolved or retried and stays quarantined");
    }
    if (input.txHash && !TX_RE.test(input.txHash)) throw badRequest("BAD_TX_HASH", "txHash must be 0x + 64 hex");
    if (item.txHash && input.txHash && input.txHash.toLowerCase() !== item.txHash.toLowerCase()) {
      throw conflict("HASH_MISMATCH", "resolution txHash differs from the tx hash bound to this leg; substituting another transaction is not allowed");
    }
    if (!item.txHash && input.txHash) {
      throw conflict("HASH_NOT_BOUND", "cannot substitute an arbitrary txHash for a hashless leg");
    }

    const verifyUnattemptedDepositFailed = async () => {
      const check = await verifyUnattemptedModeADepositFailed(adapter, payout.scheduleId!, item, payout.items, ctx);
      if (!check.ok) {
        throw conflict("UNPROVEN_NON_SETTLEMENT", check.reason);
      }
    };

    if (isHashlessModeADepositFailedPath) {
      await verifyUnattemptedDepositFailed();
    }

    const boundHash = item.txHash ?? null;

    const existing = await tx.payoutResolution.findUnique({ where: { payoutItemId: item.id } });
    if (!existing) {
      await tx.payoutResolution.create({
        data: { payoutItemId: item.id, outcome: input.outcome, txHash: boundHash, reason: input.reason, proposedByAddress: session.address.toLowerCase(), proposedByRole: session.role },
      });
      await appendApproval(tx, { entityId: payoutId, actorRole: session.role, actorAddress: session.address, action: `ITEM_RESOLUTION_PROPOSED ${input.outcome}: ${input.reason}` });
      return privatePayout(await tx.payout.findUniqueOrThrow({ where: { id: payoutId }, include: { items: true } }));
    }
    // X-03: If a prior resolution was SUPERSEDED when the item reopened, allow a fresh dual-control proposal
    // while keeping the previous decision permanently recorded in the hash-chained ApprovalLog.
    if (existing.status === "SUPERSEDED") {
      await tx.payoutResolution.update({
        where: { payoutItemId: item.id },
        data: {
          outcome: input.outcome,
          txHash: boundHash,
          reason: input.reason,
          proposedByAddress: session.address.toLowerCase(),
          proposedByRole: session.role,
          confirmedByAddress: null,
          confirmedByRole: null,
          status: "PENDING",
        },
      });
      await appendApproval(tx, { entityId: payoutId, actorRole: session.role, actorAddress: session.address, action: `ITEM_RESOLUTION_REPROPOSED ${input.outcome}: ${input.reason}` });
      return privatePayout(await tx.payout.findUniqueOrThrow({ where: { id: payoutId }, include: { items: true } }));
    }
    if (existing.status !== "PENDING") throw conflict("RESOLUTION_FINAL", "resolution already confirmed");
    if (existing.proposedByRole === session.role || existing.proposedByAddress === session.address.toLowerCase()) {
      throw forbidden("DUAL_CONTROL_REQUIRED", "a second staff member with the other role must confirm this resolution");
    }
    if (existing.outcome !== input.outcome) throw conflict("RESOLUTION_MISMATCH", `proposal is ${existing.outcome}, confirmation is ${input.outcome}`);
    if ((existing.txHash ?? null)?.toLowerCase() !== (boundHash ?? null)?.toLowerCase()) {
      throw conflict("PROPOSAL_HASH_MISMATCH", "the tx hash confirmed differs from the hash proposed (or the item hash changed since the proposal)");
    }

    let settledLogIndex: number | undefined;
    if (boundHash) {
      const receipt = await adapter.getTransactionReceipt(boundHash);
      const ev = evaluateSettlementReceipt(item, receipt, ctx);
      if (input.outcome === "COMPLETED") {
        if (!ev.ok) throw conflict("RECEIPT_NOT_VERIFIED", ev.reason ?? "receipt does not prove settlement");
        // Settlement identity claim must be unique across ALL items on this chain (including FAILED history).
        const claimed = await tx.payoutItem.findFirst({
          where: { settlementChainId: payout.chainId, txHash: boundHash, settlementLogIndex: ev.logIndex ?? 0, id: { not: item.id } },
          select: { id: true },
        });
        if (claimed) throw conflict("SETTLEMENT_ALREADY_CLAIMED", "this settlement log already completed another payout item");
        settledLogIndex = ev.logIndex ?? 0;
      } else {
        if (!(ev.verdict === "REVERTED")) {
          throw conflict("UNPROVEN_NON_SETTLEMENT", `cannot mark FAILED without a final reverted receipt for the leg-bound tx (verdict: ${ev.verdict})`);
        }
      }
    } else {
      // Re-verify schedule evidence immediately before releasing activeKey on confirmation.
      await verifyUnattemptedDepositFailed();
    }
    try {
      const res = await tx.payoutItem.updateMany({
        where: { id: item.id, status: "UNKNOWN" },
        data: {
          status: input.outcome,
          ...(input.outcome === "FAILED" ? { activeKey: null } : {}),
          ...(settledLogIndex !== undefined ? { settlementLogIndex: settledLogIndex, settlementChainId: payout.chainId } : {}),
        },
      });
      if (res.count !== 1) throw conflict("CONCURRENT_UPDATE", "item changed concurrently");
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw conflict("SETTLEMENT_ALREADY_CLAIMED", "this settlement log already completed another payout item");
      throw e;
    }
    await tx.payoutResolution.update({
      where: { payoutItemId: item.id },
      data: { status: "CONFIRMED", confirmedByAddress: session.address.toLowerCase(), confirmedByRole: session.role },
    });
    const items = await tx.payoutItem.findMany({ where: { payoutId }, include: { allocation: true } });
    const status = payoutStatusFromItems(items);
    const p = await tx.payout.update({ where: { id: payoutId }, data: { status }, include: { items: true } });
    await finalizeReports(tx, Array.from(new Set(items.map((i) => i.allocation.reportId))));
    await appendApproval(tx, { entityId: payoutId, actorRole: session.role, actorAddress: session.address, action: `ITEM_RESOLVED ${input.outcome}: ${input.reason}` });
    return privatePayout(p);
  };

  if (isPostgres()) return prisma.$transaction(run, { isolationLevel: "Serializable", timeout: 15000 });
  return prisma.$transaction(run, { timeout: 15000 });
}

export async function listPayouts(filter: { programId?: string; limit: number; cursor: string | null }, session: SessionInfo | null) {
  const staff = !!session && isStaff(session.role);
  // X-05: Anonymous callers only receive COMPLETED payouts whose linked reports are all published (PAID).
  const where: Prisma.PayoutWhereInput = {
    ...(filter.programId ? { programId: filter.programId } : {}),
    ...(!staff
      ? {
          status: "COMPLETED",
          items: { some: {}, every: { allocation: { report: { status: "PAID" } } } },
        }
      : {}),
  };
  const rows = await prisma.payout.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: filter.limit + 1,
    ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
    include: { items: true },
  });
  const hasMore = rows.length > filter.limit;
  const payouts = hasMore ? rows.slice(0, filter.limit) : rows;
  const nextCursor = hasMore ? payouts[payouts.length - 1].id : null;
  return { payouts: staff ? payouts.map(privatePayout) : payouts.map(publicPayout), nextCursor };
}

export async function getPayout(id: string, session: SessionInfo | null) {
  const staff = !!session && isStaff(session.role);
  const payout = await prisma.payout.findUnique({
    where: { id },
    include: { items: { include: { allocation: { include: { report: { select: { status: true } } } } } } },
  });
  if (!payout) throw notFound("PAYOUT_NOT_FOUND", `payout ${id} not found`);
  if (!staff && !isPayoutPubliclyVisible(payout)) {
    throw notFound("PAYOUT_NOT_FOUND", `payout ${id} not found`);
  }
  return staff ? privatePayout(payout) : publicPayout(payout);
}

// ---------- Approval trail (F-11) ----------

export async function getApprovalTrail(limit: number, session: SessionInfo) {
  assertStaff(session);
  // Verify the FULL chain in cursor batches (no hidden cap); head/count come from the complete set.
  const all: { id: string; entityId: string; actorRole: string; actorAddress: string | null; action: string; timestamp: Date; prevHash: string | null; hash: string }[] = [];
  let cursor: string | undefined;
  for (;;) {
    const batch = await prisma.approvalLog.findMany({ orderBy: [{ id: "asc" }], take: 5000, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
    all.push(...batch);
    if (batch.length < 5000) break;
    cursor = batch[batch.length - 1].id;
  }
  // Order by timestamp then id to match the hash chain append order.
  all.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime() || a.id.localeCompare(b.id));
  const { verifyApprovalChain, verifyAnchor } = await import("./approval");
  const chainValid = verifyApprovalChain(all);
  const anchor = verifyAnchor(all, process.env.APPROVAL_ANCHOR_HASH);
  return {
    chainValid,
    anchored: anchor.anchored,
    headHash: anchor.headHash,
    count: all.length,
    logs: limit > 0 ? all.slice(-limit) : [],
  };
}

// ---------- Audit (selective disclosure) ----------

export type AuditState = "FORMAT_VALID" | "INITIALIZED" | "BALANCES_VERIFIED";

/** Pure classification of an audit attempt; exported for unit tests. */
export function classifyAudit(args: { adapterKind: "mock" | "sdk"; readOk: boolean; nonZeroBalances: number }): {
  state: AuditState;
  initialized: boolean;
  balancesVerified: boolean;
} {
  if (args.adapterKind !== "sdk" || !args.readOk) return { state: "FORMAT_VALID", initialized: false, balancesVerified: false };
  if (args.nonZeroBalances > 0) return { state: "BALANCES_VERIFIED", initialized: true, balancesVerified: true };
  return { state: "INITIALIZED", initialized: true, balancesVerified: false };
}

export async function auditVerify(viewingKey: string, chainId = BNB_CHAIN_ID) {
  const adapter = getAdapter();
  let balances: { chainId: number; token: string; balance: string }[] = [];
  let readOk = false;
  let error: string | null = null;
  try {
    balances = await adapter.readOnlyBalances(viewingKey, chainId);
    readOk = true;
  } catch (e) {
    console.error("[audit] adapter read failed:", (e as Error).message);
    error = "adapter error: viewing key could not be verified";
  }
  const nonZero = balances.filter((b) => BigInt(b.balance || 0) > 0n).length;
  const c = classifyAudit({ adapterKind: adapter.kind, readOk, nonZeroBalances: nonZero });
  const notes: Record<AuditState, string | null> = {
    FORMAT_VALID: adapter.kind === "mock" ? "format valid only; mock adapter cannot verify the key cryptographically" : error ? `key could not be initialized: ${error}` : null,
    INITIALIZED: "read-only session initialized but no non-zero private balance was found; the key is not proven to own funds",
    BALANCES_VERIFIED: null,
  };
  // X-05: Public audit ledger includes only COMPLETED payouts whose linked reports are all PAID.
  const payouts = await prisma.payout.findMany({
    where: {
      chainId,
      status: "COMPLETED",
      items: { some: {}, every: { allocation: { report: { status: "PAID" } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return {
    state: c.state,
    formatValid: true,
    initialized: c.initialized,
    balancesVerified: c.balancesVerified,
    readOk,
    chainVerified: adapter.kind === "sdk" && readOk,
    adapter: adapter.kind,
    chainId,
    note: notes[c.state],
    privateBalances: c.balancesVerified ? balances : [],
    error,
    publicPayoutLedger: payouts.map(publicPayout),
  };
}
