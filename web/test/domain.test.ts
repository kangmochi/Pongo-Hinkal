import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { embargoState, assertPayable } from "../src/lib/embargo";
import { applyTriageAction } from "../src/lib/triage";
import { planPayout, payoutStatusFromItems, type ReportForPayout } from "../src/lib/payout";
import { createReportSchema, triageActionSchema, viewingKeySchema, recipientInfoSchema, setAllocationsSchema } from "../src/lib/validation";
import { MockHinkalAdapter } from "../src/lib/hinkal/mock";
import { AppError } from "../src/lib/errors";
import { parseUnitsStrict, UINT256_MAX } from "../src/lib/money";
import { evaluateFundingEvidence, evaluateSettlementReceipt, hashRecipientInfo, HINKAL_BSC_ADDRESSES, NATIVE_TOKEN } from "../src/lib/funding";
import { classifyAudit, parseConfirmationsRequired } from "../src/lib/services";
import { parseHinkalAdapter, parsePongoMode, assertProductionChainId, assertDurableDatabaseUrl, parseStrictBscChainIdHex } from "../src/lib/env";
import { getAdapter, setAdapter } from "../src/lib/hinkal";
import { SdkHinkalAdapter } from "../src/lib/hinkal/sdk";
import { publicReport } from "../src/lib/dto";
import { verifyApprovalChain, verifyAnchor } from "../src/lib/approval";
import { enforceRateLimit } from "../src/lib/ratelimit";
import { loginMessage } from "../src/lib/auth";
import { DEFAULT_TOKEN } from "../src/lib/constants";

const NOW = new Date("2026-12-27T00:00:00Z");
const HOUR = 3600_000;
const U = 10n ** 18n;
const INFO = "0x" + "ab".repeat(32) + ",1,2,3,4,0x" + "cd".repeat(32);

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
    allocations: [{ id: "a1", role: "FINDER", recipientAddress: "0x1111111111111111111111111111111111111111", recipientInfoRaw: null, amount: (200n * U).toString() }],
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
  it("assertPayable rejects non-READY", () => {
    expectCode(() => assertPayable({ id: "r1", status: "TRIAGING", releaseAt: null }, NOW), "REPORT_NOT_READY");
  });
});

