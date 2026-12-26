import { describe, expect, it } from "vitest";
import { embargoState, assertPayable } from "../src/lib/embargo";
import { applyTriageAction } from "../src/lib/triage";
import { planPayout, type ReportForPayout } from "../src/lib/payout";
import { createReportSchema, triageActionSchema, viewingKeySchema } from "../src/lib/validation";
import { MockHinkalAdapter } from "../src/lib/hinkal/mock";
import { AppError } from "../src/lib/errors";

const NOW = new Date("2026-12-27T00:00:00Z");
const HOUR = 3600_000;
const U = 10n ** 18n;

function report(over: Partial<ReportForPayout> = {}): ReportForPayout {
  return {
    id: "r1",
    programId: "p1",
    severity: "HIGH",
    status: "READY",
    releaseAt: new Date(NOW.getTime() - HOUR),
    payoutMode: "PUBLIC_ROUTING",
    recipientAddress: "0x1111111111111111111111111111111111111111",
    recipientInfoRaw: null,
    payoutId: null,
    ...over,
  };
}
const program = {
  id: "p1",
  allocatedBudget: (1000n * U).toString(),
  rewardTiersJson: JSON.stringify({ CRITICAL: (500n * U).toString(), HIGH: (200n * U).toString(), MEDIUM: (50n * U).toString(), LOW: (10n * U).toString() }),
  tokenAddress: "0x55d398326f99059fF775485246999027B3197955",
  chainId: 56,
};
const INFO = "0x" + "ab".repeat(32) + ",1,2,3,4,0x" + "cd".repeat(32);

function expectCode(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).code).toBe(code);
    return;
  }
  throw new Error(`expected AppError ${code}`);
}

describe("embargo", () => {
  it("EMBARGOED stays non-payable even after releaseAt (must be released first)", () => {
    const s = embargoState({ status: "EMBARGOED", releaseAt: new Date(NOW.getTime() - 1) }, NOW);
    expect(s.payable).toBe(false);
    expect(s.msRemaining).toBe(0);
  });
  it("READY = released (gate lives on the transition) -> payable; countdown still shown", () => {
    const s = embargoState({ status: "READY", releaseAt: new Date(NOW.getTime() + HOUR) }, NOW);
    expect(s.payable).toBe(true);
    expect(s.msRemaining).toBe(HOUR);
  });
  it("EMBARGOED + releaseAt passed -> still non-payable until released by a role", () => {
    expect(embargoState({ status: "EMBARGOED", releaseAt: new Date(NOW.getTime() - 1) }, NOW).payable).toBe(false);
  });
  it("assertPayable nolak non-READY", () => {
    expectCode(() => assertPayable({ id: "r1", status: "TRIAGING", releaseAt: null }, NOW), "REPORT_NOT_READY");
  });
});

describe("triage state machine", () => {
  it("happy path SUBMITTED → TRIAGING → EMBARGOED → READY", () => {
    expect(applyTriageAction({ status: "SUBMITTED", releaseAt: null }, "START_TRIAGE", "SECURITY_LEAD", { now: NOW }).to).toBe("TRIAGING");
    const rel = new Date(NOW.getTime() + HOUR);
    expect(applyTriageAction({ status: "TRIAGING", releaseAt: null }, "EMBARGO", "SECURITY_LEAD", { now: NOW, releaseAt: rel }).to).toBe("EMBARGOED");
    expect(applyTriageAction({ status: "EMBARGOED", releaseAt: rel }, "RELEASE", "FINANCE", { now: new Date(rel.getTime() + 1) }).to).toBe("READY");
  });
  it("role gate: FINANCE cannot START_TRIAGE, SECURITY_LEAD cannot EARLY_RELEASE", () => {
    expectCode(() => applyTriageAction({ status: "SUBMITTED", releaseAt: null }, "START_TRIAGE", "FINANCE", { now: NOW }), "ROLE_NOT_ALLOWED");
    expectCode(
      () => applyTriageAction({ status: "EMBARGOED", releaseAt: new Date(NOW.getTime() + HOUR) }, "EARLY_RELEASE", "SECURITY_LEAD", { now: NOW, reason: "urgent fix" }),
      "ROLE_NOT_ALLOWED",
    );
  });
  it("RELEASE before releaseAt -> rejected; EARLY_RELEASE by FINANCE + reason -> allowed", () => {
    const rel = new Date(NOW.getTime() + HOUR);
    expectCode(() => applyTriageAction({ status: "EMBARGOED", releaseAt: rel }, "RELEASE", "SECURITY_LEAD", { now: NOW }), "EMBARGO_NOT_OVER");
    expect(
      applyTriageAction({ status: "EMBARGOED", releaseAt: rel }, "EARLY_RELEASE", "FINANCE", { now: NOW, reason: "patch shipped, disclosure ok" }).to,
    ).toBe("READY");
    expectCode(() => applyTriageAction({ status: "EMBARGOED", releaseAt: rel }, "EARLY_RELEASE", "FINANCE", { now: NOW, reason: "x" }), "REASON_REQUIRED");
  });
  it("invalid transition & past releaseAt are rejected", () => {
    expectCode(() => applyTriageAction({ status: "SUBMITTED", releaseAt: null }, "RELEASE", "FINANCE", { now: NOW }), "INVALID_TRANSITION");
    expectCode(
      () => applyTriageAction({ status: "TRIAGING", releaseAt: null }, "EMBARGO", "SECURITY_LEAD", { now: NOW, releaseAt: new Date(NOW.getTime() - 1) }),
      "RELEASE_AT_PAST",
    );
  });
});

