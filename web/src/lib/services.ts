import { ethers } from "ethers";
import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { AppError, badRequest, conflict, forbidden, notFound } from "./errors";
import { embargoState } from "./embargo";
import { applyTriageAction, type TriageAction } from "./triage";
import { planPayout, parseRewardTiers, payoutStatusFromItems, type ReportForPayout } from "./payout";
import { getAdapter } from "./hinkal";
import { appendApproval } from "./approval";
import { isStaff, type SessionInfo } from "./auth";
import { publicProgram, publicReport, privateReport, publicPayout, privatePayout } from "./dto";
import { BNB_CHAIN_ID, DEFAULT_TOKEN, type Role } from "./constants";

const CONFIRMATIONS_REQUIRED = Number(process.env.CONFIRMATIONS_REQUIRED || 2);

function assertStaff(s: SessionInfo): void {
  if (!isStaff(s.role)) throw forbidden("ROLE_NOT_ALLOWED", "staff role required");
}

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
          ownerWallet: session.address, // owner is the signed-in wallet, never a client-supplied string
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

export async function activateProgram(id: string, fundingTxHash: string | undefined, session: SessionInfo) {
  const program = await prisma.program.findUnique({ where: { id } });
  if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${id} not found`);
  if (program.ownerWallet.toLowerCase() !== session.address.toLowerCase()) {
    throw forbidden("NOT_OWNER", "only the program owner wallet can activate it");
  }
  if (program.status !== "PENDING_FUNDING") throw conflict("BAD_STATUS", `program status is ${program.status}`);
  const adapter = getAdapter();
  if (adapter.kind === "sdk") {
    if (!fundingTxHash) throw badRequest("FUNDING_TX_REQUIRED", "fundingTxHash is required to activate on mainnet");
    const receipt = await adapter.getTransactionReceipt(fundingTxHash);
    if (!receipt.found || !receipt.success) throw conflict("FUNDING_NOT_VERIFIED", "funding transaction not found or failed on-chain");
  }
  return prisma.$transaction(async (tx) => {
    const updated = await tx.program.update({
      where: { id },
      data: { status: "ACTIVE", activatedAt: new Date(), fundingTxHash: fundingTxHash ?? null },
    });
    await appendApproval(tx, { entityId: id, actorRole: session.role, actorAddress: session.address, action: "PROGRAM_ACTIVATED" });
    return updated;
  });
}

export async function listPrograms(filter?: { status?: string }) {
  const programs = await prisma.program.findMany({
    where: filter?.status ? { status: filter.status } : undefined,
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { reports: true } } },
  });
  return programs.map(publicProgram);
}

export async function getProgram(id: string) {
  const program = await prisma.program.findUnique({
    where: { id },
    include: { reports: { orderBy: { createdAt: "desc" } }, _count: { select: { reports: true } } },
  });
  if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${id} not found`);
  const payouts = await prisma.payout.findMany({ where: { programId: id }, orderBy: { createdAt: "desc" } });
  const committed = await committedAmount(id);
  const allocated = BigInt(program.allocatedBudget);
  return {
    ...publicProgram(program),
    reports: program.reports.map((r) => ({ ...publicReport(r), embargo: r.status === "EMBARGOED" ? { payable: false, msRemaining: embargoState(r).msRemaining, releaseAt: embargoState(r).releaseAt } : embargoState(r) })),
    payouts: payouts.map(publicPayout),
    budget: { allocated: program.allocatedBudget, committed: committed.toString(), remaining: (allocated - committed).toString() },
  };
}

