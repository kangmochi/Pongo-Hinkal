// Toggle adapter lewat env: mock (default, tanpa dana) | sdk (BNB mainnet, butuh key)
export type HinkalAdapterKind = "mock" | "sdk";

export type TokenBalance = { chainId: number; token: string; balance: string };
export type FeeQuote = { feeToken: string; flatFee: string; variableRate: number };

export type SendStatusValue =
  | "pending"
  | "processing"
  | "waiting_for_relayer"
  | "sent_on_chain"
  | "completed"
  | "failed"
  | "deposit_failed";

export type SendStatusItem = { status: SendStatusValue; scheduledTime: string; txHash: string | null };
export type SendStatus = { scheduleId: string; chainId: number; transactions: SendStatusItem[] };

export interface HinkalAdapter {
  readonly kind: HinkalAdapterKind;
  quote(chainId: number, token: string, amounts: string[]): Promise<FeeQuote>;
  shieldPrivate(chainId: number, token: string, amount: string): Promise<{ txHash: string }>;
  /** Mode A — private_send batch (SDK: depositAndWithdraw) */
  privateSendBatch(args: {
    chainId: number;
    token: string;
    recipients: string[];
    amounts: string[];
    /** Unix detik; batas waktu relayer, BUKAN embargo */
    completionUnixSec?: number;
  }): Promise<{ depositTxHash: string; scheduleId: string }>;
  getSendStatus(scheduleId: string): Promise<SendStatus>;
  /** Mode B1 — private → private (SDK: transfer) */
  privateTransfer(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }): Promise<{ txHash: string }>;
  /** Mode B2 — public → private milik orang lain (SDK: depositForOther) */
  depositForOther(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }): Promise<{ txHash: string }>;
  /** Viewing key read-only: hanya saldo privat */
  readOnlyBalances(viewingKey: string, chainId: number): Promise<TokenBalance[]>;
}
