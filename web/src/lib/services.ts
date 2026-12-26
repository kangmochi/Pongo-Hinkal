import { prisma } from "./db";
import { AppError, badRequest, conflict, notFound } from "./errors";
import { embargoState } from "./embargo";
import { applyTriageAction, type TriageAction } from "./triage";
import { planPayout } from "./payout";
import { getAdapter } from "./hinkal";
import { BNB_CHAIN_ID, DEFAULT_TOKEN, type Role } from "./constants";
import { Prisma } from "@prisma/client";

async function logApproval(entityId: string, actorRole: string, action: string, actorAddress: string | null) {
  await prisma.approvalLog.create({ data: { entityId, actorRole, action, actorAddress } });
}

// ---------- Programs ----------

export async function createProgram(input: {
  name: string;
  slug: string;
  ownerWallet: string;
  scope: unknown;
  rewardTiers: unknown;
  allocatedBudget: string;
  tokenAddress?: string;
}) {
  try {
    return await prisma.program.create({
      data: {
        name: input.name,
        slug: input.slug,
        ownerWallet: input.ownerWallet,
        scopeJson: JSON.stringify(input.scope),
        rewardTiersJson: JSON.stringify(input.rewardTiers),
        allocatedBudget: input.allocatedBudget,
        tokenAddress: input.tokenAddress ?? DEFAULT_TOKEN,
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw conflict("SLUG_TAKEN", `slug ${input.slug} is already taken`);
    }
    throw e;
  }
}

export async function listPrograms(filter?: { status?: string }) {
  const programs = await prisma.program.findMany({
    where: filter?.status ? { status: filter.status } : undefined,
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { reports: true } } },
  });
  return programs.map((p) => ({
    ...p,
    scope: JSON.parse(p.scopeJson),
    rewardTiers: JSON.parse(p.rewardTiersJson),
    reportCount: p._count.reports,
  }));
}

export async function getProgram(id: string) {
  const program = await prisma.program.findUnique({
    where: { id },
    include: { reports: { orderBy: { createdAt: "desc" } }, _count: { select: { reports: true } } },
  });
  if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${id} not found`);
  const payouts = await prisma.payout.findMany({ where: { programId: id }, orderBy: { createdAt: "desc" } });
  const spent = payouts.filter((p) => p.status !== "FAILED").reduce((a, p) => a + BigInt(p.totalAmount), 0n);
  return {
    ...program,
    scope: JSON.parse(program.scopeJson),
    rewardTiers: JSON.parse(program.rewardTiersJson),
    reports: program.reports.map((r) => ({ ...r, embargo: embargoState(r) })),
    payouts,
    budget: { allocated: program.allocatedBudget, committed: spent.toString(), remaining: (BigInt(program.allocatedBudget) - spent).toString() },
  };
}

// ---------- Reports ----------

export async function submitReport(
  programId: string,
  input: {
    title: string;
    severity: string;
    pocSummary: string;
    payoutMode: string;
    recipientAddress: string;
    recipientInfoRaw?: string;
  },
) {
  const program = await prisma.program.findUnique({ where: { id: programId } });
  if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${programId} not found`);
  if (program.status !== "ACTIVE") throw conflict("PROGRAM_NOT_ACTIVE", `program status ${program.status}`);
  const tiers = JSON.parse(program.rewardTiersJson) as Record<string, string>;
  if (!tiers[input.severity]) throw badRequest("TIER_NOT_OFFERED", `program does not offer severity ${input.severity}`);
  return prisma.report.create({
    data: {
      programId,
      title: input.title,
      severity: input.severity,
      pocSummary: input.pocSummary,
      payoutMode: input.payoutMode,
      recipientAddress: input.recipientAddress,
      recipientInfoRaw: input.recipientInfoRaw ?? null,
    },
  });
}

export async function listReports(filter: { programId?: string; status?: string }) {
  return prisma.report.findMany({
    where: { programId: filter.programId, status: filter.status },
    orderBy: { createdAt: "desc" },
  });
}

export async function getReport(id: string) {
  const report = await prisma.report.findUnique({ where: { id } });
  if (!report) throw notFound("REPORT_NOT_FOUND", `report ${id} not found`);
  const logs = await prisma.approvalLog.findMany({ where: { entityId: id }, orderBy: { timestamp: "asc" } });
  return { ...report, embargo: embargoState(report), approvalLogs: logs };
}