describe("triage state machine", () => {
  it("happy path SUBMITTED -> TRIAGING -> EMBARGOED -> READY", () => {
    expect(applyTriageAction({ status: "SUBMITTED", releaseAt: null }, "START_TRIAGE", "SECURITY_LEAD", { now: NOW }).to).toBe("TRIAGING");
    const rel = new Date(NOW.getTime() + HOUR);
    expect(applyTriageAction({ status: "TRIAGING", releaseAt: null }, "EMBARGO", "SECURITY_LEAD", { now: NOW, releaseAt: rel }).to).toBe("EMBARGOED");
    expect(applyTriageAction({ status: "EMBARGOED", releaseAt: rel }, "RELEASE", "FINANCE", { now: new Date(rel.getTime() + 1) }).to).toBe("READY");
  });
  it("role gate: USER/FINANCE cannot START_TRIAGE, SECURITY_LEAD cannot EARLY_RELEASE", () => {
    expectCode(() => applyTriageAction({ status: "SUBMITTED", releaseAt: null }, "START_TRIAGE", "USER", { now: NOW }), "ROLE_NOT_ALLOWED");
    expectCode(() => applyTriageAction({ status: "SUBMITTED", releaseAt: null }, "START_TRIAGE", "FINANCE", { now: NOW }), "ROLE_NOT_ALLOWED");
    expectCode(
      () => applyTriageAction({ status: "EMBARGOED", releaseAt: new Date(NOW.getTime() + HOUR) }, "EARLY_RELEASE", "SECURITY_LEAD", { now: NOW, reason: "urgent fix" }),
      "ROLE_NOT_ALLOWED",
    );
  });
  it("RELEASE before releaseAt -> rejected; EARLY_RELEASE by FINANCE + reason -> allowed", () => {
    const rel = new Date(NOW.getTime() + HOUR);
    expectCode(() => applyTriageAction({ status: "EMBARGOED", releaseAt: rel }, "RELEASE", "SECURITY_LEAD", { now: NOW }), "EMBARGO_NOT_OVER");
    expect(applyTriageAction({ status: "EMBARGOED", releaseAt: rel }, "EARLY_RELEASE", "FINANCE", { now: NOW, reason: "patch shipped, disclosure ok" }).to).toBe("READY");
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

describe("planPayout with RewardAllocations", () => {
  it("Mode A batch: one item per allocation including Finder/Triager split", () => {
    const split = report({
      id: "r2",
      allocations: [
        { id: "a2", role: "FINDER", recipientAddress: "0x1111111111111111111111111111111111111111", recipientInfoRaw: null, amount: (160n * U).toString() },
        { id: "a3", role: "TRIAGER", recipientAddress: "0x3333333333333333333333333333333333333333", recipientInfoRaw: null, amount: (40n * U).toString() },
      ],
    });
    const plan = planPayout({ program, reports: [report(), split], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW });
    expect(plan.items).toHaveLength(3);
    expect(plan.totalAmount).toBe((400n * U).toString());
  });
  it("split sum must equal the severity tier and roles must be unique", () => {
    const badSum = report({ allocations: [{ id: "a1", role: "FINDER", recipientAddress: "0x1111111111111111111111111111111111111111", recipientInfoRaw: null, amount: (190n * U).toString() }] });
    expectCode(() => planPayout({ program, reports: [badSum], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW }), "ALLOCATION_SUM_MISMATCH");
    const dup = report({
      allocations: [
        { id: "a1", role: "FINDER", recipientAddress: "0x1111111111111111111111111111111111111111", recipientInfoRaw: null, amount: (100n * U).toString() },
        { id: "a2", role: "FINDER", recipientAddress: "0x2222222222222222222222222222222222222222", recipientInfoRaw: null, amount: (100n * U).toString() },
      ],
    });
    expectCode(() => planPayout({ program, reports: [dup], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW }), "DUPLICATE_ROLE");
  });
  it("mode compatibility: SHIELDED report cannot be paid through Mode A; PUBLIC report cannot use Mode B", () => {
    const shielded = report({
      payoutMode: "SHIELDED_BALANCE",
      recipientAddress: null,
      recipientInfoRaw: INFO,
      allocations: [{ id: "a9", role: "FINDER", recipientAddress: null, recipientInfoRaw: INFO, amount: (200n * U).toString() }],
    });
    expectCode(() => planPayout({ program, reports: [shielded], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW }), "MODE_MISMATCH");
    expectCode(() => planPayout({ program, reports: [report()], spentSoFar: 0n, mode: "PRIVATE_TRANSFER", now: NOW }), "MODE_MISMATCH");
    const plan = planPayout({ program, reports: [shielded], spentSoFar: 0n, mode: "PRIVATE_TRANSFER", now: NOW });
    expect(plan.items[0].recipientInfoRaw).toBe(INFO);
  });
  it("Mode B: 1 report with Finder + Triager split = 2 shielded legs", () => {
    const two = report({
      payoutMode: "SHIELDED_BALANCE",
      allocations: [
        { id: "a1", role: "FINDER", recipientAddress: null, recipientInfoRaw: INFO, amount: (100n * U).toString() },
        { id: "a2", role: "TRIAGER", recipientAddress: null, recipientInfoRaw: INFO, amount: (100n * U).toString() },
      ],
    });
    const plan = planPayout({ program, reports: [two], spentSoFar: 0n, mode: "DEPOSIT_FOR_OTHER", now: NOW });
    expect(plan.items).toHaveLength(2);
    expect(plan.items.map((i) => i.legIndex)).toEqual([0, 1]);
    expectCode(() => planPayout({ program, reports: [report({ payoutMode: "SHIELDED_BALANCE", allocations: two.allocations }), two], spentSoFar: 0n, mode: "PRIVATE_TRANSFER", now: NOW }), "MODE_B_SINGLE_REPORT");
  });
  it("retry: FAILED allocations are replanned, ACTIVE/COMPLETED ones are skipped; nothing left -> NOTHING_TO_PAY", () => {
    const split = report({
      allocations: [
        { id: "a1", role: "FINDER", recipientAddress: "0x1111111111111111111111111111111111111111", recipientInfoRaw: null, amount: (160n * U).toString(), existing: "COMPLETED" },
        { id: "a2", role: "TRIAGER", recipientAddress: "0x3333333333333333333333333333333333333333", recipientInfoRaw: null, amount: (40n * U).toString(), existing: "FAILED" },
      ],
    });
    const plan = planPayout({ program, reports: [split], spentSoFar: 160n * U, mode: "PRIVATE_SEND_BATCH", now: NOW });
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0].allocationId).toBe("a2");
    expect(plan.totalAmount).toBe((40n * U).toString());
    const allDone = report({
      allocations: [{ id: "a1", role: "FINDER", recipientAddress: "0x1111111111111111111111111111111111111111", recipientInfoRaw: null, amount: (200n * U).toString(), existing: "COMPLETED" }],
    });
    expectCode(() => planPayout({ program, reports: [allDone], spentSoFar: 200n * U, mode: "PRIVATE_SEND_BATCH", now: NOW }), "NOTHING_TO_PAY");
    const active = report({
      allocations: [{ id: "a1", role: "FINDER", recipientAddress: "0x1111111111111111111111111111111111111111", recipientInfoRaw: null, amount: (200n * U).toString(), existing: "ACTIVE" }],
    });
    expectCode(() => planPayout({ program, reports: [active], spentSoFar: 200n * U, mode: "PRIVATE_SEND_BATCH", now: NOW }), "NOTHING_TO_PAY");
  });
  it("budget exceeded, duplicates, identical Mode A economic legs (X-04), not READY, already paid", () => {
    expectCode(() => planPayout({ program: { ...program, allocatedBudget: (100n * U).toString() }, reports: [report()], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW }), "BUDGET_EXCEEDED");
    expectCode(() => planPayout({ program, reports: [report({ status: "TRIAGING" })], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW }), "REPORT_NOT_READY");
    expectCode(() => planPayout({ program, reports: [report({ status: "PAID" })], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW }), "ALREADY_PAID");
    expectCode(() => planPayout({ program, reports: [report(), report()], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW }), "DUPLICATE_REPORT");
    const dupEcon = report({
      id: "r-dup-econ",
      allocations: [
        { id: "ae1", role: "FINDER", recipientAddress: "0x1111111111111111111111111111111111111111", recipientInfoRaw: null, amount: (100n * U).toString() },
        { id: "ae2", role: "TRIAGER", recipientAddress: "0x1111111111111111111111111111111111111111", recipientInfoRaw: null, amount: (100n * U).toString() },
      ],
    });
    expectCode(() => planPayout({ program, reports: [dupEcon], spentSoFar: 0n, mode: "PRIVATE_SEND_BATCH", now: NOW }), "DUPLICATE_ECONOMIC_LEG");
  });
});

describe("payout status aggregation (per-leg)", () => {
  it("completed / failed / partial / reconciling", () => {
    expect(payoutStatusFromItems([{ status: "COMPLETED" }, { status: "COMPLETED" }])).toBe("COMPLETED");
    expect(payoutStatusFromItems([{ status: "FAILED" }, { status: "FAILED" }])).toBe("FAILED");
    expect(payoutStatusFromItems([{ status: "COMPLETED" }, { status: "FAILED" }])).toBe("PARTIAL");
    expect(payoutStatusFromItems([{ status: "UNKNOWN" }])).toBe("RECONCILING");
    expect(payoutStatusFromItems([{ status: "PENDING" }])).toBe("PENDING");
  });
});

describe("validation", () => {
  it("recipientInfoRaw: 5/6 components ok; whitespace, 7 components and bad hex rejected", () => {
    expect(recipientInfoSchema.safeParse(INFO).success).toBe(true);
    const five = INFO.split(",").slice(0, 4).concat(INFO.split(",").slice(-1)).join(",");
    expect(recipientInfoSchema.safeParse(five).success).toBe(true);
    expect(recipientInfoSchema.safeParse(INFO.replace(",", ", ")).success).toBe(false);
    expect(recipientInfoSchema.safeParse(INFO + ",5").success).toBe(false);
    expect(recipientInfoSchema.safeParse("0x1234,1,2,3,0x" + "cd".repeat(32)).success).toBe(false);
  });
  it("report schema: PUBLIC requires address & forbids info; SHIELDED requires info & forbids address", () => {
    const base = { title: "Reentrancy in withdraw()", severity: "HIGH", pocSummary: "Full reproduction steps are written here, at least 20 characters long." } as const;
    const addr = "0x1111111111111111111111111111111111111111";
    expect(createReportSchema.safeParse({ ...base, payoutMode: "PUBLIC_ROUTING" }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...base, payoutMode: "PUBLIC_ROUTING", recipientAddress: addr }).success).toBe(true);
    expect(createReportSchema.safeParse({ ...base, payoutMode: "PUBLIC_ROUTING", recipientAddress: addr, recipientInfoRaw: INFO }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...base, payoutMode: "SHIELDED_BALANCE" }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...base, payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO }).success).toBe(true);
    expect(createReportSchema.safeParse({ ...base, payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO, recipientAddress: addr }).success).toBe(false);
  });
  it("triage schema & viewing key rules", () => {
    expect(triageActionSchema.safeParse({ action: "EMBARGO" }).success).toBe(false);
    expect(triageActionSchema.safeParse({ action: "EMBARGO", releaseAt: new Date().toISOString(), severity: "HIGH" }).success).toBe(true);
    expect(triageActionSchema.safeParse({ action: "START_TRIAGE", severity: "HIGH" }).success).toBe(false);
    expect(viewingKeySchema.safeParse("0x" + "0".repeat(64)).success).toBe(false);
    expect(viewingKeySchema.safeParse("0x" + "ab".repeat(32)).success).toBe(true);
    expect(setAllocationsSchema.safeParse({ allocations: [{ role: "FINDER", amount: "1", recipientAddress: "0x1111111111111111111111111111111111111111" }] }).success).toBe(true);
  });
});

