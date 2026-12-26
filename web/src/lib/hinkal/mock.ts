import { createHash, randomUUID } from "node:crypto";
import type { FeeQuote, HinkalAdapter, SendStatus, SendStatusValue, TokenBalance } from "./types";

/**
 * Adapter tiruan untuk dev/test tanpa dana.
 * Deterministik: tx hash = sha256(input); status schedule naik per poll:
 *   poll1 pending → poll2 processing → poll3 sent_on_chain → poll4 completed
 */
export class MockHinkalAdapter implements HinkalAdapter {
  readonly kind = "mock" as const;
  private schedules = new Map<string, { chainId: number; polls: number; recipients: number; failAt?: number }>();

  private static hash(...parts: string[]): string {
    return "0x" + createHash("sha256").update(parts.join("|")).digest("hex");
  }

  async quote(_chainId: number, _token: string, _amounts: string[]): Promise<FeeQuote> {
    return { feeToken: "0x0000000000000000000000000000000000000000", flatFee: "41800000000000", variableRate: 25 };
  }

  async shieldPrivate(chainId: number, token: string, amount: string) {
    return { txHash: MockHinkalAdapter.hash("shield", String(chainId), token, amount, randomUUID()) };
  }

  async privateSendBatch(args: { chainId: number; token: string; recipients: string[]; amounts: string[] }) {
    if (args.recipients.length !== args.amounts.length) throw new Error("recipients/amounts length mismatch");
    const depositTxHash = MockHinkalAdapter.hash("deposit", String(args.chainId), args.token, args.amounts.join(","), args.recipients.join(","), randomUUID());
    const scheduleId = "mock-" + randomUUID();
    this.schedules.set(scheduleId, { chainId: args.chainId, polls: 0, recipients: args.recipients.length });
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
      transactions: Array.from({ length: s.recipients }, () => ({
        status,
        scheduledTime: now,
        txHash: status === "sent_on_chain" || status === "completed" ? MockHinkalAdapter.hash("payout", scheduleId) : null,
      })),
    };
  }

  async privateTransfer(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }) {
    if (!args.recipientInfoRaw) throw new Error("recipientInfoRaw required");
    return { txHash: MockHinkalAdapter.hash("transfer", String(args.chainId), args.token, args.amount, args.recipientInfoRaw) };
  }

  async depositForOther(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }) {
    if (!args.recipientInfoRaw) throw new Error("recipientInfoRaw required");
    return { txHash: MockHinkalAdapter.hash("depositForOther", String(args.chainId), args.token, args.amount, args.recipientInfoRaw) };
  }

  async readOnlyBalances(_viewingKey: string, _chainId: number): Promise<TokenBalance[]> {
    return []; // mock tidak memegang saldo
  }
}