describe("planPayout", () => {
  it("Mode A batch: 1 penerima per report, total = jumlah tier", () => {
    const plan = planPayout({
      program,
      reports: [report({ id: "r1" }), report({ id: "r2", severity: "LOW" })],
      spentSoFar: 0n,
      mode: "PRIVATE_SEND_BATCH",
      now: NOW,
    });
    expect(plan.totalAmount).toBe((210n * U).toString());
    expect(plan.recipients).toHaveLength(2);
    expect((plan.recipients[0] as any).address).toBeTruthy();
  });
  it("budget terlampaui → BUDGET_EXCEEDED", () => {
    expectCode(
      () => planPayout({ program: { ...program, allocatedBudget: (100n * U).toString() }, reports: [report()], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW }),
      "BUDGET_EXCEEDED",
    );
  });
  it("Mode B: requires exactly 1 report + SHIELDED_BALANCE + recipientInfoRaw", () => {
    const r = report({ payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO });
    const plan = planPayout({ program, reports: [r], spentSoFar: 0n, mode: "PRIVATE_TRANSFER", now: NOW });
    expect((plan.recipients[0] as any).recipientInfoRaw).toBe(INFO);
    expectCode(() => planPayout({ program, reports: [r, report({ id: "r9" })], spentSoFar: 0n, mode: "DEPOSIT_FOR_OTHER", now: NOW }), "MODE_B_SINGLE");
    expectCode(() => planPayout({ program, reports: [report()], spentSoFar: 0n, mode: "PRIVATE_TRANSFER", now: NOW }), "RECIPIENT_INFO_REQUIRED");
  });
  it("non-READY / already-paid reports are rejected", () => {
    expectCode(() => planPayout({ program, reports: [report({ status: "TRIAGING" })], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW }), "REPORT_NOT_READY");
    expectCode(() => planPayout({ program, reports: [report({ payoutId: "x" })], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW }), "ALREADY_PAID");
  });
});

describe("validation", () => {
  it("SHIELDED_BALANCE needs recipientInfoRaw; recipientInfo with whitespace is rejected", () => {
    const base = {
      title: "Reentrancy in withdraw()",
      severity: "HIGH",
      pocSummary: "Full reproduction steps are written here, at least 20 characters long.",
      payoutMode: "SHIELDED_BALANCE",
      recipientAddress: "0x1111111111111111111111111111111111111111",
    };
    expect(createReportSchema.safeParse(base).success).toBe(false);
    expect(createReportSchema.safeParse({ ...base, recipientInfoRaw: INFO }).success).toBe(true);
    expect(createReportSchema.safeParse({ ...base, recipientInfoRaw: INFO.replace(",", ", ") }).success).toBe(false);
  });
  it("EMBARGO without releaseAt & malformed viewing key are rejected", () => {
    expect(triageActionSchema.safeParse({ action: "EMBARGO" }).success).toBe(false);
    expect(triageActionSchema.safeParse({ action: "EMBARGO", releaseAt: new Date().toISOString() }).success).toBe(true);
    expect(viewingKeySchema.safeParse("0x123").success).toBe(false);
    expect(viewingKeySchema.safeParse("0x" + "ab".repeat(32)).success).toBe(true);
  });
});

describe("MockHinkalAdapter", () => {
  it("schedule naik pending → processing → sent_on_chain → completed", async () => {
    const a = new MockHinkalAdapter();
    const { scheduleId, depositTxHash } = await a.privateSendBatch({
      chainId: 56,
      token: program.tokenAddress,
      recipients: ["0x1111111111111111111111111111111111111111", "0x2222222222222222222222222222222222222222"],
      amounts: ["1", "2"],
    });
    expect(depositTxHash).toMatch(/^0x[0-9a-f]{64}$/);
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await a.getSendStatus(scheduleId)).transactions[0].status);
    expect(statuses).toEqual(["pending", "processing", "sent_on_chain", "completed"]);
    expect((await a.getSendStatus(scheduleId)).transactions).toHaveLength(2);
  });
});
