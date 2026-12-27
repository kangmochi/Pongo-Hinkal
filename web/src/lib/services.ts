import { ethers } from "ethers";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { AppError, badRequest, conflict, forbidden, notFound } from "./errors";
import { embargoState } from "./embargo";
import { applyTriageAction, type TriageAction } from "./triage";
import { planPayout, parseRewardTiers, payoutStatusFromItems, type ReportForPayout } from "./payout";
import { getAdapter } from "./hinkal";
import { appendApproval } from "./approval";
import { evaluateFundingEvidence } from "./funding";
import { isStaff, type SessionInfo } from "./auth";
import { publicProgram, publicReport, privateReport, publicPayout, privatePayout } from "./dto";
import { BNB_CHAIN_ID, DEFAULT_TOKEN, type Role } from "./constants";

function confirmationsRequired(): number {
  return Number(process.env.CONFIRMATIONS_REQUIRED || 2);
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

// ---------- Programs ----------

export async function createProgram(
  input: { name: string; slug: string; scope: unknown; rewardTiers: unknown; allocatedBudget: string; tokenAddress?: string },
  session: SessionInfo,
) {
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
  let evidence;
  try {
    evidence = await adapter.getFundingEvidence(fundingTxHash, session.address);
  } catch (e) {
    throw conflict("FUNDING_NOT_VERIFIED", `could not load funding transaction: ${(e as Error).message}`);
  }
  const verdict = evaluateFundingEvidence(evidence, session.address, confirmationsRequired());
  if (!verdict.ok) throw conflict("FUNDING_NOT_VERIFIED", verdict.reason ?? "funding transaction not verified");
  return prisma.$transaction(async (tx) => {
    const updated = await tx.program.update({
      where: { id },
      data: { status: "ACTIVE", activatedAt: new Date(), fundingTxHash },
    });
    await appendApproval(tx, { entityId: id, actorRole: session.role, actorAddress: session.address, action: "PROGRAM_ACTIVATED" });
    return updated;
  });
}

export async function listPrograms(filter?: { status?: string }) {
  const programs = await prisma.program.findMany({
    where: filter?.status ? { status: filter.status } : undefined,
    orderBy: { createdAt: "desc" },
    include: { reports: { select: { status: true } } },
  });
  return programs.map((p) => ({
    ...publicProgram({ ...p, _count: { reports: p.reports.filter((r) => r.status !== "EMBARGOED").length } }),
  }));
}

/**
 * Public program detail. Embargoed reports expose ONLY id/status/embargoed (no title,
 * severity, payoutMode, counts, releaseAt or remaining time). reportCount excludes embargoed.
 */
export async function getProgram(id: string) {
  const program = await prisma.program.findUnique({
    where: { id },
    include: { reports: { orderBy: { createdAt: "desc" } } },
  });
  if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${id} not found`);
  const payouts = await prisma.payout.findMany({ where: { programId: id }, orderBy: { createdAt: "desc" } });
  const committed = await committedAmount(id);
  const allocated = BigInt(program.allocatedBudget);
  const visibleCount = program.reports.filter((r) => r.status !== "EMBARGOED").length;
  return {
    ...publicProgram({ ...program, _count: { reports: visibleCount } }),
    reports: program.reports.map((r) => publicReport(r)),
    payouts: payouts.map(publicPayout),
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
  const report = await prisma.report.findUnique({ where: { id }, include: { allocations: true } });
  if (!report) throw notFound("REPORT_NOT_FOUND", `report ${id} not found`);
  if (report.payoutId && input.action !== "RELEASE") {
    throw conflict("REPORT_IN_PAYOUT", `report ${id} is already in payout ${report.payoutId}`);
  }
  const releaseAt = input.releaseAt ? new Date(input.releaseAt) : undefined;
  const { to } = applyTriageAction(report, input.action, session.role, { releaseAt, reason: input.reason });

  const program = await prisma.program.findUniqueOrThrow({ where: { id: report.programId } });
  const tiers = parseRewardTiers(program.rewardTiersJson);
  let newSeverity: string | undefined;
  if (input.action === "EMBARGO") {
    if (!input.severity) throw badRequest("SEVERITY_REQUIRED", "EMBARGO requires the final severity chosen by SECURITY_LEAD");
    if (!tiers[input.severity]) throw badRequest("TIER_NOT_OFFERED", `program does not offer severity ${input.severity}`);
    newSeverity = input.severity;
  }
  const finalSeverity = newSeverity ?? report.severity;

  const updated = await prisma.$transaction(async (tx) => {
    const paid = await tx.payoutItem.count({ where: { allocationId: { in: report.allocations.map((a) => a.id) } } });
    if (paid === 0 && (newSeverity || report.allocations.length === 0)) {
      await tx.rewardAllocation.deleteMany({ where: { reportId: id } });
      await tx.rewardAllocation.create({
        data: { reportId: id, ...defaultAllocation({ ...report, payoutMode: report.payoutMode }, tiers[finalSeverity]) },
      });
    }
    const r = await tx.report.update({
      where: { id },
      data: {
        status: to,
        ...(newSeverity ? { severity: newSeverity } : {}),
        ...(input.action === "EMBARGO" ? { releaseAt } : {}),
        ...(input.action === "EARLY_RELEASE" ? { releaseAt: new Date() } : {}),
      },
    });
    await appendApproval(tx, {
      entityId: id,
      actorRole: session.role,
      actorAddress: session.address,
      action: input.reason ? `${input.action}: ${input.reason}` : input.action,
    });
    return r;
  });
  return privateReport({ ...updated, embargo: embargoState(updated), allocations: await prisma.rewardAllocation.findMany({ where: { reportId: id } }) });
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
  const report = await prisma.report.findUnique({ where: { id: reportId }, include: { allocations: true, program: true } });
  if (!report) throw notFound("REPORT_NOT_FOUND", `report ${reportId} not found`);
  if (["PAID", "REJECTED", "SUBMITTED", "TRIAGING"].includes(report.status)) {
    throw conflict("BAD_STATUS", `allocations can only be set on EMBARGOED/READY reports (current: ${report.status})`);
  }
  const existingItems = await prisma.payoutItem.count({ where: { allocationId: { in: report.allocations.map((a) => a.id) } } });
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
      const ownAddresses = [report.reporterAddress.toLowerCase(), session.address.toLowerCase()];
      if (!ownAddresses.includes(addr)) {
        if (!a.recipientSignature) throw forbidden("ALLOCATION_PROOF_REQUIRED", `allocation recipient ${a.recipientAddress} is not the reporter or acting lead; recipientSignature required`);
        if (!verifyRecipientSignature(report.programId, a.recipientAddress, `allocation:${reportId}:${a.role}`, a.recipientSignature)) {
          throw forbidden("ALLOCATION_PROOF_INVALID", `recipientSignature does not match allocation recipient ${a.recipientAddress}`);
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

  return prisma.$transaction(async (tx) => {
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
    await appendApproval(tx, { entityId: reportId, actorRole: session.role, actorAddress: session.address, action: `ALLOCATIONS_SET: ${input.allocations.map((a) => `${a.role}=${a.amount}`).join(",")}` });
    return tx.rewardAllocation.findMany({ where: { reportId } });
  });
}

// ---------- Payout item state helpers ----------

type AllocationState = "ACTIVE" | "COMPLETED" | "FAILED" | null;

function deriveState(items: { status: string; activeKey: string | null }[]): AllocationState {
  const active = items.find((i) => i.activeKey !== null);
  if (active) return active.status === "COMPLETED" ? "COMPLETED" : "ACTIVE";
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
    }
  }
}

// ---------- Payouts ----------

function isRetryableTxError(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2034" || e.code === "P2028")) return true;
  const msg = (e as Error)?.message ?? "";
  return /SQLITE_BUSY|database is locked|deadlock|write conflict|could not serialize/i.test(msg);
}

export async function createPayout(
  input: { programId: string; reportIds: string[]; mode: import("./constants").PayoutMode; txCompletionTime?: string },
  session: SessionInfo,
) {
  if (session.role !== "FINANCE") throw forbidden("ROLE_NOT_ALLOWED", "payout is FINANCE-only");
  const completion = input.txCompletionTime ? new Date(input.txCompletionTime) : undefined;
  if (completion && completion.getTime() <= Date.now()) throw badRequest("COMPLETION_IN_PAST", "txCompletionTime must be in the future");

  // Atomic intent creation: lock the program row (Postgres FOR UPDATE / SQLite write lock),
  // then read committed spend, reports, allocations and items INSIDE the same transaction,
  // plan, enforce budget and create the payout + items + report links before any chain call.
  let payout: Prisma.PayoutGetPayload<{ include: { items: true } }> | null = null;
  let attempt = 0;
  while (!payout) {
    attempt += 1;
    try {
      payout = await prisma.$transaction(
        async (tx) => {
          if (isPostgres()) {
            await tx.$queryRawUnsafe(`SELECT id FROM "Program" WHERE id = $1 FOR UPDATE`, input.programId);
          } else {
            await tx.$executeRawUnsafe(`UPDATE "Program" SET id = id WHERE id = ?`, input.programId);
          }
          const program = await tx.program.findUnique({ where: { id: input.programId } });
          if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${input.programId} not found`);
          if (program.status !== "ACTIVE") throw conflict("PROGRAM_NOT_ACTIVE", `program status is ${program.status}`);

          const reports = await tx.report.findMany({ where: { id: { in: input.reportIds } }, include: { allocations: true } });
          if (reports.length !== input.reportIds.length) {
            const missing = input.reportIds.filter((id) => !reports.some((r) => r.id === id));
            throw notFound("REPORT_NOT_FOUND", `reports not found: ${missing.join(", ")}`);
          }
          const allocIds = reports.flatMap((r) => r.allocations.map((a) => a.id));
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
          for (const reportId of plan.reportIds) {
            const r = await tx.report.updateMany({ where: { id: reportId, status: "READY" }, data: { payoutId: created.id } });
            if (r.count !== 1) throw conflict("BAD_STATUS", `report ${reportId} is no longer READY`);
          }
          await appendApproval(tx, { entityId: created.id, actorRole: session.role, actorAddress: session.address, action: `PAYOUT_CREATED ${plan.mode}` });
          return created;
        },
        isPostgres() ? { isolationLevel: "Serializable", timeout: 15000 } : { timeout: 15000 },
      );
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw conflict("ALREADY_PAID", "an allocation in this payout already has an active or completed payout item");
      if (isRetryableTxError(e) && attempt < 3) {
        await new Promise((r) => setTimeout(r, 60 * attempt));
        continue;
      }
      if (isRetryableTxError(e)) throw conflict("CONCURRENT_PAYOUT", "a concurrent payout changed the budget; retry with fresh state");
      throw e;
    }
  }

  const plan = {
    mode: payout.mode as import("./constants").PayoutMode,
    chainId: payout.chainId,
    tokenAddress: payout.tokenAddress,
    items: payout.items.sort((a, b) => (a.legIndex ?? 0) - (b.legIndex ?? 0)),
  };

  const adapter = getAdapter();
  try {
    if (plan.mode === "PRIVATE_SEND_BATCH") {
      const res = await adapter.privateSendBatch({
        chainId: plan.chainId,
        token: plan.tokenAddress,
        recipients: plan.items.map((i) => i.recipientAddress as string),
        amounts: plan.items.map((i) => i.amount),
        completionUnixSec: completion ? Math.floor(completion.getTime() / 1000) : undefined,
      });
      const updated = await prisma.$transaction(async (tx) => {
        await tx.payoutItem.updateMany({ where: { payoutId: payout.id, status: "CREATED" }, data: { status: "PENDING" } });
        const p = await tx.payout.update({ where: { id: payout.id }, data: { status: "PENDING", depositTxHash: res.depositTxHash, scheduleId: res.scheduleId }, include: { items: true } });
        await appendApproval(tx, { entityId: payout.id, actorRole: session.role, actorAddress: session.address, action: "PAYOUT_PENDING_RELAYER" });
        return p;
      });
      return privatePayout(updated);
    }

    // Mode B: one adapter call per allocation leg (supports Finder + Triager shielded split).
    const sentHashes: { id: string; txHash: string }[] = [];
    let failure: string | null = null;
    for (const item of plan.items) {
      const current = await prisma.payoutItem.findUnique({ where: { id: item.id } });
      if (!current || current.status !== "CREATED") continue;
      try {
        const res =
          plan.mode === "PRIVATE_TRANSFER"
            ? await adapter.privateTransfer({ chainId: plan.chainId, token: plan.tokenAddress, amount: item.amount, recipientInfoRaw: item.recipientInfoRaw as string })
            : await adapter.depositForOther({ chainId: plan.chainId, token: plan.tokenAddress, amount: item.amount, recipientInfoRaw: item.recipientInfoRaw as string });
        sentHashes.push({ id: item.id, txHash: res.txHash });
        await prisma.payoutItem.update({ where: { id: item.id }, data: { status: "SENT", txHash: res.txHash } });
      } catch (e) {
        failure = (e as Error).message.slice(0, 160);
        break;
      }
    }
    const updated = await prisma.$transaction(async (tx) => {
      if (failure) {
        // Outcome unknown for everything not confirmed as sent: never mark FAILED blindly.
        await tx.payoutItem.updateMany({ where: { payoutId: payout.id, status: "CREATED" }, data: { status: "UNKNOWN" } });
      }
      const p = await tx.payout.update({ where: { id: payout.id }, data: { status: failure ? "RECONCILING" : "PENDING", txHash: sentHashes.at(-1)?.txHash ?? null }, include: { items: true } });
      await appendApproval(tx, { entityId: payout.id, actorRole: session.role, actorAddress: session.address, action: failure ? `PAYOUT_UNKNOWN: ${failure}` : "PAYOUT_SENT_AWAITING_RECEIPT" });
      return p;
    });
    return privatePayout(updated);
  } catch (e) {
    const reconciled = await prisma.$transaction(async (tx) => {
      await tx.payoutItem.updateMany({ where: { payoutId: payout.id, status: "CREATED" }, data: { status: "UNKNOWN" } });
      const p = await tx.payout.update({ where: { id: payout.id }, data: { status: "RECONCILING" }, include: { items: true } });
      await appendApproval(tx, { entityId: payout.id, actorRole: session.role, actorAddress: session.address, action: `PAYOUT_UNKNOWN: ${(e as Error).message.slice(0, 120)}` });
      return p;
    });
    return privatePayout(reconciled);
  }
}

