import { createHash, randomUUID } from "node:crypto";
import type { FundingEvidence } from "../funding";
import type { FeeQuote, HinkalAdapter, ReceiptStatus, SendStatus, SendStatusValue, TokenBalance } from "./types";

/**
 * Mock adapter for dev/test without funds. Deterministic:
 *  - tx hashes = sha256(input)
 *  - schedule status advances per poll: pending -> processing -> sent_on_chain -> completed
 *  - receipts become confirmed after 2 receipt polls
 */
export class MockHinkalAdapter implements HinkalAdapter {
  readonly kind = "mock" as const;
  private schedules = new Map<string, { chainId: number; polls: number; recipients: string[]; amounts: string[] }>();
  /** recipient keys whose first leg is forced to fail (test hook: address ending "dead" fails once) */
  private failedOnce = new Set<string>();
  private txs = new Map<string, { polls: number }>();

  private static hash(...parts: string[]): string {
    return "0x" + createHash("sha256").update(parts.join("|")).digest("hex");
  }

  private track(txHash: string): string {
    if (!this.txs.has(txHash)) this.txs.set(txHash, { polls: 0 });
    return txHash;
  }

  async quote(_chainId: number, _token: string, _amounts: string[]): Promise<FeeQuote> {
    return { feeToken: "0x0000000000000000000000000000000000000000", flatFee: "41800000000000", variableRate: 25 };
  }

  async shieldPrivate(chainId: number, token: string, amount: string) {
    return { txHash: this.track(MockHinkalAdapter.hash("shield", String(chainId), token, amount, randomUUID())) };
  }

  async privateSendBatch(args: { chainId: number; token: string; recipients: string[]; amounts: string[] }) {
    if (args.recipients.length !== args.amounts.length) throw new Error("recipients/amounts length mismatch");
    const depositTxHash = this.track(
      MockHinkalAdapter.hash("deposit", String(args.chainId), args.token, args.amounts.join(","), args.recipients.join(","), randomUUID()),
    );
    const scheduleId = "mock-" + randomUUID();
    this.schedules.set(scheduleId, { chainId: args.chainId, polls: 0, recipients: [...args.recipients], amounts: [...args.amounts] });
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
        // deterministic test hook: an amount ending in "77" fails its first attempt, then succeeds on retry
        const failOnce = (s.amounts[i] ?? "").endsWith("77");
        let legStatus: SendStatusValue = status;
        if (failOnce) {
          const key = `modea:${s.amounts[i]}`;
          if (!this.failedOnce.has(key)) {
            this.failedOnce.add(key);
            legStatus = "failed";
          }
        }
        return {
          status: legStatus,
          scheduledTime: now,
          txHash: legStatus === "sent_on_chain" || legStatus === "completed" ? this.track(MockHinkalAdapter.hash("payout", scheduleId, String(i))) : null,
        };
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
    return { txHash: this.track(MockHinkalAdapter.hash("transfer", String(args.chainId), args.token, args.amount, args.recipientInfoRaw)) };
  }

  async depositForOther(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }) {
    if (!args.recipientInfoRaw) throw new Error("recipientInfoRaw required");
    this.maybeThrowOnce("dfo", args);
    return { txHash: this.track(MockHinkalAdapter.hash("depositForOther", String(args.chainId), args.token, args.amount, args.recipientInfoRaw)) };
  }

  async readOnlyBalances(_viewingKey: string, _chainId: number): Promise<TokenBalance[]> {
    return []; // mock holds no balances
  }

  async getTransactionReceipt(txHash: string): Promise<ReceiptStatus> {
    const t = this.txs.get(txHash);
    if (!t) return { found: false, success: false, confirmations: 0 };
    t.polls += 1;
    return { found: true, success: true, confirmations: t.polls };
  }

  /** Mock funding evidence: any 0x + 64 hex hash is treated as a confirmed shield from the owner wallet. */
  async getFundingEvidence(txHash: string, expectedFrom: string): Promise<FundingEvidence> {
    if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) return { found: false, success: false, confirmations: 0, from: null, targetsHinkal: false, amount: null };
    this.track(txHash);
    return { found: true, success: true, confirmations: 3, from: expectedFrom, targetsHinkal: true, amount: "1" };
  }
}