export async function triageReport(
  id: string,
  input: { action: TriageAction; releaseAt?: string; reason?: string },
  actor: { role: Role; address: string | null },
) {
  const report = await prisma.report.findUnique({ where: { id } });
  if (!report) throw notFound("REPORT_NOT_FOUND", `report ${id} not found`);
  if (report.payoutId && input.action !== "RELEASE") {
    throw conflict("REPORT_IN_PAYOUT", `report ${id} is already in payout ${report.payoutId}`);
  }
  const releaseAt = input.releaseAt ? new Date(input.releaseAt) : undefined;
  const { to } = applyTriageAction(report, input.action, actor.role, { releaseAt, reason: input.reason });

  const updated = await prisma.$transaction(async (tx) => {
    const r = await tx.report.update({
      where: { id },
      // EMBARGO sets releaseAt; EARLY_RELEASE lifts the embargo (releaseAt = now)
      data: {
        status: to,
        ...(input.action === "EMBARGO" ? { releaseAt } : {}),
        ...(input.action === "EARLY_RELEASE" ? { releaseAt: new Date() } : {}),
      },
    });
    await tx.approvalLog.create({
      data: {
        entityId: id,
        actorRole: actor.role,
        actorAddress: actor.address,
        action: input.reason ? `${input.action}: ${input.reason}` : input.action,
      },
    });
    return r;
  });
  return { ...updated, embargo: embargoState(updated) };
}

// ---------- Payouts ----------

