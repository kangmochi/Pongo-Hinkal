import type { FundingEvidence, PrivateCreditProof, TransferLog } from "../funding";

// Adapter toggle via env: mock (default, no funds) | sdk (BNB mainnet, needs key)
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

export type ReceiptStatus = {
  found: boolean;
  success: boolean;
  confirmations: number;
  chainId: number | null;
  from: string | null;
  to: string | null;
  transfers: TransferLog[];
  logEmitters?: string[];
  hinkalLogIndex?: number | null;
  recipientBindingHash?: string | null;
  privateCreditProof?: PrivateCreditProof | null;
};

export type AdapterHealth = {
  chainId: number;
  chainVerified: boolean;
};

export type FundingRequest = { from: string; token: string; minAmount: string };

export interface HinkalAdapter {
  readonly kind: HinkalAdapterKind;
  quote(chainId: number, token: string, amounts: string[]): Promise<FeeQuote>;
  shieldPrivate(chainId: number, token: string, amount: string): Promise<{ txHash: string }>;
  /** Mode A - private_send batch (SDK: depositAndWithdraw) */
  privateSendBatch(args: {
    chainId: number;
    token: string;
    recipients: string[];
    amounts: string[];
    /** Unix seconds; relayer deadline, NOT embargo */
    completionUnixSec?: number;
  }): Promise<{ depositTxHash: string; scheduleId: string }>;
  getSendStatus(scheduleId: string): Promise<SendStatus>;
  /** Mode B1 - private -> private (SDK: transfer) */
  privateTransfer(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }): Promise<{ txHash: string }>;
  /** Mode B2 - public -> someone else's private balance (SDK: depositForOther) */
  depositForOther(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }): Promise<{ txHash: string }>;
  /** Viewing key read-only: private balances only */
  readOnlyBalances(viewingKey: string, chainId: number): Promise<TokenBalance[]>;
  /** On-chain receipt check used to confirm payouts (Mode A legs and Mode B) */
  getTransactionReceipt(txHash: string): Promise<ReceiptStatus>;
  /** Evidence that a program activation funding tx really shielded funds from the owner wallet into Hinkal */
  getFundingEvidence(txHash: string, req: FundingRequest): Promise<FundingEvidence>;
  /** Payout signer address (SDK) or null when the adapter has no real treasury (mock) */
  getTreasuryAddress(): string | null;
  /** Optional explicit Mode A relayer allowlist (SDK) or null */
  getAllowedRelayers?(): Set<string> | null;
  /** Verify live RPC chain identity (P-03): SDK checks eth_chainId === 56; mock reports chainVerified: false */
  checkHealth(): Promise<AdapterHealth>;
  /** Supported payout modes for this adapter configuration (X-06: SDK production is Mode A-only) */
  supportedPayoutModes(): ("PRIVATE_SEND_BATCH" | "PRIVATE_TRANSFER" | "DEPOSIT_FOR_OTHER")[];
  /** Supported report payout destination modes (X-06: SDK production is PUBLIC_ROUTING-only) */
  supportedReportModes(): ("PUBLIC_ROUTING" | "SHIELDED_BALANCE")[];
}