describe("strict amount parser", () => {
  it("valid decimals parse exactly", () => {
    expect(parseUnitsStrict("1", 18)).toBe((1n * U).toString());
    expect(parseUnitsStrict("1.2", 18)).toBe("1200000000000000000");
    expect(parseUnitsStrict("0.000000000000000001", 18)).toBe("1");
  });
  it("malformed / over-precise / zero inputs are rejected (never silently truncated)", () => {
    for (const bad of ["1.2.3", "1..2", "0.1234567890123456789", "0", "-1", "", "abc", "1.", ".5", " 1"]) {
      expect(parseUnitsStrict(bad, 18), bad).toBeNull();
    }
  });
  it("uint256 range: max accepted, 60 whole digits + 18 fraction rejected", () => {
    expect(parseUnitsStrict("115792089237316195423570985008687907853269984665640564039457.584007913129639935", 18)).toBe(UINT256_MAX.toString());
    expect(parseUnitsStrict("115792089237316195423570985008687907853269984665640564039457.584007913129639936", 18)).toBeNull();
    expect(parseUnitsStrict("9".repeat(60) + "." + "9".repeat(18), 18)).toBeNull();
    expect(parseUnitsStrict("9".repeat(80), 0)).toBeNull();
  });
});

describe("approval log hash chain", () => {
  const mk = (prev: string | null, e: { entityId: string; actorRole: string; actorAddress: string | null; action: string }, iso: string) => ({
    ...e,
    timestamp: new Date(iso),
    prevHash: prev,
    hash: createHash("sha256").update([prev ?? "GENESIS", e.entityId, e.actorRole, e.actorAddress ?? "", e.action, iso].join("|")).digest("hex"),
  });
  it("valid chain verifies; tampered action is detected", () => {
    const a = mk(null, { entityId: "r1", actorRole: "SECURITY_LEAD", actorAddress: "0x1", action: "START_TRIAGE" }, "2026-12-27T00:00:00.000Z");
    const b = mk(a.hash, { entityId: "r1", actorRole: "SECURITY_LEAD", actorAddress: "0x1", action: "EMBARGO" }, "2026-12-27T00:01:00.000Z");
    expect(verifyApprovalChain([a, b])).toBe(true);
    expect(verifyApprovalChain([a, { ...b, action: "RELEASE" }])).toBe(false);
    expect(verifyApprovalChain([{ ...a, hash: "00" }, b])).toBe(false);
    expect(verifyAnchor([a, b], b.hash).anchored).toBe(true);
    expect(verifyAnchor([a, b], "deadbeef").anchored).toBe(false);
    expect(verifyAnchor([a, b], undefined).anchored).toBeNull();
  });
});