export async function createPayout(
  input: { programId: string; reportIds: string[]; mode: import("./constants").PayoutMode; txCompletionTime?: string },
  actor: { role: Role; address: string | null },
) {
  if (actor.role !== "FINANCE") throw new AppError("ROLE_NOT_ALLOWED", "payout is FINANCE-only", 403);
  const program = await prisma.program.findUnique({ where: { id: input.programId } });
  if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${input.programId} not found`);
  if (program.status !== "ACTIVE") throw conflict("PROGRAM_NOT_ACTIVE", `program status ${program.status}`);

  const reports = await prisma.report.findMany({ where: { id: { in: input.reportIds } } });
  if (reports.length !== input.reportIds.length) {
    const missing = input.reportIds.filter((id) => !reports.some((r) => r.id === id));
    throw notFound("REPORT_NOT_FOUND", `reports not found: ${missing.join(", ")}`);
  }

  const active = await prisma.payout.findMany({ where: { programId: program.id, status: { not: "FAILED" } } });
  const spentSoFar = active.reduce((a, p) => a + BigInt(p.totalAmount), 0n);

  const plan = planPayout({ program, reports, spentSoFar, mode: input.mode });
  const completion = input.txCompletionTime ? new Date(input.txCompletionTime) : undefined;
  if (completion && completion.getTime() <= Date.now()) throw badRequest("COMPLETION_IN_PAST", "txCompletionTime must be in the future");

  const payout = await prisma.payout.create({
    data: {
      programId: program.id,
      reportIdsJson: JSON.stringify(input.reportIds),
      recipientsJson: JSON.stringify(plan.recipients),
      totalAmount: plan.totalAmount,
      tokenAddress: plan.tokenAddress,
      chainId: plan.chainId,
      mode: plan.mode,
      txCompletionTime: completion,
      status: "CREATED",
    },
  });

  const adapter = getAdapter();
  try {
    if (plan.mode === "PRIVATE_SEND_BATCH") {
      const rs = plan.recipients as { address: string; amount: string }[];
      const res = await adapter.privateSendBatch({
        chainId: plan.chainId,
        token: plan.tokenAddress,
        recipients: rs.map((r) => r.address),
        amounts: rs.map((r) => r.amount),
        completionUnixSec: completion ? Math.floor(completion.getTime() / 1000) : undefined,
      });
      const updated = await prisma.$transaction(async (tx) => {
        for (const reportId of input.reportIds) await tx.report.update({ where: { id: reportId }, data: { payoutId: payout.id } });
        await tx.approvalLog.create({
          data: { entityId: payout.id, actorRole: actor.role, actorAddress: actor.address, action: `EXECUTE ${plan.mode}` },
        });
        return tx.payout.update({
          where: { id: payout.id },
          data: { status: "PENDING", depositTxHash: res.depositTxHash, scheduleId: res.scheduleId },
        });
      });
      return updated;
    }

    // Mode B: single report, tx hash returned directly
    const r = plan.recipients[0] as { recipientInfoRaw: string; amount: string };
    const res =
      plan.mode === "PRIVATE_TRANSFER"
        ? await adapter.privateTransfer({ chainId: plan.chainId, token: plan.tokenAddress, amount: r.amount, recipientInfoRaw: r.recipientInfoRaw })
        : await adapter.depositForOther({ chainId: plan.chainId, token: plan.tokenAddress, amount: r.amount, recipientInfoRaw: r.recipientInfoRaw });
    const updated = await prisma.$transaction(async (tx) => {
      await tx.report.update({ where: { id: input.reportIds[0] }, data: { payoutId: payout.id, status: "PAID" } });
      await tx.approvalLog.create({
        data: { entityId: payout.id, actorRole: actor.role, actorAddress: actor.address, action: `EXECUTE ${plan.mode}` },
      });
      return tx.payout.update({ where: { id: payout.id }, data: { status: "COMPLETED", txHash: res.txHash } });
    });
    return updated;
  } catch (e) {
    await prisma.payout.update({ where: { id: payout.id }, data: { status: "FAILED" } });
    throw new AppError("ADAPTER_ERROR", `adapter failed: ${(e as Error).message}`, 502);
  }
}

export async function pollPayout(id: string) {
  const payout = await prisma.payout.findUnique({ where: { id } });
  if (!payout) throw notFound("PAYOUT_NOT_FOUND", `payout ${id} not found`);
  if (payout.status !== "PENDING" || !payout.scheduleId) return payout;

  const adapter = getAdapter();
  let status;
  try {
    status = await adapter.getSendStatus(payout.scheduleId);
  } catch (e) {
    // Hinkal API may return a transient 5xx — never crash the poller
    throw new AppError("STATUS_UNAVAILABLE", `schedule status unavailable: ${(e as Error).message}`, 502);
  }
  const items = status.transactions ?? [];
  const all = (s: string) => items.length > 0 && items.every((t) => t.status === s);
  const failed = items.some((t) => t.status === "failed" || t.status === "deposit_failed");
  const txHash = items.find((t) => t.txHash)?.txHash ?? null;

  if (failed) {
    return prisma.payout.update({ where: { id }, data: { status: "FAILED", txHash } });
  }
  if (all("completed")) {
    const reportIds = JSON.parse(payout.reportIdsJson) as string[];
    return prisma.$transaction(async (tx) => {
      for (const reportId of reportIds) await tx.report.update({ where: { id: reportId }, data: { status: "PAID" } });
      return tx.payout.update({ where: { id }, data: { status: "COMPLETED", txHash } });
    });
  }
  const latest = items[items.length - 1];
  return { ...payout, tracker: { status: latest?.status ?? "pending", items } };
}

export async function listPayouts(filter: { programId?: string }) {
  return prisma.payout.findMany({ where: { programId: filter.programId }, orderBy: { createdAt: "desc" } });
}

// ---------- Audit (selective disclosure) ----------

export async function auditSummary(viewingKey: string, chainId = BNB_CHAIN_ID) {
  const adapter = getAdapter();
  let balances: unknown;
  let balanceError: string | null = null;
  try {
    balances = await adapter.readOnlyBalances(viewingKey, chainId);
  } catch (e) {
    balances = [];
    balanceError = (e as Error).message;
  }
  const payouts = await prisma.payout.findMany({
    where: { chainId, status: "COMPLETED" },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, programId: true, mode: true, totalAmount: true, tokenAddress: true, txHash: true, depositTxHash: true, createdAt: true },
  });
  return {
    chainId,
    adapter: adapter.kind,
    viewingKeyAccepted: true,
    note: adapter.kind === "mock" ? "mock adapter — private balances are not available in this mode" : null,
    privateBalances: balances,
    balanceError,
    publicPayoutLedger: payouts,
  };
}
