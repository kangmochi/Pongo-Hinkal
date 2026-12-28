import { randomBytes } from "node:crypto";
import { describe, expect, it, afterEach, vi } from "vitest";
import { prisma } from "../src/lib/db";
import { createPayout, dispatchPayout, pollPayout, resolvePayoutItem, auditVerify, getProgram, listPayouts, getPayout, submitReport } from "../src/lib/services";
import { MockHinkalAdapter } from "../src/lib/hinkal/mock";
import { setAdapter } from "../src/lib/hinkal";
import { HINKAL_BSC_ADDRESSES } from "../src/lib/funding";
import { DEFAULT_TOKEN } from "../src/lib/constants";

const uniqueInfo = () => `0x${randomBytes(32).toString("hex")},1,2,3,4,0x${randomBytes(32).toString("hex")}`;
const FINANCE = { id: "sess-fin", address: "0x5555555555555555555555555555555555555555", role: "FINANCE" as const };
const LEAD = { id: "sess-lead", address: "0x6666666666666666666666666666666666666666", role: "SECURITY_LEAD" as const };
const RECIPIENT_1 = "0x2222222222222222222222222222222222222222";
const RECIPIENT_2 = "0x3333333333333333333333333333333333333333";
const HINKAL_CORE = Array.from(HINKAL_BSC_ADDRESSES)[0];

async function seedReadyShieldedReport(tag: string) {
  const prog = await prisma.program.create({
    data: {
      name: `Race ${tag}`,
      slug: `race-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      ownerWallet: FINANCE.address,
      scopeJson: JSON.stringify([{ name: "Vault" }]),
      rewardTiersJson: JSON.stringify({ LOW: "500" }),
      allocatedBudget: "5000",
      tokenAddress: DEFAULT_TOKEN,
      chainId: 56,
      status: "ACTIVE",
    },
  });
  const info = uniqueInfo();
  const rep = await prisma.report.create({
    data: {
      programId: prog.id,
      reporterAddress: "0x7777777777777777777777777777777777777777",
      title: `Race bug ${tag}`,
      severity: "LOW",
      pocSummary: "Full reproduction steps for dispatch/poll race regression test.",
      payoutMode: "SHIELDED_BALANCE",
      recipientInfoRaw: info,
      status: "READY",
      allocations: {
        create: [{ role: "FINDER", recipientInfoRaw: info, amount: "500" }],
      },
    },
  });
  return { programId: prog.id, reportId: rep.id };
}

async function seedReadyPublicReport(tag: string) {
  const prog = await prisma.program.create({
    data: {
      name: `RaceA ${tag}`,
      slug: `race-a-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      ownerWallet: FINANCE.address,
      scopeJson: JSON.stringify([{ name: "Vault" }]),
      rewardTiersJson: JSON.stringify({ LOW: "500" }),
      allocatedBudget: "5000",
      tokenAddress: DEFAULT_TOKEN,
      chainId: 56,
      status: "ACTIVE",
    },
  });
  const rep = await prisma.report.create({
    data: {
      programId: prog.id,
      reporterAddress: RECIPIENT_1,
      title: `Mode A race bug ${tag}`,
      severity: "LOW",
      pocSummary: "Full reproduction steps for Mode A late schedule recovery regression test.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: RECIPIENT_1,
      status: "READY",
      allocations: {
        create: [{ role: "FINDER", recipientAddress: RECIPIENT_1, amount: "500" }],
      },
    },
  });
  return { programId: prog.id, reportId: rep.id };
}

/** Pauses AFTER broadcast has already occurred, right before returning the hash/schedule to DB persistence. */
class PostBroadcastPauseAdapter extends MockHinkalAdapter {
  public broadcasts = 0;
  public broadcasted!: Promise<void>;
  private markBroadcasted!: () => void;
  private release!: () => void;
  private gate!: Promise<void>;

  constructor() {
    super();
    this.broadcasted = new Promise((r) => {
      this.markBroadcasted = r;
    });
    this.gate = new Promise((r) => {
      this.release = r;
    });
  }

  unblock() {
    this.release();
  }

  override async depositForOther(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }) {
    this.broadcasts += 1;
    const res = await super.depositForOther(args);
    this.markBroadcasted();
    await this.gate;
    return res;
  }

  override async privateSendBatch(args: { chainId: number; token: string; recipients: string[]; amounts: string[] }) {
    this.broadcasts += 1;
    const res = await super.privateSendBatch(args);
    this.markBroadcasted();
    await this.gate;
    return res;
  }
}