export async function pollPayout(id: string, session: SessionInfo) {
  assertStaff(session);
  const payout = await prisma.payout.findUnique({ where: { id }, include: { items: { include: { allocation: true } } } });
  if (!payout) throw notFound("PAYOUT_NOT_FOUND", `payout ${id} not found`);
  if (["COMPLETED", "FAILED", "PARTIAL"].includes(payout.status)) return privatePayout(payout);
  if (!payout.items.length) return privatePayout(payout);

  const adapter = getAdapter();
  const need = confirmationsRequired();
  let tracker: { status: string; items: unknown } | undefined;

  const verifyByReceipt = async (item: (typeof payout.items)[number]): Promise<"COMPLETED" | "FAILED" | "SENT" | null> => {
    if (!item.txHash) return null;
    const receipt = await adapter.getTransactionReceipt(item.txHash);
    if (!receipt.found) return "SENT";
    if (!receipt.success) return "FAILED";
    return receipt.confirmations >= need ? "COMPLETED" : "SENT";
  };

  if (payout.mode === "PRIVATE_SEND_BATCH" && payout.scheduleId) {
    let st;
    try {
      st = await adapter.getSendStatus(payout.scheduleId);
    } catch (e) {
      throw new AppError("STATUS_UNAVAILABLE", `schedule status unavailable: ${(e as Error).message}`, 502);
    }
    tracker = { status: st.transactions.at(-1)?.status ?? "pending", items: st.transactions };
    for (const item of payout.items) {
      if (item.status === "FAILED" || item.status === "COMPLETED") continue; // terminal per-leg states never change
      const leg = st.transactions[item.legIndex ?? payout.items.indexOf(item)];
      if (!leg) continue;
      if (leg.status === "failed" || leg.status === "deposit_failed") {
        await prisma.payoutItem.update({ where: { id: item.id }, data: { status: "FAILED", activeKey: null } });
        continue;
      }
      let next: string;
      if (leg.status === "completed") {
        // Relayer "completed" is NOT final: require an independent on-chain receipt with enough confirmations.
        const txHash = leg.txHash ?? item.txHash;
        if (!txHash) {
          next = "SENT";
        } else {
          const v = await verifyByReceipt({ ...item, txHash });
          next = v ?? "SENT";
        }
      } else if (leg.status === "sent_on_chain") {
        next = "SENT";
      } else if (leg.status === "processing" || leg.status === "waiting_for_relayer") {
        next = item.status === "SENT" ? "SENT" : "PENDING";
      } else {
        next = item.status === "SENT" ? "SENT" : "PENDING";
      }
      if (next === "FAILED") {
        await prisma.payoutItem.update({ where: { id: item.id }, data: { status: "FAILED", txHash: leg.txHash ?? item.txHash, activeKey: null } });
      } else {
        await prisma.payoutItem.update({ where: { id: item.id }, data: { status: next, txHash: leg.txHash ?? item.txHash } });
      }
    }
  } else {
    for (const item of payout.items) {
      if (item.status === "COMPLETED" || item.status === "FAILED") continue;
      if (!item.txHash) continue; // UNKNOWN without txHash: requires staff reconciliation (resolvePayoutItem)
      const v = await verifyByReceipt(item);
      if (v === "COMPLETED") await prisma.payoutItem.update({ where: { id: item.id }, data: { status: "COMPLETED" } });
      else if (v === "FAILED") await prisma.payoutItem.update({ where: { id: item.id }, data: { status: "FAILED", activeKey: null } });
      else if (v === "SENT" && item.status !== "SENT") await prisma.payoutItem.update({ where: { id: item.id }, data: { status: "SENT" } });
      tracker = { status: v === "COMPLETED" ? "completed" : v === "FAILED" ? "failed" : "pending", items: [item.txHash] };
    }
  }

  const final = await prisma.$transaction(async (tx) => {
    const items = await tx.payoutItem.findMany({ where: { payoutId: id }, include: { allocation: true } });
    const status = payoutStatusFromItems(items);
    const p = await tx.payout.update({ where: { id }, data: { status }, include: { items: true } });
    const reportIds = Array.from(new Set(items.map((i) => i.allocation.reportId)));
    await finalizeReports(tx, reportIds);
    await appendApproval(tx, { entityId: id, actorRole: session.role, actorAddress: session.address, action: `PAYOUT_POLL: ${status}` });
    return p;
  });
  return { ...privatePayout(final), ...(tracker ? { tracker } : {}) };
}

