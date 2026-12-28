import { createHash, randomUUID } from "node:crypto";
import type { FundingEvidence, PrivateCreditProof } from "../funding";
import { HINKAL_BSC_ADDRESSES, NATIVE_TOKEN, hashRecipientInfo } from "../funding";
import type { AdapterHealth, FeeQuote, HinkalAdapter, ReceiptStatus, SendStatus, SendStatusValue, TokenBalance } from "./types";

/**
 * Mock adapter for dev/test without funds. Deterministic:
 *  - tx hashes = sha256(input)
 *  - schedule status advances per poll: pending -> processing -> sent_on_chain -> completed
 *  - receipts become confirmed after 2 receipt polls
 */
export class MockHinkalAdapter implements HinkalAdapter {
  readonly kind = "mock" as const;
  private schedules = new Map<string, { chainId: number; polls: number; recipients: string[]; amounts: string[]; token: string; failLegs: boolean[] }>();
  /** recipient keys whose first leg is forced to fail (test hook: address ending "dead" fails once) */
  private failedOnce = new Set<string>();
  private txs = new Map<
    string,
    {
      polls: number;
      token: string;
      amount: string;
      to: string;
      from: string;
      transferFrom?: string;
      recipientBindingHash?: string | null;
      privateCreditProof?: PrivateCreditProof | null;
      revert?: boolean;
      reorgAfter?: number;
      lateSuccessPolls?: number;
    }
  >();
  private static TREASURY = "0x" + "70".repeat(20);
  private static HINKAL = Array.from(HINKAL_BSC_ADDRESSES)[0];

  private static hash(...parts: string[]): string {
    return "0x" + createHash("sha256").update(parts.join("|")).digest("hex");
  }

  private track(
    txHash: string,
    meta?: {
      token: string;
      amount: string;
      to: string;
      from?: string;
      transferFrom?: string;
      recipientBindingHash?: string | null;
      privateCreditProof?: PrivateCreditProof | null;
      revert?: boolean;
      reorgAfter?: number;
      lateSuccessPolls?: number;
    },
  ): string {
    if (!this.txs.has(txHash)) {
      this.txs.set(txHash, {
        polls: 0,
        token: meta?.token ?? NATIVE_TOKEN,
        amount: meta?.amount ?? "0",
        to: meta?.to ?? MockHinkalAdapter.HINKAL,
        from: meta?.from ?? MockHinkalAdapter.TREASURY,
        transferFrom: meta?.transferFrom,
        recipientBindingHash: meta?.recipientBindingHash ?? null,
        privateCreditProof: meta?.privateCreditProof ?? null,
        ...(meta?.revert ? { revert: true } : {}),
        ...(meta?.reorgAfter ? { reorgAfter: meta.reorgAfter } : {}),
        ...(meta?.lateSuccessPolls ? { lateSuccessPolls: meta.lateSuccessPolls } : {}),
      });
    }
    return txHash;
  }

  async quote(_chainId: number, _token: string, _amounts: string[]): Promise<FeeQuote> {
    return { feeToken: "0x0000000000000000000000000000000000000000", flatFee: "41800000000000", variableRate: 25 };
  }

  async shieldPrivate(chainId: number, token: string, amount: string) {
    return { txHash: this.track(MockHinkalAdapter.hash("shield", String(chainId), token, amount, randomUUID()), { token, amount, to: MockHinkalAdapter.HINKAL }) };
  }

  async privateSendBatch(args: { chainId: number; token: string; recipients: string[]; amounts: string[] }) {
    if (args.recipients.length !== args.amounts.length) throw new Error("recipients/amounts length mismatch");
    const depositTxHash = this.track(
      MockHinkalAdapter.hash("deposit", String(args.chainId), args.token, args.amounts.join(","), args.recipients.join(","), randomUUID()),
      { token: args.token, amount: args.amounts.reduce((a, x) => a + BigInt(x), 0n).toString(), to: MockHinkalAdapter.HINKAL },
    );
    const scheduleId = "mock-" + randomUUID();
    const failLegs = args.amounts.map((amount) => {
      if (!/66$|77$|88$/.test(amount)) return false;
      const key = `modea:${amount}`;
      if (this.failedOnce.has(key)) return false; // first schedule fails these legs; retry succeeds
      this.failedOnce.add(key);
      return true;
    });
    this.schedules.set(scheduleId, { chainId: args.chainId, polls: 0, recipients: [...args.recipients], amounts: [...args.amounts], token: args.token, failLegs });
    return { depositTxHash, scheduleId };
  }

  async getSendStatus(scheduleId: string): Promise<SendStatus> {
    const s = this.schedules.get(scheduleId);
    if (!s) throw new Error(`mock schedule not found: ${scheduleId}`);
    s.polls += 1;
    const order: SendStatusValue[] = ["pending", "processing", "sent_on_chain", "completed"];
    const status = order[Math.min(s.polls - 1, order.length - 1)];
    const now = new Date().toISOString();
    return {
      scheduleId,
      chainId: s.chainId,
      transactions: s.recipients.map((recipient, i) => {
        const legStatus: SendStatusValue = s.failLegs[i] ? "failed" : status;
        const amt = s.amounts[i] ?? "";
        const shouldTrack = legStatus === "sent_on_chain" || legStatus === "completed" || s.failLegs[i];
        const legHash = shouldTrack
          ? this.track(MockHinkalAdapter.hash("payout", scheduleId, String(i)), {
              token: s.token,
              amount: amt,
              to: recipient,
              transferFrom: MockHinkalAdapter.HINKAL,
              ...(s.failLegs[i] && (amt.endsWith("88") || amt.endsWith("66")) ? { revert: true } : {}),
              ...(amt.endsWith("99") ? { reorgAfter: 2 } : {}),
              ...(s.failLegs[i] && amt.endsWith("66") ? { lateSuccessPolls: 2 } : {}),
            })
          : null;
        return { status: legStatus, scheduledTime: now, txHash: legHash };
      }),
    };
  }