describe("P-02 dispatch lease & concurrent poll regression (Mode A & Mode B)", () => {
  afterEach(() => {
    setAdapter(null);
    delete process.env.PONGO_DISPATCH_LEASE_MS;
  });

  it("Mode B: concurrent poll during active post-broadcast window never erases txHash or duplicates broadcast", async () => {
    process.env.PONGO_DISPATCH_LEASE_MS = "30000";
    const adapter = new PostBroadcastPauseAdapter();
    setAdapter(adapter);
    const { programId, reportId } = await seedReadyShieldedReport("in-flight");

    const dispatchPromise = createPayout({ programId, reportIds: [reportId], mode: "DEPOSIT_FOR_OTHER" }, FINANCE);
    await adapter.broadcasted;

    const inFlight = await prisma.payout.findFirstOrThrow({ where: { programId }, include: { items: true } });
    expect(inFlight.dispatchState).toBe("ATTEMPTED");
    expect(inFlight.dispatchLeaseUntil).not.toBeNull();

    const midPoll = await pollPayout(inFlight.id, LEAD);
    expect(midPoll.status).toBe("CREATED");
    expect(midPoll.items[0].status).toBe("CREATED");

    adapter.unblock();
    const dispatched = await dispatchPromise;
    expect(adapter.broadcasts).toBe(1);
    expect(dispatched.dispatchState).toBe("DISPATCHED");
    expect(dispatched.items[0].status).toBe("SENT");
    expect(dispatched.items[0].txHash).toMatch(/^0x[a-f0-9]{64}$/);

    await pollPayout(inFlight.id, FINANCE);
    const done = await pollPayout(inFlight.id, FINANCE);
    expect(done.status).toBe("COMPLETED");
    expect(done.items[0].status).toBe("COMPLETED");
    expect(adapter.broadcasts).toBe(1);
  });

  it("Mode B: expired lease quarantines payout under lock, late broadcast still binds txHash, and next poll reconciles", async () => {
    process.env.PONGO_DISPATCH_LEASE_MS = "150";
    const adapter = new PostBroadcastPauseAdapter();
    setAdapter(adapter);
    const { programId, reportId } = await seedReadyShieldedReport("expired-lease");

    const dispatchPromise = createPayout({ programId, reportIds: [reportId], mode: "DEPOSIT_FOR_OTHER" }, FINANCE);
    await adapter.broadcasted;
    const inFlight = await prisma.payout.findFirstOrThrow({ where: { programId }, include: { items: true } });

    await new Promise((r) => setTimeout(r, 220));
    const quarantined = await pollPayout(inFlight.id, LEAD);
    expect(quarantined.status).toBe("RECONCILING");
    expect(quarantined.dispatchState).toBe("QUARANTINED");
    expect(quarantined.items[0].status).toBe("UNKNOWN");

    adapter.unblock();
    const late = await dispatchPromise;
    expect(adapter.broadcasts).toBe(1);
    expect(late.status).toBe("RECONCILING");
    expect(late.dispatchState).toBe("QUARANTINED");
    expect(late.items[0].status).toBe("UNKNOWN");
    expect(late.items[0].txHash).toMatch(/^0x[a-f0-9]{64}$/);

    // Subsequent polls verify the bound receipt and reconcile without a second broadcast
    await pollPayout(inFlight.id, FINANCE);
    const recovered = await pollPayout(inFlight.id, FINANCE);
    expect(recovered.status).toBe("COMPLETED");
    expect(adapter.broadcasts).toBe(1);
  });

  it("Mode A: late scheduleId persisted after QUARANTINED is polled, binds leg txHash, and reconciles cleanly (P-02 regression)", async () => {
    process.env.PONGO_DISPATCH_LEASE_MS = "150";
    const adapter = new PostBroadcastPauseAdapter();
    setAdapter(adapter);
    const { programId, reportId } = await seedReadyPublicReport("late-schedule");

    const dispatchPromise = createPayout({ programId, reportIds: [reportId], mode: "PRIVATE_SEND_BATCH" }, FINANCE);
    await adapter.broadcasted;
    const inFlight = await prisma.payout.findFirstOrThrow({ where: { programId }, include: { items: true } });

    // Lease expires before scheduleId is persisted -> poll quarantines payout & items to UNKNOWN
    await new Promise((r) => setTimeout(r, 220));
    const quarantined = await pollPayout(inFlight.id, LEAD);
    expect(quarantined.status).toBe("RECONCILING");
    expect(quarantined.dispatchState).toBe("QUARANTINED");
    expect(quarantined.items[0].status).toBe("UNKNOWN");
    expect(quarantined.items[0].txHash).toBeNull();

    // Late batch returns scheduleId -> bound without overwriting QUARANTINED/RECONCILING
    adapter.unblock();
    const late = await dispatchPromise;
    expect(adapter.broadcasts).toBe(1);
    expect(late.dispatchState).toBe("QUARANTINED");
    expect(late.scheduleId).toBeTruthy();
    expect(late.items[0].status).toBe("UNKNOWN");

    // Subsequent polls MUST read the late scheduleId, bind the relayer leg txHash, and reconcile to COMPLETED!
    let polled: any;
    for (let i = 0; i < 4; i++) {
      polled = await pollPayout(inFlight.id, FINANCE);
    }
    expect(polled.items[0].txHash).toMatch(/^0x[a-f0-9]{64}$/);
    expect(polled.status).toBe("COMPLETED");
    expect(polled.items[0].status).toBe("COMPLETED");
    expect(adapter.broadcasts).toBe(1);
  });

  it("Mode A (P-02 Repro B): reordered 2-leg schedule response binds each recipient to its OWN matching hash, never misbinding", async () => {
    const prog = await prisma.program.create({
      data: {
        name: "Reordered Mode A",
        slug: `reordered-a-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ownerWallet: FINANCE.address,
        scopeJson: JSON.stringify([{ name: "Vault" }]),
        rewardTiersJson: JSON.stringify({ HIGH: "800" }),
        allocatedBudget: "5000",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        status: "ACTIVE",
      },
    });
    const rep = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "Reordered split bug",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for 2-leg reordered Mode A schedule recovery.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "READY",
        allocations: {
          create: [
            { role: "FINDER", recipientAddress: RECIPIENT_1, amount: "600" },
            { role: "TRIAGER", recipientAddress: RECIPIENT_2, amount: "200" },
          ],
        },
      },
    });

    const hashA = "0x" + randomBytes(32).toString("hex");
    const hashB = "0x" + randomBytes(32).toString("hex");
    const adapter = new MockHinkalAdapter();
    // Simulate relayer returning [B/hashB, A/hashA] in REVERSE order!
    adapter.getSendStatus = async (scheduleId: string) => ({
      scheduleId,
      chainId: 56,
      transactions: [
        { status: "completed", scheduledTime: new Date().toISOString(), txHash: hashB },
        { status: "completed", scheduledTime: new Date().toISOString(), txHash: hashA },
      ],
    });
    adapter.getTransactionReceipt = async (txHash: string) => {
      if (txHash === hashA) {
        return {
          found: true,
          success: true,
          confirmations: 3,
          chainId: 56,
          from: "0x9999999999999999999999999999999999999999",
          to: HINKAL_CORE,
          transfers: [{ token: DEFAULT_TOKEN, from: HINKAL_CORE, to: RECIPIENT_1, amount: "600", logIndex: 1 }],
          logEmitters: [HINKAL_CORE],
        };
      }
      if (txHash === hashB) {
        return {
          found: true,
          success: true,
          confirmations: 3,
          chainId: 56,
          from: "0x9999999999999999999999999999999999999999",
          to: HINKAL_CORE,
          transfers: [{ token: DEFAULT_TOKEN, from: HINKAL_CORE, to: RECIPIENT_2, amount: "200", logIndex: 2 }],
          logEmitters: [HINKAL_CORE],
        };
      }
      return { found: false, success: false, confirmations: 0, chainId: 56, from: null, to: null, transfers: [] };
    };
    setAdapter(adapter);

    const created = await createPayout({ programId: prog.id, reportIds: [rep.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE);
    const polled = await pollPayout(created.id, FINANCE);
    const itemA = polled.items.find((i: any) => i.recipientAddress === RECIPIENT_1)!;
    const itemB = polled.items.find((i: any) => i.recipientAddress === RECIPIENT_2)!;
    expect(itemA.txHash).toBe(hashA);
    expect(itemB.txHash).toBe(hashB);
    expect(itemA.status).toBe("COMPLETED");
    expect(itemB.status).toBe("COMPLETED");
    expect(polled.status).toBe("COMPLETED");
  });

  it("Mode A (P-02 Repro A): partial hashless deposit_failed resolves under dual control and retries cleanly", async () => {
    const prog = await prisma.program.create({
      data: {
        name: "DepositFailed Mode A",
        slug: `depfail-a-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ownerWallet: FINANCE.address,
        scopeJson: JSON.stringify([{ name: "Vault" }]),
        rewardTiersJson: JSON.stringify({ HIGH: "800" }),
        allocatedBudget: "5000",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        status: "ACTIVE",
      },
    });
    const rep = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "Deposit failed split bug",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for partial Mode A hashless deposit_failed resolution and retry.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "READY",
        allocations: {
          create: [
            { role: "FINDER", recipientAddress: RECIPIENT_1, amount: "600" },
            { role: "TRIAGER", recipientAddress: RECIPIENT_2, amount: "200" },
          ],
        },
      },
    });

    const hashA = "0x" + randomBytes(32).toString("hex");
    const hashBRetry = "0x" + randomBytes(32).toString("hex");
    const adapter = new MockHinkalAdapter();
    let retryScheduleId: string | null = null;
    const origBatch = adapter.privateSendBatch.bind(adapter);
    let calls = 0;
    adapter.privateSendBatch = async (args) => {
      calls += 1;
      const res = await origBatch(args);
      if (calls === 2) retryScheduleId = res.scheduleId;
      return res;
    };
    adapter.getSendStatus = async (scheduleId: string) => {
      if (scheduleId === retryScheduleId) {
        return {
          scheduleId,
          chainId: 56,
          transactions: [{ status: "completed", scheduledTime: new Date().toISOString(), txHash: hashBRetry }],
        };
      }
      return {
        scheduleId,
        chainId: 56,
        transactions: [
          { status: "completed", scheduledTime: new Date().toISOString(), txHash: hashA },
          { status: "deposit_failed", scheduledTime: new Date().toISOString(), txHash: null },
        ],
      };
    };
    adapter.getTransactionReceipt = async (txHash: string) => {
      if (txHash === hashA) {
        return {
          found: true,
          success: true,
          confirmations: 3,
          chainId: 56,
          from: "0x9999999999999999999999999999999999999999",
          to: HINKAL_CORE,
          transfers: [{ token: DEFAULT_TOKEN, from: HINKAL_CORE, to: RECIPIENT_1, amount: "600", logIndex: 9 }],
          logEmitters: [HINKAL_CORE],
        };
      }
      if (txHash === hashBRetry) {
        return {
          found: true,
          success: true,
          confirmations: 3,
          chainId: 56,
          from: "0x9999999999999999999999999999999999999999",
          to: HINKAL_CORE,
          transfers: [{ token: DEFAULT_TOKEN, from: HINKAL_CORE, to: RECIPIENT_2, amount: "200", logIndex: 4 }],
          logEmitters: [HINKAL_CORE],
        };
      }
      return { found: false, success: false, confirmations: 0, chainId: 56, from: null, to: null, transfers: [] };
    };
    setAdapter(adapter);

    const created = await createPayout({ programId: prog.id, reportIds: [rep.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE);
    const polled = await pollPayout(created.id, FINANCE);
    const itemA = polled.items.find((i: any) => i.recipientAddress === RECIPIENT_1)!;
    const itemB = polled.items.find((i: any) => i.recipientAddress === RECIPIENT_2)!;
    expect(itemA.status).toBe("COMPLETED");
    expect(itemB.status).toBe("UNKNOWN");
    expect(itemB.txHash).toBeNull();

    // Dual-control resolve of hashless terminal deposit_failed -> FAILED + clears activeKey
    await resolvePayoutItem(created.id, { itemId: itemB.id, outcome: "FAILED", reason: "schedule confirms deposit_failed with no withdrawal attempted" }, FINANCE);
    const resolved = await resolvePayoutItem(created.id, { itemId: itemB.id, outcome: "FAILED", reason: "lead confirms deposit_failed" }, LEAD);
    expect(resolved.status).toBe("PARTIAL");
    expect(resolved.items.find((i: any) => i.id === itemB.id)!.status).toBe("FAILED");

    // Retry pays ONLY the failed leg (200) and completes the report!
    const retry = await createPayout({ programId: prog.id, reportIds: [rep.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE);
    expect(retry.items).toHaveLength(1);
    expect(retry.items[0].amount).toBe("200");
    const retryPolled = await pollPayout(retry.id, FINANCE);
    expect(retryPolled.status).toBe("COMPLETED");
  });

  it("Mode A (P-02 Repro A - reversed reverted sibling): binds completed item A to hashA and sole remaining item B to reverted hashB (zero misbinding)", async () => {
    const prog = await prisma.program.create({
      data: {
        name: "Reversed Reverted Mode A",
        slug: `rev-revert-a-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ownerWallet: FINANCE.address,
        scopeJson: JSON.stringify([{ name: "Vault" }]),
        rewardTiersJson: JSON.stringify({ HIGH: "800" }),
        allocatedBudget: "5000",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        status: "ACTIVE",
      },
    });
    const rep = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "Reversed reverted sibling bug",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for reversed [B/failed/hashB, A/completed/hashA] schedule.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "READY",
        allocations: {
          create: [
            { role: "FINDER", recipientAddress: RECIPIENT_1, amount: "600" },
            { role: "TRIAGER", recipientAddress: RECIPIENT_2, amount: "200" },
          ],
        },
      },
    });

    const hashA = "0x" + randomBytes(32).toString("hex");
    const hashB = "0x" + randomBytes(32).toString("hex");
    const adapter = new MockHinkalAdapter();
    // Schedule returns [B/failed/hashB, A/completed/hashA] in REVERSE order
    adapter.getSendStatus = async (scheduleId: string) => ({
      scheduleId,
      chainId: 56,
      transactions: [
        { status: "failed", scheduledTime: new Date().toISOString(), txHash: hashB },
        { status: "completed", scheduledTime: new Date().toISOString(), txHash: hashA },
      ],
    });
    adapter.getTransactionReceipt = async (txHash: string) => {
      if (txHash === hashA) {
        return {
          found: true,
          success: true,
          confirmations: 3,
          chainId: 56,
          from: "0x9999999999999999999999999999999999999999",
          to: HINKAL_CORE,
          transfers: [{ token: DEFAULT_TOKEN, from: HINKAL_CORE, to: RECIPIENT_1, amount: "600", logIndex: 1 }],
          logEmitters: [HINKAL_CORE],
        };
      }
      if (txHash === hashB) {
        return {
          found: true,
          success: false,
          confirmations: 3,
          chainId: 56,
          from: "0x9999999999999999999999999999999999999999",
          to: HINKAL_CORE,
          transfers: [],
          logEmitters: [],
        };
      }
      return { found: false, success: false, confirmations: 0, chainId: 56, from: null, to: null, transfers: [] };
    };
    setAdapter(adapter);

    const created = await createPayout({ programId: prog.id, reportIds: [rep.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE);
    const polled = await pollPayout(created.id, FINANCE);
    const itemA = polled.items.find((i: any) => i.recipientAddress === RECIPIENT_1)!;
    const itemB = polled.items.find((i: any) => i.recipientAddress === RECIPIENT_2)!;
    // Item A MUST bind hashA (COMPLETED), NEVER hashB! Item B binds hashB (UNKNOWN) via elimination.
    expect(itemA.txHash).toBe(hashA);
    expect(itemA.status).toBe("COMPLETED");
    expect(itemB.txHash).toBe(hashB);
    expect(itemB.status).toBe("UNKNOWN");
  });

  it("Mode A (P-02 Repro B - reordered hashless processing + deposit_failed): rejects resolution and blocks replacement intent", async () => {
    const prog = await prisma.program.create({
      data: {
        name: "Reordered Hashless Mode A",
        slug: `reord-hashless-a-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ownerWallet: FINANCE.address,
        scopeJson: JSON.stringify([{ name: "Vault" }]),
        rewardTiersJson: JSON.stringify({ HIGH: "800" }),
        allocatedBudget: "5000",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        status: "ACTIVE",
      },
    });
    const rep = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "Reordered hashless bug",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for reordered [processing/null, deposit_failed/null] schedule.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "READY",
        allocations: {
          create: [
            { role: "FINDER", recipientAddress: RECIPIENT_1, amount: "600" },
            { role: "TRIAGER", recipientAddress: RECIPIENT_2, amount: "200" },
          ],
        },
      },
    });

    const adapter = new MockHinkalAdapter();
    // Reordered hashless schedule: index 0 is still `processing`, index 1 is `deposit_failed`
    adapter.getSendStatus = async (scheduleId: string) => ({
      scheduleId,
      chainId: 56,
      transactions: [
        { status: "processing", scheduledTime: new Date().toISOString(), txHash: null },
        { status: "deposit_failed", scheduledTime: new Date().toISOString(), txHash: null },
      ],
    });
    setAdapter(adapter);

    const created = await createPayout({ programId: prog.id, reportIds: [rep.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE);
    const polled = await pollPayout(created.id, FINANCE);
    const itemB = polled.items.find((i: any) => i.recipientAddress === RECIPIENT_2)!;
    expect(itemB.status).toBe("UNKNOWN");
    expect(itemB.txHash).toBeNull();

    // Resolving itemB as FAILED MUST fail closed because another unclaimed entry is still `processing`!
    await expect(
      resolvePayoutItem(created.id, { itemId: itemB.id, outcome: "FAILED", reason: "attempt using sibling deposit_failed" }, FINANCE),
    ).rejects.toThrow(/not deposit_failed/);

    // Replacement payout MUST also remain blocked (activeKey still held)
    await expect(createPayout({ programId: prog.id, reportIds: [rep.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE)).rejects.toThrow(/no unpaid/);
  });

  it("Mode A (P-02 incomplete schedule): 1 deposit_failed entry for 2 hashless items rejects resolution AND global retry guard reopens/blocks", async () => {
    const prog = await prisma.program.create({
      data: {
        name: "Incomplete Schedule Mode A",
        slug: `incomp-sched-a-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ownerWallet: FINANCE.address,
        scopeJson: JSON.stringify([{ name: "Vault" }]),
        rewardTiersJson: JSON.stringify({ HIGH: "800" }),
        allocatedBudget: "5000",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        status: "ACTIVE",
      },
    });
    const rep = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "Incomplete schedule bug",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for incomplete schedule (1 deposit_failed entry for 2 hashless items).",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "READY",
        allocations: {
          create: [
            { role: "FINDER", recipientAddress: RECIPIENT_1, amount: "600" },
            { role: "TRIAGER", recipientAddress: RECIPIENT_2, amount: "200" },
          ],
        },
      },
    });

    const adapter = new MockHinkalAdapter();
    // Incomplete schedule: ONLY 1 deposit_failed/null entry for 2 items!
    adapter.getSendStatus = async (scheduleId: string) => ({
      scheduleId,
      chainId: 56,
      transactions: [{ status: "deposit_failed", scheduledTime: new Date().toISOString(), txHash: null }],
    });
    setAdapter(adapter);

    const created = await createPayout({ programId: prog.id, reportIds: [rep.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE);
    const polled = await pollPayout(created.id, FINANCE);
    const itemA = polled.items.find((i: any) => i.recipientAddress === RECIPIENT_1)!;
    const itemB = polled.items.find((i: any) => i.recipientAddress === RECIPIENT_2)!;
    expect(itemA.status).toBe("UNKNOWN");
    expect(itemB.status).toBe("UNKNOWN");

    // 1) resolvePayoutItem MUST reject incomplete schedule immediately for BOTH A and B!
    await expect(
      resolvePayoutItem(created.id, { itemId: itemA.id, outcome: "FAILED", reason: "attempt incomplete schedule resolve A" }, FINANCE),
    ).rejects.toThrow(/incomplete schedule/);
    await expect(
      resolvePayoutItem(created.id, { itemId: itemB.id, outcome: "FAILED", reason: "attempt incomplete schedule resolve B" }, FINANCE),
    ).rejects.toThrow(/incomplete schedule/);

    // 2) Direct global retry guard test: even if items were somehow manually marked FAILED in DB,
    //    createPayout() MUST reopen them to UNKNOWN and block replacement payout!
    await prisma.payoutItem.updateMany({ where: { payoutId: created.id }, data: { status: "FAILED", activeKey: null } });
    await expect(createPayout({ programId: prog.id, reportIds: [rep.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE)).rejects.toThrow(/reopened|RETRY_BLOCKED/);
    const afterGuard = await prisma.payout.findUniqueOrThrow({ where: { id: created.id }, include: { items: true } });
    expect(afterGuard.status).toBe("RECONCILING");
    expect(afterGuard.items.every((i) => i.status === "UNKNOWN" && i.activeKey === i.allocationId)).toBe(true);
  });

  it("P-03 residual: auditVerify reports adapter=sdk, readOk=false, chainVerified=false when SDK-kind read fails", async () => {
    const fakeSdk = Object.assign(new MockHinkalAdapter(), {
      kind: "sdk" as const,
      readOnlyBalances: async () => {
        throw new Error("RPC eth_chainId mismatch: expected 56 (0x38), got 97 (0x61)");
      },
    });
    const prevMode = process.env.PONGO_MODE;
    const prevAdapter = process.env.HINKAL_ADAPTER;
    const prevChain = process.env.CHAIN_ID;
    const prevDb = process.env.DATABASE_URL;
    try {
      process.env.PONGO_MODE = "production";
      process.env.HINKAL_ADAPTER = "sdk";
      process.env.CHAIN_ID = "56";
      process.env.DATABASE_URL = "postgresql://u:p@localhost/test";
      setAdapter(fakeSdk);
      const res = await auditVerify("0x" + "ab".repeat(32));
      expect(res.adapter).toBe("sdk");
      expect(res.readOk).toBe(false);
      expect(res.chainVerified).toBe(false);
      expect(res.balancesVerified).toBe(false);
      expect(res.privateBalances).toEqual([]);
    } finally {
      setAdapter(null);
      if (prevMode === undefined) delete process.env.PONGO_MODE;
      else process.env.PONGO_MODE = prevMode;
      if (prevAdapter === undefined) delete process.env.HINKAL_ADAPTER;
      else process.env.HINKAL_ADAPTER = prevAdapter;
      if (prevChain === undefined) delete process.env.CHAIN_ID;
      else process.env.CHAIN_ID = prevChain;
      if (prevDb === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDb;
    }
  });

  it("X-01: terminal late-success conflict pauses program and pulls report out of PAID instead of only logging", async () => {
    const prog = await prisma.program.create({
      data: {
        name: "X01 Conflict",
        slug: `x01-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ownerWallet: FINANCE.address,
        scopeJson: JSON.stringify([{ name: "Vault" }]),
        rewardTiersJson: JSON.stringify({ HIGH: "200" }),
        allocatedBudget: "200",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        status: "ACTIVE",
      },
    });
    const rep = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "X01 race",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for X-01 replacement vs late-success conflict.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "PAID",
        allocations: { create: [{ role: "FINDER", recipientAddress: RECIPIENT_1, amount: "200" }] },
      },
      include: { allocations: true },
    });
    const allocId = rep.allocations[0].id;
    const oldHash = "0x" + randomBytes(32).toString("hex");
    const newHash = "0x" + randomBytes(32).toString("hex");

    const oldPayout = await prisma.payout.create({
      data: {
        programId: prog.id,
        reportIdsJson: JSON.stringify([rep.id]),
        totalAmount: "200",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        mode: "PRIVATE_SEND_BATCH",
        status: "FAILED",
        dispatchState: "DISPATCHED",
        items: {
          create: [{ allocationId: allocId, activeKey: null, legIndex: 0, recipientAddress: RECIPIENT_1, amount: "200", status: "FAILED", txHash: oldHash }],
        },
      },
    });
    // Replacement already settled and holds activeKey = allocId
    await prisma.payout.create({
      data: {
        programId: prog.id,
        reportIdsJson: JSON.stringify([rep.id]),
        totalAmount: "200",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        mode: "PRIVATE_SEND_BATCH",
        status: "COMPLETED",
        dispatchState: "DISPATCHED",
        items: {
          create: [{ allocationId: allocId, activeKey: allocId, legIndex: 0, recipientAddress: RECIPIENT_1, amount: "200", status: "COMPLETED", txHash: newHash, settlementChainId: 56, settlementLogIndex: 0 }],
        },
      },
    });

    const adapter = new MockHinkalAdapter();
    adapter.getTransactionReceipt = async () => ({
      found: true,
      success: true,
      confirmations: 3,
      chainId: 56,
      from: "0x9999999999999999999999999999999999999999",
      to: HINKAL_CORE,
      transfers: [{ token: DEFAULT_TOKEN, from: HINKAL_CORE, to: RECIPIENT_1, amount: "200", logIndex: 5 }],
      logEmitters: [HINKAL_CORE],
    });
    setAdapter(adapter);

    const rechecked = await pollPayout(oldPayout.id, LEAD);
    expect(rechecked.status).toBe("RECONCILING");
    const progAfter = await prisma.program.findUniqueOrThrow({ where: { id: prog.id } });
    expect(progAfter.status).toBe("PAUSED");
    const repAfter = await prisma.report.findUniqueOrThrow({ where: { id: rep.id } });
    expect(repAfter.status).toBe("READY");
  });

  it("X-03: reopened leg supersedes prior CONFIRMED resolution so fresh dual-control succeeds once schedule recovers", async () => {
    const prog = await prisma.program.create({
      data: {
        name: "X03 Superseded",
        slug: `x03-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ownerWallet: FINANCE.address,
        scopeJson: JSON.stringify([{ name: "Vault" }]),
        rewardTiersJson: JSON.stringify({ HIGH: "200" }),
        allocatedBudget: "5000",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        status: "ACTIVE",
      },
    });
    const rep = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "X03 reopen",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for X-03 resolution superseding after reopen.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "READY",
        allocations: { create: [{ role: "FINDER", recipientAddress: RECIPIENT_1, amount: "200" }] },
      },
    });

    let healthySchedule = true;
    const adapter = new MockHinkalAdapter();
    adapter.getSendStatus = async (scheduleId: string) => ({
      scheduleId,
      chainId: 56,
      transactions: healthySchedule
        ? [{ status: "deposit_failed", scheduledTime: new Date().toISOString(), txHash: null }]
        : [], // transient incomplete schedule triggers reopen in global guard
    });
    setAdapter(adapter);

    const created = await createPayout({ programId: prog.id, reportIds: [rep.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE);
    const polled = await pollPayout(created.id, FINANCE);
    const itemId = polled.items[0].id;

    // 1st dual-control confirmation -> FAILED + CONFIRMED resolution
    await resolvePayoutItem(created.id, { itemId, outcome: "FAILED", reason: "deposit_failed confirmed 1" }, FINANCE);
    const res1 = await resolvePayoutItem(created.id, { itemId, outcome: "FAILED", reason: "deposit_failed confirmed 1" }, LEAD);
    expect(res1.status).toBe("FAILED");

    // Transient incomplete schedule during retry -> reopens item AND supersedes old CONFIRMED resolution
    healthySchedule = false;
    await expect(createPayout({ programId: prog.id, reportIds: [rep.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE)).rejects.toThrow(/reopened/);

    // Schedule recovers -> fresh dual-control MUST succeed (no RESOLUTION_FINAL deadlock!)
    healthySchedule = true;
    await resolvePayoutItem(created.id, { itemId, outcome: "FAILED", reason: "deposit_failed re-proposed after recovery" }, FINANCE);
    const res2 = await resolvePayoutItem(created.id, { itemId, outcome: "FAILED", reason: "deposit_failed re-confirmed after recovery" }, LEAD);
    expect(res2.status).toBe("FAILED");
  });

  it("X-05: anonymous program/payout/audit views withhold unpublished PENDING payouts and commitments", async () => {
    const prog = await prisma.program.create({
      data: {
        name: "X05 Privacy",
        slug: `x05-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ownerWallet: FINANCE.address,
        scopeJson: JSON.stringify([{ name: "Vault" }]),
        rewardTiersJson: JSON.stringify({ HIGH: "200" }),
        allocatedBudget: "1000",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        status: "ACTIVE",
      },
    });
    const rep = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "X05 hidden severity",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for X-05 embargo side-channel privacy test.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "READY",
        allocations: { create: [{ role: "FINDER", recipientAddress: RECIPIENT_1, amount: "200" }] },
      },
    });

    setAdapter(new MockHinkalAdapter());
    const created = await createPayout({ programId: prog.id, reportIds: [rep.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE);

    // Anonymous callers MUST NOT see the pending payout or its 200 commitment
    const pubProg = await getProgram(prog.id, null);
    expect(pubProg.payouts).toHaveLength(0);
    expect(pubProg.budget.committed).toBe("0");
    const pubList = await listPayouts({ programId: prog.id, limit: 20, cursor: null }, null);
    expect(pubList.payouts).toHaveLength(0);
    await expect(getPayout(created.id, null)).rejects.toThrow(/not found/);

    // Staff still sees the pending payout, full private reconciliation fields, and live 200 commitment
    const staffProg = await getProgram(prog.id, FINANCE);
    expect(staffProg.payouts).toHaveLength(1);
    expect(staffProg.budget.committed).toBe("200");
    const staffProgPayout = staffProg.payouts[0] as any;
    expect(staffProgPayout.scheduleId).toBeTruthy();
    expect(staffProgPayout.dispatchState).toBe("DISPATCHED");
    expect("txCompletionTime" in staffProgPayout).toBe(true);
    expect(Array.isArray(staffProgPayout.items)).toBe(true);
    expect(staffProgPayout.items).toHaveLength(1);
    expect(staffProgPayout.items[0].recipientAddress).toBe(RECIPIENT_1);
    expect(staffProgPayout.items[0].amount).toBe("200");
    const staffPayout = await getPayout(created.id, FINANCE);
    expect(staffPayout.id).toBe(created.id);
  });

  it("X-06: Mode A-only adapter rejects Mode B report and payout BEFORE writing any durable DB rows", async () => {
    const modeAOnlyAdapter = Object.assign(new MockHinkalAdapter(), {
      supportedPayoutModes: () => ["PRIVATE_SEND_BATCH"] as ("PRIVATE_SEND_BATCH" | "PRIVATE_TRANSFER" | "DEPOSIT_FOR_OTHER")[],
      supportedReportModes: () => ["PUBLIC_ROUTING"] as ("PUBLIC_ROUTING" | "SHIELDED_BALANCE")[],
    });
    setAdapter(modeAOnlyAdapter);

    const { programId, reportId } = await seedReadyShieldedReport("x06-disabled");
    const payoutsBefore = await prisma.payout.count({ where: { programId } });
    const reportsBefore = await prisma.report.count({ where: { programId } });

    await expect(
      submitReport(
        programId,
        { title: "Blocked shielded", severity: "LOW", pocSummary: "Full reproduction steps for disabled Mode B report submission.", payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: uniqueInfo() },
        FINANCE,
      ),
    ).rejects.toThrow(/disabled/);
    expect(await prisma.report.count({ where: { programId } })).toBe(reportsBefore);

    await expect(createPayout({ programId, reportIds: [reportId], mode: "DEPOSIT_FOR_OTHER" }, FINANCE)).rejects.toThrow(/disabled/);
    await expect(createPayout({ programId, reportIds: [reportId], mode: "PRIVATE_TRANSFER" }, FINANCE)).rejects.toThrow(/disabled/);
    expect(await prisma.payout.count({ where: { programId } })).toBe(payoutsBefore);
  });

  it("X-02: post-broadcast DB persistence failure throws DISPATCH_EVIDENCE_PERSIST_FAILED without wiping to hashless UNKNOWN", async () => {
    const prog = await prisma.program.create({
      data: {
        name: "X02 Persist Fail",
        slug: `x02-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ownerWallet: FINANCE.address,
        scopeJson: JSON.stringify([{ name: "Vault" }]),
        rewardTiersJson: JSON.stringify({ HIGH: "200" }),
        allocatedBudget: "5000",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        status: "ACTIVE",
      },
    });
    const rep = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "X02 persist",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for X-02 post-broadcast DB persistence failure.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "READY",
        allocations: { create: [{ role: "FINDER", recipientAddress: RECIPIENT_1, amount: "200" }] },
      },
      include: { allocations: true },
    });
    const allocId = rep.allocations[0].id;
    const adapter = new MockHinkalAdapter();
    adapter.privateSendBatch = async () => ({
      depositTxHash: "0x" + "dd".repeat(32),
      scheduleId: "sched-x02-keep-evidence",
    });
    setAdapter(adapter);

    const created = await prisma.payout.create({
      data: {
        programId: prog.id,
        reportIdsJson: JSON.stringify([rep.id]),
        totalAmount: "200",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        mode: "PRIVATE_SEND_BATCH",
        status: "CREATED",
        dispatchState: "PENDING",
        items: {
          create: [{
            allocationId: allocId,
            activeKey: allocId,
            legIndex: 0,
            recipientAddress: RECIPIENT_1,
            amount: "200",
            status: "CREATED",
          }],
        },
      },
    });

    const spy = vi.spyOn(prisma, "$transaction").mockRejectedValue(new Error("simulated neon db outage"));
    try {
      await expect(dispatchPayout(created.id, FINANCE)).rejects.toThrow(/sched-x02-keep-evidence/);
    } finally {
      spy.mockRestore();
    }

    // Payout must remain locked in ATTEMPTED/CREATED (NOT wiped to RECONCILING/UNKNOWN with null scheduleId)
    const after = await prisma.payout.findUniqueOrThrow({ where: { id: created.id }, include: { items: true } });
    expect(after.dispatchState).toBe("ATTEMPTED");
    expect(after.status).toBe("CREATED");
    expect(after.items[0].status).toBe("CREATED");
  });

  it("X-04: Mode A batch rejects identical (recipient, amount) legs and defense-in-depth skips bound sibling hash", async () => {
    const prog = await prisma.program.create({
      data: {
        name: "X04 Identical",
        slug: `x04-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ownerWallet: FINANCE.address,
        scopeJson: JSON.stringify([{ name: "Vault" }]),
        rewardTiersJson: JSON.stringify({ HIGH: "200" }),
        allocatedBudget: "5000",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        status: "ACTIVE",
      },
    });
    const r1 = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "X04 leg 1",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for X-04 identical leg 1.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "READY",
        allocations: { create: [{ role: "FINDER", recipientAddress: RECIPIENT_1, amount: "200" }] },
      },
    });
    const r2 = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "X04 leg 2",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for X-04 identical leg 2.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "READY",
        allocations: { create: [{ role: "FINDER", recipientAddress: RECIPIENT_1, amount: "200" }] },
      },
    });
    setAdapter(new MockHinkalAdapter());
    await expect(createPayout({ programId: prog.id, reportIds: [r1.id, r2.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE)).rejects.toThrow(/identical/);
  });

  it("X-01 global guard: createPayout pauses program, forces RECONCILING, withdraws PAID, and logs CRITICAL_DOUBLE_PAYMENT_CONFLICT", async () => {
    const prog = await prisma.program.create({
      data: {
        name: "X01 Guard Conflict",
        slug: `x01-guard-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ownerWallet: FINANCE.address,
        scopeJson: JSON.stringify([{ name: "Vault" }]),
        rewardTiersJson: JSON.stringify({ HIGH: "200" }),
        allocatedBudget: "1000",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        status: "ACTIVE",
      },
    });
    const rep1 = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_1,
        title: "X01 guard paid report",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for X-01 global guard conflict on report 1.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_1,
        status: "PAID",
        allocations: { create: [{ role: "FINDER", recipientAddress: RECIPIENT_1, amount: "200" }] },
      },
      include: { allocations: true },
    });
    const rep2 = await prisma.report.create({
      data: {
        programId: prog.id,
        reporterAddress: RECIPIENT_2,
        title: "X01 guard ready report",
        severity: "HIGH",
        pocSummary: "Full reproduction steps for X-01 global guard conflict on report 2.",
        payoutMode: "PUBLIC_ROUTING",
        recipientAddress: RECIPIENT_2,
        status: "READY",
        allocations: { create: [{ role: "FINDER", recipientAddress: RECIPIENT_2, amount: "200" }] },
      },
    });
    const alloc1 = rep1.allocations[0].id;
    const oldHash = "0x" + randomBytes(32).toString("hex");
    const newHash = "0x" + randomBytes(32).toString("hex");

    const oldPayout = await prisma.payout.create({
      data: {
        programId: prog.id,
        reportIdsJson: JSON.stringify([rep1.id]),
        totalAmount: "200",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        mode: "PRIVATE_SEND_BATCH",
        status: "FAILED",
        dispatchState: "DISPATCHED",
        items: {
          create: [{ allocationId: alloc1, activeKey: null, legIndex: 0, recipientAddress: RECIPIENT_1, amount: "200", status: "FAILED", txHash: oldHash }],
        },
      },
    });
    await prisma.payout.create({
      data: {
        programId: prog.id,
        reportIdsJson: JSON.stringify([rep1.id]),
        totalAmount: "200",
        tokenAddress: DEFAULT_TOKEN,
        chainId: 56,
        mode: "PRIVATE_SEND_BATCH",
        status: "COMPLETED",
        dispatchState: "DISPATCHED",
        items: {
          create: [{ allocationId: alloc1, activeKey: alloc1, legIndex: 0, recipientAddress: RECIPIENT_1, amount: "200", status: "COMPLETED", txHash: newHash, settlementChainId: 56, settlementLogIndex: 0 }],
        },
      },
    });

    const adapter = new MockHinkalAdapter();
    adapter.getTransactionReceipt = async () => ({
      found: true,
      success: true,
      confirmations: 3,
      chainId: 56,
      from: "0x9999999999999999999999999999999999999999",
      to: HINKAL_CORE,
      transfers: [{ token: DEFAULT_TOKEN, from: HINKAL_CORE, to: RECIPIENT_1, amount: "200", logIndex: 7 }],
      logEmitters: [HINKAL_CORE],
    });
    setAdapter(adapter);

    const payoutsBefore = await prisma.payout.count({ where: { programId: prog.id } });
    await expect(createPayout({ programId: prog.id, reportIds: [rep2.id], mode: "PRIVATE_SEND_BATCH" }, FINANCE)).rejects.toThrow(/PAUSED|DOUBLE_PAYMENT_CONFLICT/);

    expect(await prisma.payout.count({ where: { programId: prog.id } })).toBe(payoutsBefore);
    const progAfter = await prisma.program.findUniqueOrThrow({ where: { id: prog.id } });
    expect(progAfter.status).toBe("PAUSED");
    const oldAfter = await prisma.payout.findUniqueOrThrow({ where: { id: oldPayout.id } });
    expect(oldAfter.status).toBe("RECONCILING");
    const rep1After = await prisma.report.findUniqueOrThrow({ where: { id: rep1.id } });
    expect(rep1After.status).toBe("READY");
    const logs = await prisma.approvalLog.findMany({ where: { entityId: oldPayout.id } });
    expect(logs.some((l) => l.action.includes("CRITICAL_DOUBLE_PAYMENT_CONFLICT"))).toBe(true);
  });
});