/** Staff reconciliation for UNKNOWN legs (crash/timeout before a broadcast hash was recorded). */
export async function resolvePayoutItem(
  payoutId: string,
  input: { itemId: string; outcome: "FAILED" | "COMPLETED"; txHash?: string; reason: string },
  session: SessionInfo,
) {
  assertStaff(session);
  const payout = await prisma.payout.findUnique({ where: { id: payoutId }, include: { items: { include: { allocation: true } } } });
  if (!payout) throw notFound("PAYOUT_NOT_FOUND", `payout ${payoutId} not found`);
  const item = payout.items.find((i) => i.id === input.itemId);
  if (!item) throw notFound("ITEM_NOT_FOUND", `payout item ${input.itemId} not found`);
  if (item.status !== "UNKNOWN") throw conflict("BAD_STATUS", `item status is ${item.status}; only UNKNOWN items can be resolved`);
  if (input.outcome === "COMPLETED" && !input.txHash) throw badRequest("TX_HASH_REQUIRED", "COMPLETED resolution needs the on-chain txHash");
  if (input.txHash && !TX_RE.test(input.txHash)) throw badRequest("BAD_TX_HASH", "txHash must be 0x + 64 hex");
  const updated = await prisma.$transaction(async (tx) => {
    await tx.payoutItem.update({
      where: { id: item.id },
      data: {
        status: input.outcome,
        ...(input.outcome === "FAILED" ? { activeKey: null } : {}),
        ...(input.txHash ? { txHash: input.txHash } : {}),
      },
    });
    const items = await tx.payoutItem.findMany({ where: { payoutId }, include: { allocation: true } });
    const status = payoutStatusFromItems(items);
    const p = await tx.payout.update({ where: { id: payoutId }, data: { status }, include: { items: true } });
    await finalizeReports(tx, Array.from(new Set(items.map((i) => i.allocation.reportId))));
    await appendApproval(tx, { entityId: payoutId, actorRole: session.role, actorAddress: session.address, action: `ITEM_RESOLVED ${input.outcome}: ${input.reason}` });
    return p;
  });
  return privatePayout(updated);
}

