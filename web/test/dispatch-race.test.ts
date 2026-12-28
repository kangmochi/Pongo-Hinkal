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

class PausableModeBAdapter extends MockHinkalAdapter {
  public broadcasts = 0;
  public started!: Promise<void>;
  private markStarted!: () => void;
  private release!: () => void;
  private gate!: Promise<void>;

  constructor() {
    super();
    this.started = new Promise((r) => {
      this.markStarted = r;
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
    this.markStarted();
    await this.gate;
    return super.depositForOther(args);
  }
}

describe("P-02 dispatch lease & concurrent poll regression", () => {
  afterEach(() => {
    setAdapter(null);
    delete process.env.PONGO_DISPATCH_LEASE_MS;
  });

  it("concurrent poll during active Mode B broadcast never erases txHash or causes a second broadcast", async () => {
    process.env.PONGO_DISPATCH_LEASE_MS = "30000";
    const adapter = new PausableModeBAdapter();
    setAdapter(adapter);
    const { programId, reportId } = await seedReadyShieldedReport("in-flight");

    // Start Mode B payout; pauses inside depositForOther() after ATTEMPTED lease is claimed
    const dispatchPromise = createPayout({ programId, reportIds: [reportId], mode: "DEPOSIT_FOR_OTHER" }, FINANCE);
    await adapter.started;

    const inFlight = await prisma.payout.findFirstOrThrow({ where: { programId }, include: { items: true } });
    expect(inFlight.dispatchState).toBe("ATTEMPTED");
    expect(inFlight.dispatchLeaseUntil).not.toBeNull();

    // Concurrent poll while broadcast is in-flight must NOT wipe CREATED -> UNKNOWN
    const midPoll = await pollPayout(inFlight.id, LEAD);
    expect(midPoll.status).toBe("CREATED");
    expect(midPoll.items[0].status).toBe("CREATED");

    // Release the broadcast and await completion
    adapter.unblock();
    const dispatched = await dispatchPromise;
    expect(adapter.broadcasts).toBe(1);
    expect(dispatched.dispatchState).toBe("DISPATCHED");
    expect(dispatched.items[0].status).toBe("SENT");
    expect(dispatched.items[0].txHash).toMatch(/^0x[a-f0-9]{64}$/);

    // Subsequent polls verify receipt -> COMPLETED cleanly
    await pollPayout(inFlight.id, FINANCE);
    const done = await pollPayout(inFlight.id, FINANCE);
    expect(done.status).toBe("COMPLETED");
    expect(done.items[0].status).toBe("COMPLETED");
    expect(adapter.broadcasts).toBe(1);
  });

  it("expired lease quarantines payout under lock, and late broadcast still binds txHash without overwriting RECONCILING", async () => {
    process.env.PONGO_DISPATCH_LEASE_MS = "150";
    const adapter = new PausableModeBAdapter();
    setAdapter(adapter);
    const { programId, reportId } = await seedReadyShieldedReport("expired-lease");

    const dispatchPromise = createPayout({ programId, reportIds: [reportId], mode: "DEPOSIT_FOR_OTHER" }, FINANCE);
    await adapter.started;
    const inFlight = await prisma.payout.findFirstOrThrow({ where: { programId }, include: { items: true } });

    // Wait for lease to expire, then poll -> safely quarantines
    await new Promise((r) => setTimeout(r, 220));
    const quarantined = await pollPayout(inFlight.id, LEAD);
    expect(quarantined.status).toBe("RECONCILING");
    expect(quarantined.dispatchState).toBe("QUARANTINED");
    expect(quarantined.items[0].status).toBe("UNKNOWN");

    // Now the late broadcast returns a real txHash -> hash MUST still be bound without overwriting RECONCILING/QUARANTINED
    adapter.unblock();
    const late = await dispatchPromise;
    expect(adapter.broadcasts).toBe(1);
    expect(late.status).toBe("RECONCILING");
    expect(late.dispatchState).toBe("QUARANTINED");
    expect(late.items[0].status).toBe("UNKNOWN");
    expect(late.items[0].txHash).toMatch(/^0x[a-f0-9]{64}$/);
  });
});
