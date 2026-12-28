import { randomBytes } from "node:crypto";
import { describe, expect, it, afterEach } from "vitest";
import { prisma } from "../src/lib/db";
import { createPayout, pollPayout } from "../src/lib/services";
import { MockHinkalAdapter } from "../src/lib/hinkal/mock";
import { setAdapter } from "../src/lib/hinkal";
import { DEFAULT_TOKEN } from "../src/lib/constants";

const uniqueInfo = () => `0x${randomBytes(32).toString("hex")},1,2,3,4,0x${randomBytes(32).toString("hex")}`;
const FINANCE = { id: "sess-fin", address: "0x5555555555555555555555555555555555555555", role: "FINANCE" as const };
const LEAD = { id: "sess-lead", address: "0x6666666666666666666666666666666666666666", role: "SECURITY_LEAD" as const };
const RECIPIENT_1 = "0x2222222222222222222222222222222222222222";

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
});