export async function listPayouts(filter: { programId?: string; limit: number; cursor: string | null }, session: SessionInfo | null) {
  const rows = await prisma.payout.findMany({
    where: filter.programId ? { programId: filter.programId } : undefined,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: filter.limit + 1,
    ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
    include: { items: true },
  });
  const hasMore = rows.length > filter.limit;
  const payouts = hasMore ? rows.slice(0, filter.limit) : rows;
  const nextCursor = hasMore ? payouts[payouts.length - 1].id : null;
  return { payouts: session && isStaff(session.role) ? payouts.map(privatePayout) : payouts.map(publicPayout), nextCursor };
}

export async function getPayout(id: string, session: SessionInfo | null) {
  const payout = await prisma.payout.findUnique({ where: { id }, include: { items: true } });
  if (!payout) throw notFound("PAYOUT_NOT_FOUND", `payout ${id} not found`);
  return session && isStaff(session.role) ? privatePayout(payout) : publicPayout(payout);
}

// ---------- Approval trail (F-11) ----------

export async function getApprovalTrail(limit: number, session: SessionInfo) {
  assertStaff(session);
  const rows = await prisma.approvalLog.findMany({ orderBy: [{ timestamp: "asc" }, { id: "asc" }], take: 5000 });
  const { verifyApprovalChain, verifyAnchor } = await import("./approval");
  const chainValid = verifyApprovalChain(rows);
  const anchor = verifyAnchor(rows, process.env.APPROVAL_ANCHOR_HASH);
  return {
    chainValid,
    anchored: anchor.anchored,
    headHash: anchor.headHash,
    count: rows.length,
    logs: limit > 0 ? rows.slice(-limit) : rows,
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
    error = (e as Error).message;
  }
  const nonZero = balances.filter((b) => BigInt(b.balance || 0) > 0n).length;
  const c = classifyAudit({ adapterKind: adapter.kind, readOk, nonZeroBalances: nonZero });
  const notes: Record<AuditState, string | null> = {
    FORMAT_VALID: adapter.kind === "mock" ? "format valid only; mock adapter cannot verify the key cryptographically" : error ? `key could not be initialized: ${error}` : null,
    INITIALIZED: "read-only session initialized but no non-zero private balance was found; the key is not proven to own funds",
    BALANCES_VERIFIED: null,
  };
  const payouts = await prisma.payout.findMany({ where: { chainId, status: "COMPLETED" }, orderBy: { createdAt: "desc" }, take: 50 });
  return {
    state: c.state,
    formatValid: true,
    initialized: c.initialized,
    balancesVerified: c.balancesVerified,
    adapter: adapter.kind,
    chainId,
    note: notes[c.state],
    privateBalances: balances,
    error,
    publicPayoutLedger: payouts.map(publicPayout),
  };
}