async function committedAmount(programId: string): Promise<bigint> {
  const items = await prisma.payoutItem.findMany({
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

function recipientOwnershipMessage(programId: string, recipientAddress: string, title: string): string {
  return ["Pongo payout recipient", `Program: ${programId}`, `Recipient: ${recipientAddress.toLowerCase()}`, `Title: ${title}`].join("\n");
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

  // recipient address ownership proof (EIP-191) when the recipient differs from the signed-in reporter
  if (input.recipientAddress && input.recipientAddress.toLowerCase() !== session.address.toLowerCase()) {
    if (!input.recipientSignature) throw forbidden("RECIPIENT_PROOF_REQUIRED", "recipientAddress differs from your session wallet; provide recipientSignature");
    let recovered: string;
    try {
      recovered = ethers.verifyMessage(recipientOwnershipMessage(programId, input.recipientAddress, input.title), input.recipientSignature);
    } catch {
      throw forbidden("RECIPIENT_PROOF_INVALID", "recipientSignature is not a valid signature");
    }
    if (recovered.toLowerCase() !== input.recipientAddress.toLowerCase()) {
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
    await tx.rewardAllocation.create({
      data: { reportId: r.id, ...defaultAllocation(r, tiers[input.severity]) },
    });
    await appendApproval(tx, { entityId: r.id, actorRole: session.role, actorAddress: session.address, action: "REPORT_SUBMITTED" });
    return r;
  });
  return privateReport({ ...report, embargo: embargoState(report) });
}

export async function listReports(filter: { programId?: string; status?: string }, session: SessionInfo | null) {
  const reports = await prisma.report.findMany({
    where: { programId: filter.programId, status: filter.status },
    orderBy: { createdAt: "desc" },
  });
  if (session && isStaff(session.role)) return reports.map((r) => privateReport({ ...r, embargo: embargoState(r) }));
  return reports.map(publicReport);
}

function reportInclude() {
  return {
    allocations: { orderBy: { createdAt: "asc" as const } },
    approvalLogs: false as const,
  };
}

export async function getReport(id: string, session: SessionInfo | null) {
  const report = await prisma.report.findUnique({ where: { id }, include: { allocations: true } });
  if (!report) throw notFound("REPORT_NOT_FOUND", `report ${id} not found`);
  const canSeePrivate = !!session && (isStaff(session.role) || session.address.toLowerCase() === report.reporterAddress.toLowerCase());
  if (!canSeePrivate) return publicReport(report);

  const logs = await prisma.approvalLog.findMany({ where: { entityId: id }, orderBy: { timestamp: "asc" } });
  const paidItems = await prisma.payoutItem.findMany({ where: { allocationId: { in: report.allocations.map((a) => a.id) } } });
  return privateReport({
    ...report,
    embargo: embargoState(report),
    allocations: report.allocations.map((a) => {
      const item = paidItems.find((i) => i.allocationId === a.id);
      return { id: a.id, role: a.role, recipientAddress: a.recipientAddress, recipientInfoRaw: a.recipientInfoRaw, amount: a.amount, payoutItemStatus: item?.status ?? null, payoutId: item?.payoutId ?? null, txHash: item?.txHash ?? null };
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
  if (input.action === "EMBARGO" && input.severity) {
    if (!tiers[input.severity]) throw badRequest("TIER_NOT_OFFERED", `program does not offer severity ${input.severity}`);
    newSeverity = input.severity;
  }
  const finalSeverity = newSeverity ?? report.severity;

  const updated = await prisma.$transaction(async (tx) => {
    const paid = await tx.payoutItem.count({ where: { allocationId: { in: report.allocations.map((a) => a.id) } } });
    if (paid === 0 && (newSeverity || report.allocations.length === 0)) {
      // (re)build the default single FINDER allocation for the final severity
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

export async function setAllocations(
  reportId: string,
  input: { allocations: { role: string; amount: string; recipientAddress?: string; recipientInfoRaw?: string }[] },
  session: SessionInfo,
) {
  if (session.role !== "SECURITY_LEAD") throw forbidden("ROLE_NOT_ALLOWED", "only SECURITY_LEAD can set reward allocations");
  const report = await prisma.report.findUnique({ where: { id: reportId }, include: { allocations: true, program: true } });
  if (!report) throw notFound("REPORT_NOT_FOUND", `report ${reportId} not found`);
  if (["PAID", "REJECTED", "SUBMITTED", "TRIAGING"].includes(report.status)) {
    throw conflict("BAD_STATUS", `allocations can only be set on EMBARGOED/READY reports (current: ${report.status})`);
  }
  if (report.payoutId) throw conflict("REPORT_IN_PAYOUT", "report already has a payout");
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
      if (!a.recipientAddress || !/^0x[a-fA-F0-9]{40}$/.test(a.recipientAddress)) throw conflict("RECIPIENT_ADDRESS_REQUIRED", "PUBLIC_ROUTING allocation needs a public recipientAddress");
      if (a.recipientInfoRaw) throw conflict("MODE_MISMATCH", "PUBLIC_ROUTING allocation must not include recipientInfoRaw");
    } else {
      if (!a.recipientInfoRaw) throw conflict("RECIPIENT_INFO_REQUIRED", "SHIELDED_BALANCE allocation needs recipientInfoRaw");
      if (a.recipientAddress) throw conflict("MODE_MISMATCH", "SHIELDED_BALANCE allocation must not include a public address");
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

// ---------- Payouts ----------

export async function createPayout(
  input: { programId: string; reportIds: string[]; mode: import("./constants").PayoutMode; txCompletionTime?: string },
  session: SessionInfo,
) {
  if (session.role !== "FINANCE") throw forbidden("ROLE_NOT_ALLOWED", "payout is FINANCE-only");
  const program = await prisma.program.findUnique({ where: { id: input.programId } });
  if (!program) throw notFound("PROGRAM_NOT_FOUND", `program ${input.programId} not found`);
  if (program.status !== "ACTIVE") throw conflict("PROGRAM_NOT_ACTIVE", `program status ${program.status}`);

  const reports = await prisma.report.findMany({ where: { id: { in: input.reportIds } }, include: { allocations: true } });
  if (reports.length !== input.reportIds.length) {
    const missing = input.reportIds.filter((id) => !reports.some((r) => r.id === id));
    throw notFound("REPORT_NOT_FOUND", `reports not found: ${missing.join(", ")}`);
  }
  const spentSoFar = await committedAmount(program.id);
  const plan = planPayout({ program, reports: reports as ReportForPayout[], spentSoFar, mode: input.mode });
  const completion = input.txCompletionTime ? new Date(input.txCompletionTime) : undefined;
  if (completion && completion.getTime() <= Date.now()) throw badRequest("COMPLETION_IN_PAST", "txCompletionTime must be in the future");

  // Idempotency guard: allocationId is unique on PayoutItem; a second attempt for the same allocation is rejected.
  const existing = await prisma.payoutItem.findMany({ where: { allocationId: { in: plan.items.map((i) => i.allocationId) } }, include: { payout: true } });
  if (existing.length > 0) throw conflict("ALREADY_PAID", `allocation ${existing[0].allocationId} already has payout item ${existing[0].id}`);

  let payout;
  try {
    payout = await prisma.$transaction(async (tx) => {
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
              recipientAddress: i.recipientAddress ?? null,
              recipientInfoRaw: i.recipientInfoRaw ?? null,
              amount: i.amount,
              status: "CREATED",
            })),
          },
        },
        include: { items: true },
      });
      for (const reportId of plan.reportIds) await tx.report.update({ where: { id: reportId }, data: { payoutId: created.id } });
      await appendApproval(tx, { entityId: created.id, actorRole: session.role, actorAddress: session.address, action: `PAYOUT_CREATED ${plan.mode}` });
      return created;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw conflict("ALREADY_PAID", "an allocation in this payout was already paid");
    throw e;
  }

  const adapter = getAdapter();
  try {
    if (plan.mode === "PRIVATE_SEND_BATCH") {
      const addresses = plan.items.map((i) => i.recipientAddress as string);
      const res = await adapter.privateSendBatch({
        chainId: plan.chainId,
        token: plan.tokenAddress,
        recipients: addresses,
        amounts: plan.items.map((i) => i.amount),
        completionUnixSec: completion ? Math.floor(completion.getTime() / 1000) : undefined,
      });
      const updated = await prisma.$transaction(async (tx) => {
        await tx.payoutItem.updateMany({ where: { payoutId: payout.id }, data: { status: "PENDING" } });
        const p = await tx.payout.update({ where: { id: payout.id }, data: { status: "PENDING", depositTxHash: res.depositTxHash, scheduleId: res.scheduleId }, include: { items: true } });
        await appendApproval(tx, { entityId: payout.id, actorRole: session.role, actorAddress: session.address, action: "PAYOUT_PENDING_RELAYER" });
        return p;
      });
      return privatePayout(updated);
    }

    const item = plan.items[0];
    const res =
      plan.mode === "PRIVATE_TRANSFER"
        ? await adapter.privateTransfer({ chainId: plan.chainId, token: plan.tokenAddress, amount: item.amount, recipientInfoRaw: item.recipientInfoRaw as string })
        : await adapter.depositForOther({ chainId: plan.chainId, token: plan.tokenAddress, amount: item.amount, recipientInfoRaw: item.recipientInfoRaw as string });
    const updated = await prisma.$transaction(async (tx) => {
      await tx.payoutItem.update({ where: { id: (await tx.payoutItem.findFirstOrThrow({ where: { payoutId: payout.id } })).id }, data: { status: "SENT", txHash: res.txHash } });
      const p = await tx.payout.update({ where: { id: payout.id }, data: { status: "PENDING", txHash: res.txHash }, include: { items: true } });
      await appendApproval(tx, { entityId: payout.id, actorRole: session.role, actorAddress: session.address, action: "PAYOUT_SENT_AWAITING_RECEIPT" });
      return p;
    });
    return privatePayout(updated);
  } catch (e) {
    // Outcome is unknown (timeout / ambiguous broadcast): never mark FAILED, reconcile instead of losing track.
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
  let tracker: { status: string; items: unknown } | undefined;

  if (payout.mode === "PRIVATE_SEND_BATCH" && payout.scheduleId) {
    let st;
    try {
      st = await adapter.getSendStatus(payout.scheduleId);
    } catch (e) {
      throw new AppError("STATUS_UNAVAILABLE", `schedule status unavailable: ${(e as Error).message}`, 502);
    }
    tracker = { status: st.transactions.at(-1)?.status ?? "pending", items: st.transactions };
    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < payout.items.length; i++) {
        const item = payout.items[i];
        const leg = st.transactions[i];
        if (!leg) continue;
        const mapped =
          leg.status === "completed" ? "COMPLETED" : leg.status === "failed" || leg.status === "deposit_failed" ? "FAILED" : leg.status === "sent_on_chain" ? "SENT" : "PENDING";
        if (item.status === "FAILED" || item.status === "COMPLETED") continue; // terminal per-leg states never downgrade
        await tx.payoutItem.update({ where: { id: item.id }, data: { status: mapped, txHash: leg.txHash ?? item.txHash } });
      }
    });
  } else {
    for (const item of payout.items) {
      if (item.status === "COMPLETED" || item.status === "FAILED" || !item.txHash) continue;
      const receipt = await adapter.getTransactionReceipt(item.txHash);
      if (receipt.found && receipt.success && receipt.confirmations >= CONFIRMATIONS_REQUIRED) {
        await prisma.payoutItem.update({ where: { id: item.id }, data: { status: "COMPLETED" } });
      } else if (receipt.found && !receipt.success) {
        await prisma.payoutItem.update({ where: { id: item.id }, data: { status: "FAILED" } });
      } else if (receipt.found) {
        await prisma.payoutItem.update({ where: { id: item.id }, data: { status: "SENT" } });
      }
      tracker = { status: receipt.found ? (receipt.success ? "sent_on_chain" : "failed") : "pending", items: [receipt] };
    }
  }

  const final = await prisma.$transaction(async (tx) => {
    const items = await tx.payoutItem.findMany({ where: { payoutId: id }, include: { allocation: true } });
    const status = payoutStatusFromItems(items);
    const p = await tx.payout.update({ where: { id }, data: { status }, include: { items: true } });
    const reportIds = JSON.parse(payout.reportIdsJson) as string[];
    for (const reportId of reportIds) {
      const reportItems = items.filter((i) => i.allocation.reportId === reportId);
      const allCompleted = reportItems.length > 0 && reportItems.every((i) => i.status === "COMPLETED");
      const allFailed = reportItems.length > 0 && reportItems.every((i) => i.status === "FAILED");
      if (allCompleted) await tx.report.update({ where: { id: reportId }, data: { status: "PAID" } });
      else if (allFailed) await tx.report.update({ where: { id: reportId }, data: { payoutId: null } }); // failed-before-send legs free the report for a retry
    }
    await appendApproval(tx, { entityId: id, actorRole: session.role, actorAddress: session.address, action: `PAYOUT_POLL: ${status}` });
    return p;
  });
  return { ...privatePayout(final), ...(tracker ? { tracker } : {}) };
}

export async function listPayouts(filter: { programId?: string }, session: SessionInfo | null) {
  const payouts = await prisma.payout.findMany({ where: { programId: filter.programId }, orderBy: { createdAt: "desc" }, include: { items: true } });
  return session && isStaff(session.role) ? payouts.map(privatePayout) : payouts.map(publicPayout);
}

export async function getPayout(id: string, session: SessionInfo | null) {
  const payout = await prisma.payout.findUnique({ where: { id }, include: { items: true } });
  if (!payout) throw notFound("PAYOUT_NOT_FOUND", `payout ${id} not found`);
  return session && isStaff(session.role) ? privatePayout(payout) : publicPayout(payout);
}

// ---------- Audit (selective disclosure) ----------

export async function auditVerify(viewingKey: string, chainId = BNB_CHAIN_ID) {
  const adapter = getAdapter();
  let state: "FORMAT_VALID" | "BALANCES_VERIFIED" = "FORMAT_VALID";
  let initialized = false;
  let balancesVerified = false;
  let balances: unknown = [];
  let error: string | null = null;
  try {
    balances = await adapter.readOnlyBalances(viewingKey, chainId);
    if (adapter.kind === "sdk") {
      initialized = true;
      balancesVerified = true;
      state = "BALANCES_VERIFIED";
    }
  } catch (e) {
    error = (e as Error).message;
  }
  const payouts = await prisma.payout.findMany({ where: { chainId, status: "COMPLETED" }, orderBy: { createdAt: "desc" }, take: 50 });
  return {
    state,
    formatValid: true,
    initialized,
    balancesVerified,
    adapter: adapter.kind,
    chainId,
    note: adapter.kind === "mock" ? "format valid only — mock adapter cannot verify the key cryptographically" : null,
    privateBalances: balances,
    error,
    publicPayoutLedger: payouts.map(publicPayout),
  };
}