describe("rate limit", () => {
  it("allows up to the limit then throws RATE_LIMITED (429)", () => {
    process.env.RATE_LIMIT_DISABLED = "";
    const req = new Request("http://local/", { headers: { "x-forwarded-for": "203.0.113.9" } });
    enforceRateLimit(req, "unit-test-scope", 2);
    enforceRateLimit(req, "unit-test-scope", 2);
    try {
      enforceRateLimit(req, "unit-test-scope", 2);
      throw new Error("expected rate limit");
    } catch (e) {
      expect((e as AppError).code).toBe("RATE_LIMITED");
      expect((e as AppError).status).toBe(429);
    }
  });
});

describe("auth message", () => {
  it("login message is canonical and bound to address + nonce", () => {
    const m = loginMessage("0xAbC0000000000000000000000000000000000001", "nonce123", "2026-12-27T00:00:00.000Z");
    expect(m).toContain("0xabc0000000000000000000000000000000000001");
    expect(m).toContain("Nonce: nonce123");
    expect(m).toContain("Chain ID: 56");
  });
});

describe("funding evidence (round 3)", () => {
  const owner = "0x1111111111111111111111111111111111111111";
  const assetAddr = DEFAULT_TOKEN;
  const hinkal = Array.from(HINKAL_BSC_ADDRESSES)[0];
  const req = { ownerWallet: owner, treasuryAddress: owner, tokenAddress: assetAddr, minAmount: (100n * U).toString(), chainId: 56, requiredConfirmations: 2 };
  const ev = {
    found: true,
    success: true,
    confirmations: 3,
    chainId: 56,
    from: owner,
    to: hinkal,
    transfers: [{ token: assetAddr, from: owner, to: hinkal, amount: (100n * U).toString(), logIndex: 0 }],
    logEmitters: [hinkal],
  };
  it("accepts a full-budget shield in the right token from the treasury/owner wallet", () => {
    expect(evaluateFundingEvidence(ev, req).ok).toBe(true);
    expect(evaluateFundingEvidence({ ...ev, logEmitters: [], to: "0x" + "22".repeat(20) }, req).ok).toBe(false);
  });
  it("rejects wrong chain, wrong sender, wrong token, non-Hinkal target, insufficient amount, low confirmations, reverted, missing", () => {
    expect(evaluateFundingEvidence({ ...ev, chainId: 1 }, req).ok).toBe(false);
    expect(evaluateFundingEvidence({ ...ev, from: "0x2222222222222222222222222222222222222222" }, req).ok).toBe(false);
    expect(evaluateFundingEvidence({ ...ev, transfers: [{ ...ev.transfers[0], token: "0x" + "11".repeat(20) }] }, req).ok).toBe(false);
    expect(evaluateFundingEvidence({ ...ev, transfers: [{ ...ev.transfers[0], to: "0x" + "22".repeat(20) }] }, req).ok).toBe(false);
    expect(evaluateFundingEvidence({ ...ev, transfers: [{ ...ev.transfers[0], amount: (99n * U).toString() }] }, req).ok).toBe(false);
    expect(evaluateFundingEvidence({ ...ev, confirmations: 1 }, req).ok).toBe(false);
    expect(evaluateFundingEvidence({ ...ev, success: false }, req).ok).toBe(false);
    expect(evaluateFundingEvidence({ ...ev, found: false }, req).ok).toBe(false);
    expect(evaluateFundingEvidence(ev, { ...req, treasuryAddress: "0x3333333333333333333333333333333333333333" }).ok).toBe(false);
  });
  it("accepts multiple transfers that sum to the budget", () => {
    const half = (50n * U).toString();
    expect(evaluateFundingEvidence({ ...ev, transfers: [{ ...ev.transfers[0], amount: half }, { ...ev.transfers[0], amount: half }] }, req).ok).toBe(true);
  });
});