  private maybeThrowOnce(kind: string, args: { amount: string; recipientInfoRaw: string }) {
    // deterministic test hook: an amount of 777 throws once in Mode B (ambiguous broadcast -> UNKNOWN leg)
    if (args.amount === "777") {
      const key = `modeb:${kind}:${args.recipientInfoRaw}:${args.amount}`;
      if (!this.failedOnce.has(key)) {
        this.failedOnce.add(key);
        throw new Error("mock mode B broadcast timeout (ambiguous outcome)");
      }
    }
  }

  async privateTransfer(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }) {
    if (!args.recipientInfoRaw) throw new Error("recipientInfoRaw required");
    this.maybeThrowOnce("transfer", args);
    const binding = hashRecipientInfo(args.recipientInfoRaw);
    return {
      txHash: this.track(MockHinkalAdapter.hash("transfer", String(args.chainId), args.token, args.amount, args.recipientInfoRaw), {
        token: args.token,
        amount: args.amount,
        to: MockHinkalAdapter.HINKAL,
        from: MockHinkalAdapter.HINKAL,
        recipientBindingHash: binding,
        privateCreditProof: { recipientBindingHash: binding, token: args.token, amount: args.amount, logIndex: 0 },
      }),
    };
  }

  async depositForOther(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }) {
    if (!args.recipientInfoRaw) throw new Error("recipientInfoRaw required");
    this.maybeThrowOnce("dfo", args);
    const binding = hashRecipientInfo(args.recipientInfoRaw);
    return {
      txHash: this.track(MockHinkalAdapter.hash("depositForOther", String(args.chainId), args.token, args.amount, args.recipientInfoRaw), {
        token: args.token,
        amount: args.amount,
        to: MockHinkalAdapter.HINKAL,
        recipientBindingHash: binding,
      }),
    };
  }

  async readOnlyBalances(_viewingKey: string, _chainId: number): Promise<TokenBalance[]> {
    return []; // mock holds no balances
  }

  async getTransactionReceipt(txHash: string): Promise<ReceiptStatus> {
    const t = this.txs.get(txHash);
    if (!t) return { found: false, success: false, confirmations: 0, chainId: 56, from: null, to: null, transfers: [] };
    t.polls += 1;
    if (t.reorgAfter && t.polls > t.reorgAfter) return { found: false, success: false, confirmations: 0, chainId: 56, from: null, to: null, transfers: [] };
    const success = t.revert ? (t.lateSuccessPolls ? t.polls > t.lateSuccessPolls : false) : true;
    return {
      found: true,
      success,
      confirmations: t.polls,
      chainId: 56,
      from: t.from,
      to: MockHinkalAdapter.HINKAL,
      transfers: success ? [{ token: t.token, from: t.transferFrom ?? t.from, to: t.to, amount: t.amount, logIndex: 0 }] : [],
      logEmitters: success ? [MockHinkalAdapter.HINKAL] : [],
      hinkalLogIndex: success ? 0 : null,
      recipientBindingHash: success ? (t.recipientBindingHash ?? null) : null,
      privateCreditProof: success ? (t.privateCreditProof ?? null) : null,
    };
  }

  /**
   * Mock funding evidence (local/test only; mock adapter is refused in PONGO_MODE=production):
   * any well-formed hash is treated as a confirmed shield matching the requested token/amount/owner.
   */
  async getFundingEvidence(txHash: string, req: { from: string; token: string; minAmount: string }): Promise<FundingEvidence> {
    if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) return { found: false, success: false, confirmations: 0, chainId: null, from: null, to: null, transfers: [], logEmitters: [] };
    return {
      found: true,
      success: true,
      confirmations: 3,
      chainId: 56,
      from: req.from,
      to: MockHinkalAdapter.HINKAL,
      transfers: [{ token: req.token, from: req.from, to: MockHinkalAdapter.HINKAL, amount: req.minAmount, logIndex: 0 }],
      logEmitters: [MockHinkalAdapter.HINKAL],
    };
  }

  getTreasuryAddress(): string | null {
    return null;
  }

  async checkHealth(): Promise<AdapterHealth> {
    return { chainId: 56, chainVerified: false };
  }

  supportedPayoutModes(): ("PRIVATE_SEND_BATCH" | "PRIVATE_TRANSFER" | "DEPOSIT_FOR_OTHER")[] {
    return ["PRIVATE_SEND_BATCH", "PRIVATE_TRANSFER", "DEPOSIT_FOR_OTHER"];
  }

  supportedReportModes(): ("PUBLIC_ROUTING" | "SHIELDED_BALANCE")[] {
    return ["PUBLIC_ROUTING", "SHIELDED_BALANCE"];
  }
}