describe("settlement receipt verification (round 3 + P-01 hardened)", () => {
  const assetAddr = DEFAULT_TOKEN;
  const treasury = "0x1111111111111111111111111111111111111111";
  const relayer = "0x9999999999999999999999999999999999999999";
  const attacker = "0x8888888888888888888888888888888888888888";
  const recipient = "0x2222222222222222222222222222222222222222";
  const hinkal = Array.from(HINKAL_BSC_ADDRESSES)[0];
  const baseCtx = { tokenAddress: assetAddr, treasuryAddress: treasury, requiredConfirmations: 2, chainId: 56 };
  const item = { recipientAddress: recipient, amount: "500", recipientInfoRaw: null };
  const receipt = {
    found: true,
    success: true,
    confirmations: 3,
    chainId: 56,
    from: relayer,
    to: hinkal,
    transfers: [{ token: assetAddr, from: hinkal, to: recipient, amount: "500", logIndex: 0 }],
    logEmitters: [hinkal],
    hinkalLogIndex: 0,
  };
  it("Mode A requires direct Hinkal target, Hinkal transfer origin, optional relayer allowlist, and bounded fee haircut", () => {
    const ctxA = { ...baseCtx, mode: "PRIVATE_SEND_BATCH" as const, allowedRelayers: new Set([relayer]) };
    expect(evaluateSettlementReceipt(item, receipt, ctxA).ok).toBe(true);
    // 0.4% relayer fee deducted (498 of 500) -> accepted within 5% tolerance
    expect(evaluateSettlementReceipt(item, { ...receipt, transfers: [{ ...receipt.transfers[0], amount: "498" }] }, ctxA).ok).toBe(true);
    // Above gross amount (501 > 500) or excessive haircut (400 < 475) -> rejected
    expect(evaluateSettlementReceipt(item, { ...receipt, transfers: [{ ...receipt.transfers[0], amount: "501" }] }, ctxA).ok).toBe(false);
    expect(evaluateSettlementReceipt(item, { ...receipt, transfers: [{ ...receipt.transfers[0], amount: "400" }] }, ctxA).ok).toBe(false);
    // Crafted P-01 repro 1: attacker multicall (receipt.to != Hinkal) with unrelated Hinkal log emitter -> REJECTED
    expect(
      evaluateSettlementReceipt(
        item,
        { ...receipt, from: attacker, to: attacker, logEmitters: [hinkal], transfers: [{ token: assetAddr, from: attacker, to: recipient, amount: "500", logIndex: 9 }] },
        { ...baseCtx, mode: "PRIVATE_SEND_BATCH" as const },
      ).ok,
    ).toBe(false);
    // Crafted P-01 repro 2: transfer origin is attacker (not Hinkal) even when receipt.to is Hinkal -> REJECTED
    expect(
      evaluateSettlementReceipt(
        item,
        { ...receipt, transfers: [{ token: assetAddr, from: attacker, to: recipient, amount: "500", logIndex: 9 }] },
        { ...baseCtx, mode: "PRIVATE_SEND_BATCH" as const },
      ).ok,
    ).toBe(false);
    // Unlisted sender rejected when allowedRelayers is configured
    expect(evaluateSettlementReceipt(item, { ...receipt, from: attacker }, ctxA).ok).toBe(false);
  });
  it("rejects wrong recipient, wrong token, low confirmations, reverted, missing, missing sender", () => {
    const ctxA = { ...baseCtx, mode: "PRIVATE_SEND_BATCH" as const };
    expect(evaluateSettlementReceipt(item, { ...receipt, transfers: [{ ...receipt.transfers[0], to: hinkal }] }, ctxA).ok).toBe(false);
    expect(evaluateSettlementReceipt(item, { ...receipt, transfers: [{ ...receipt.transfers[0], token: NATIVE_TOKEN }] }, ctxA).ok).toBe(false);
    expect(evaluateSettlementReceipt(item, { ...receipt, confirmations: 1 }, ctxA).ok).toBe(false);
    expect(evaluateSettlementReceipt(item, { ...receipt, success: false }, ctxA).ok).toBe(false);
    const nf = evaluateSettlementReceipt(item, { ...receipt, found: false }, ctxA);
    expect(nf.ok).toBe(false);
    expect(nf.verdict).toBe("NOT_FOUND");
    expect(evaluateSettlementReceipt(item, { ...receipt, success: false }, ctxA).verdict).toBe("REVERTED");
    expect(evaluateSettlementReceipt(item, { ...receipt, from: null }, ctxA).verdict).toBe("MISMATCH");
  });
  it("Mode B2 (DEPOSIT_FOR_OTHER) requires treasury sender, exact transfer into Hinkal, AND matching recipientBindingHash", () => {
    const ctxB2 = { ...baseCtx, mode: "DEPOSIT_FOR_OTHER" as const };
    const infoA = INFO;
    const infoB = "0x" + "ef".repeat(32) + ",1,2,3,4,0x" + "12".repeat(32);
    const shieldedA = { recipientAddress: null, amount: "777", recipientInfoRaw: infoA };
    const shieldedB = { recipientAddress: null, amount: "777", recipientInfoRaw: infoB };
    const b2Receipt = {
      ...receipt,
      from: treasury,
      recipientBindingHash: hashRecipientInfo(infoA),
      transfers: [{ token: assetAddr, from: treasury, to: hinkal, amount: "777", logIndex: 3 }],
    };
    expect(evaluateSettlementReceipt(shieldedA, b2Receipt, ctxB2).ok).toBe(true);
    // Same B2 receipt evaluated against a different recipientInfoRaw MUST be rejected (P-01)
    expect(evaluateSettlementReceipt(shieldedB, b2Receipt, ctxB2).ok).toBe(false);
    // Missing recipientBindingHash MUST be rejected (fail-closed)
    expect(evaluateSettlementReceipt(shieldedA, { ...b2Receipt, recipientBindingHash: null }, ctxB2).ok).toBe(false);
    expect(evaluateSettlementReceipt(shieldedA, { ...b2Receipt, from: relayer }, ctxB2).ok).toBe(false);
  });
  it("Mode B1 (PRIVATE_TRANSFER) rejects arbitrary Hinkal logs and requires exact recipient-bound privateCreditProof", () => {
    const ctxB1 = { ...baseCtx, mode: "PRIVATE_TRANSFER" as const };
    const infoA = INFO;
    const infoB = "0x" + "ef".repeat(32) + ",1,2,3,4,0x" + "12".repeat(32);
    const shieldedA = { recipientAddress: null, amount: "777", recipientInfoRaw: infoA };
    const shieldedB = { recipientAddress: null, amount: "999999", recipientInfoRaw: infoB };
    // Crafted P-01 repro: arbitrary hinkalLogIndex=4 with NO verified privateCreditProof -> REJECTED for both!
    const rawB1 = { found: true, success: true, confirmations: 3, chainId: 56, from: relayer, to: hinkal, transfers: [], logEmitters: [hinkal], hinkalLogIndex: 4 };
    expect(evaluateSettlementReceipt(shieldedA, rawB1, ctxB1).ok).toBe(false);
    expect(evaluateSettlementReceipt(shieldedB, rawB1, ctxB1).ok).toBe(false);
    // Only an exact matching privateCreditProof settles shieldedA (and still rejects shieldedB)
    const provenB1 = {
      ...rawB1,
      privateCreditProof: { recipientBindingHash: hashRecipientInfo(infoA), token: assetAddr, amount: "777", logIndex: 4 },
    };
    const okRes = evaluateSettlementReceipt(shieldedA, provenB1, ctxB1);
    expect(okRes.ok).toBe(true);
    expect(okRes.logIndex).toBe(4);
    expect(evaluateSettlementReceipt(shieldedB, provenB1, ctxB1).ok).toBe(false);
  });
});

describe("config & SDK fail-closed guards (round 4 + P-03)", () => {
  it("CONFIRMATIONS_REQUIRED invalid values fail closed instead of NaN", () => {
    expect(parseConfirmationsRequired(undefined)).toBe(2);
    expect(parseConfirmationsRequired("3")).toBe(3);
    for (const bad of ["NaN", "0", "-1", "1.5", "abc", "999"]) expect(() => parseConfirmationsRequired(bad), bad).toThrow();
  });
  it("parseHinkalAdapter rejects typos/unknown values and unset/mock in production", () => {
    const prevMode = process.env.PONGO_MODE;
    const prevAdapter = process.env.HINKAL_ADAPTER;
    try {
      delete process.env.HINKAL_ADAPTER;
      process.env.PONGO_MODE = "demo";
      expect(parseHinkalAdapter(undefined)).toBe("mock");
      expect(parseHinkalAdapter("mock")).toBe("mock");
      expect(parseHinkalAdapter("sdk")).toBe("sdk");
      for (const bad of ["SDK", "Mock", "real", "hinkal"]) expect(() => parseHinkalAdapter(bad), bad).toThrow();
      process.env.PONGO_MODE = "production";
      expect(() => parseHinkalAdapter(undefined)).toThrow();
      expect(() => parseHinkalAdapter("mock")).toThrow();
      expect(parseHinkalAdapter("sdk")).toBe("sdk");
      expect(parsePongoMode("production")).toBe("production");
      expect(() => assertProductionChainId("97")).toThrow();
      expect(assertProductionChainId("56")).toBe(56);
      expect(() => assertDurableDatabaseUrl("file:./dev.db")).toThrow();
      expect(assertDurableDatabaseUrl("postgresql://user:pass@host/db")).toContain("postgresql://");
    } finally {
      if (prevMode === undefined) delete process.env.PONGO_MODE;
      else process.env.PONGO_MODE = prevMode;
      if (prevAdapter === undefined) delete process.env.HINKAL_ADAPTER;
      else process.env.HINKAL_ADAPTER = prevAdapter;
    }
  });
  it("getAdapter revalidates cached adapter kind and SdkHinkalAdapter independently enforces production + chain 56", () => {
    const snap = {
      PONGO_MODE: process.env.PONGO_MODE,
      HINKAL_ADAPTER: process.env.HINKAL_ADAPTER,
      CHAIN_ID: process.env.CHAIN_ID,
      DATABASE_URL: process.env.DATABASE_URL,
      TREASURY_PRIVATE_KEY: process.env.TREASURY_PRIVATE_KEY,
      BNB_RPC_URL: process.env.BNB_RPC_URL,
    };
    try {
      setAdapter(null);
      process.env.PONGO_MODE = "demo";
      process.env.HINKAL_ADAPTER = "mock";
      expect(getAdapter().kind).toBe("mock");
      // Switching to sdk without PONGO_MODE=production must throw even with warm mock cache
      process.env.HINKAL_ADAPTER = "sdk";
      expect(() => getAdapter()).toThrow();
      // Direct SdkHinkalAdapter construction refuses non-production mode
      expect(() => new SdkHinkalAdapter()).toThrow();
      // Direct SdkHinkalAdapter construction refuses wrong chain or SQLite even in production
      process.env.PONGO_MODE = "production";
      process.env.CHAIN_ID = "97";
      process.env.DATABASE_URL = "file:./dev.db";
      process.env.TREASURY_PRIVATE_KEY = "0x" + "11".repeat(32);
      process.env.BNB_RPC_URL = "https://bsc-dataseed.bnbchain.org";
      expect(() => new SdkHinkalAdapter()).toThrow();
      // Injected mock cannot survive when HINKAL_ADAPTER=sdk in production
      setAdapter(new MockHinkalAdapter());
      process.env.CHAIN_ID = "56";
      process.env.DATABASE_URL = "postgresql://u:p@host/db";
      expect(() => getAdapter()).toThrow();
    } finally {
      setAdapter(null);
      for (const [k, v] of Object.entries(snap)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
  it("SdkHinkalAdapter rejects wrong-chain RPC on health, receipt reads, funding reads, and write calls (P-03)", async () => {
    const snap = {
      PONGO_MODE: process.env.PONGO_MODE,
      HINKAL_ADAPTER: process.env.HINKAL_ADAPTER,
      CHAIN_ID: process.env.CHAIN_ID,
      DATABASE_URL: process.env.DATABASE_URL,
      TREASURY_PRIVATE_KEY: process.env.TREASURY_PRIVATE_KEY,
      BNB_RPC_URL: process.env.BNB_RPC_URL,
    };
    try {
      process.env.PONGO_MODE = "production";
      process.env.HINKAL_ADAPTER = "sdk";
      process.env.CHAIN_ID = "56";
      process.env.DATABASE_URL = "postgresql://u:p@host/db";
      process.env.TREASURY_PRIVATE_KEY = "0x" + "11".repeat(32);
      process.env.BNB_RPC_URL = "https://wrong-chain-rpc.invalid";
      const wrongChainProvider = {
        send: async (method: string) => (method === "eth_chainId" ? "0x61" : null),
      } as any;
      const sdk = new SdkHinkalAdapter(wrongChainProvider);
      await expect(sdk.checkHealth()).rejects.toThrow(/eth_chainId mismatch/);
      await expect(sdk.getTransactionReceipt("0x" + "aa".repeat(32))).rejects.toThrow(/eth_chainId mismatch/);
      await expect(sdk.getFundingEvidence("0x" + "aa".repeat(32), { from: "0x" + "11".repeat(20), token: DEFAULT_TOKEN, minAmount: "1" })).rejects.toThrow(/eth_chainId mismatch/);
      await expect(sdk.privateSendBatch({ chainId: 56, token: DEFAULT_TOKEN, recipients: ["0x" + "22".repeat(20)], amounts: ["1"] })).rejects.toThrow(/eth_chainId mismatch/);
      // Mode B1 & B2 remain fail-closed in SDK production
      await expect(sdk.privateTransfer({ chainId: 56, token: DEFAULT_TOKEN, amount: "1", recipientInfoRaw: INFO })).rejects.toThrow(/disabled in SDK production/);
      await expect(sdk.depositForOther({ chainId: 56, token: DEFAULT_TOKEN, amount: "1", recipientInfoRaw: INFO })).rejects.toThrow(/disabled in SDK production/);
      // Strict JSON-RPC quantity check (P-03): reject malformed strings that parseInt("...", 16) would falsely accept as 56
      expect(parseStrictBscChainIdHex("0x38")).toBe(56);
      for (const bad of ["38", "0x38junk", "0x38.9", "0x38\n0x61", "0x38 ", " 0x38", "0x038", "0x61", "", null, undefined]) {
        expect(() => parseStrictBscChainIdHex(bad), String(bad)).toThrow();
        const malformedSdk = new SdkHinkalAdapter({ send: async () => bad } as any);
        await expect(malformedSdk.checkHealth()).rejects.toThrow();
      }
    } finally {
      for (const [k, v] of Object.entries(snap)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});

describe("publicReport default-deny privacy (P-04)", () => {
  const base = {
    id: "rep1",
    programId: "p1",
    title: "Critical reentrancy in vault withdraw()",
    severity: "CRITICAL",
    payoutMode: "PUBLIC_ROUTING",
    pocSummary: "secret exploit steps",
    reporterAddress: "0x1111111111111111111111111111111111111111",
    recipientAddress: "0x2222222222222222222222222222222222222222",
    recipientInfoRaw: null,
    releaseAt: null,
    payoutId: null,
    createdAt: NOW,
  };
  it("hides title, severity, payoutMode, and createdAt for every pre-settlement status", () => {
    for (const status of ["SUBMITTED", "TRIAGING", "EMBARGOED", "READY", "REJECTED"]) {
      const pub = publicReport({ ...base, status }) as Record<string, unknown>;
      expect(pub.confidential, status).toBe(true);
      expect(pub.title, status).toBeUndefined();
      expect(pub.severity, status).toBeUndefined();
      expect(pub.payoutMode, status).toBeUndefined();
      expect(pub.createdAt, status).toBeUndefined();
      expect(pub.pocSummary, status).toBeUndefined();
      expect(pub.recipientAddress, status).toBeUndefined();
      if (status === "EMBARGOED") expect(pub.embargoed).toBe(true);
    }
  });
  it("exposes public title and severity only once PAID (still omitting PoC and recipients)", () => {
    const pub = publicReport({ ...base, status: "PAID", payoutId: "pay1" }) as Record<string, unknown>;
    expect(pub.title).toBe(base.title);
    expect(pub.severity).toBe("CRITICAL");
    expect(pub.pocSummary).toBeUndefined();
    expect(pub.recipientAddress).toBeUndefined();
  });
});

describe("audit state classification (F-09)", () => {
  it("mock or failed read never leaves FORMAT_VALID; sdk without balances is INITIALIZED only", () => {
    expect(classifyAudit({ adapterKind: "mock", readOk: true, nonZeroBalances: 0 }).state).toBe("FORMAT_VALID");
    expect(classifyAudit({ adapterKind: "sdk", readOk: false, nonZeroBalances: 0 }).state).toBe("FORMAT_VALID");
    expect(classifyAudit({ adapterKind: "sdk", readOk: true, nonZeroBalances: 0 })).toEqual({ state: "INITIALIZED", initialized: true, balancesVerified: false });
    expect(classifyAudit({ adapterKind: "sdk", readOk: true, nonZeroBalances: 2 })).toEqual({ state: "BALANCES_VERIFIED", initialized: true, balancesVerified: true });
  });
});

describe("MockHinkalAdapter", () => {
  it("schedule advances pending -> completed and receipts confirm after 2 polls", async () => {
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
    const t = await a.privateTransfer({ chainId: 56, token: program.tokenAddress, amount: "1", recipientInfoRaw: INFO });
    expect((await a.getTransactionReceipt(t.txHash)).confirmations).toBe(1);
    expect((await a.getTransactionReceipt(t.txHash)).confirmations).toBe(2);
    expect((await a.getTransactionReceipt("0x" + "00".repeat(32))).found).toBe(false);
  });
  it("batch legs get distinct tx hashes and funding evidence validates format", async () => {
    const a = new MockHinkalAdapter();
    const { scheduleId } = await a.privateSendBatch({
      chainId: 56,
      token: program.tokenAddress,
      recipients: ["0x1111111111111111111111111111111111111111", "0x2222222222222222222222222222222222222222"],
      amounts: ["1", "2"],
    });
    let st;
    for (let i = 0; i < 4; i++) st = await a.getSendStatus(scheduleId);
    const hashes = st!.transactions.map((t) => t.txHash);
    expect(hashes[0]).toBeTruthy();
    expect(hashes[0]).not.toBe(hashes[1]);
    const ev = await a.getFundingEvidence("0x" + "ab".repeat(32), { from: "0x1111111111111111111111111111111111111111", token: program.tokenAddress, minAmount: "100" });
    expect(evaluateFundingEvidence(ev, { ownerWallet: "0x1111111111111111111111111111111111111111", treasuryAddress: null, tokenAddress: program.tokenAddress, minAmount: "100", chainId: 56, requiredConfirmations: 2 }).ok).toBe(true);
    expect((await a.getFundingEvidence("0x1234", { from: "0x1111111111111111111111111111111111111111", token: program.tokenAddress, minAmount: "100" })).found).toBe(false);
  });
});
