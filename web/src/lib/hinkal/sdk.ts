/**
 * Real Hinkal SDK adapter (BNB mainnet, chainId 56) - wrapped so route
 * handlers never touch @hinkal/common directly.
 *
 * Notes from Stage 1 research (docs/RESEARCH-HINKAL.md):
 *  - the ESM build of @hinkal/common crashes in plain Node (named import @coral-xyz/anchor),
 *    so the SDK is loaded through its CJS build + require path (same as poc/src/sdk.ts).
 *  - method map: private_send -> depositAndWithdraw + checkSendTransactionStatus,
 *    private_transfer -> transfer, depositForOther -> depositForOther.
 *  - recipientInfoRaw is passed through raw (never trim/reformat).
 *
 * Only used when HINKAL_ADAPTER=sdk and TREASURY_PRIVATE_KEY is set.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { ethers } from "ethers";
import type { FundingEvidence, TransferLog } from "../funding";
import { HINKAL_BSC_ADDRESSES, NATIVE_TOKEN } from "../funding";
import type { FeeQuote, HinkalAdapter, ReceiptStatus, SendStatus, TokenBalance } from "./types";

const nodeRequire = createRequire(import.meta.url);
const NATIVE = "0x0000000000000000000000000000000000000000";

/** Resolve at runtime only (turbopack/webpack must not bundle this SDK). */
function runtimeRequire(id: string): any {
  return nodeRequire(id);
}

function loadSdk() {
  const root = dirname(nodeRequire.resolve("@hinkal/common"));
  const helpers = runtimeRequire(join(root, "providers", "prepareEthersHinkal.cjs"));
  const { ExternalActionId } = runtimeRequire("@hinkal/common");
  return { helpers, ExternalActionId };
}

export class SdkHinkalAdapter implements HinkalAdapter {
  readonly kind = "sdk" as const;
  private provider: ethers.JsonRpcProvider;
  private wallet: ethers.Wallet;
  private chainIdNum: number;
  private hinkalPromise: Promise<any> | null = null;

  constructor() {
    const key = process.env.TREASURY_PRIVATE_KEY;
    if (!key) throw new Error("TREASURY_PRIVATE_KEY is required for HINKAL_ADAPTER=sdk");
    const chainId = Number(process.env.CHAIN_ID || 56);
    this.chainIdNum = chainId;
    this.provider = new ethers.JsonRpcProvider(process.env.BNB_RPC_URL || "https://bsc-dataseed.bnbchain.org", chainId, {
      staticNetwork: true,
    });
    this.wallet = new ethers.Wallet(key, this.provider);
  }

  private hinkal(): Promise<any> {
    if (!this.hinkalPromise) {
      const { helpers } = loadSdk();
      // File cache is OFF by default on serverless (audit F-08 retest): shared filesystem cache can leak data across requests.
      const useCache = process.env.HINKAL_USE_FILE_CACHE === "1";
      this.hinkalPromise = helpers.prepareEthersHinkal(this.wallet, {
        useFileCache: useCache,
        ...(useCache ? { cacheFilePath: process.env.HINKAL_CACHE_FILE || ".hinkal-cache.json" } : {}),
      });
    }
    return this.hinkalPromise as Promise<any>;
  }

  async quote(chainId: number, token: string, amounts: string[]): Promise<FeeQuote> {
    const { ExternalActionId } = loadSdk();
    const h = await this.hinkal();
    const fee = await h.getFeeStructure(chainId, undefined, [token], ExternalActionId.Transact, [], 25n);
    return {
      feeToken: fee.feeToken ?? NATIVE,
      flatFee: String(fee.flatFee ?? 0),
      variableRate: Number(fee.variableRate ?? 0),
    };
  }

  async shieldPrivate(chainId: number, token: string, amount: string) {
    const h = await this.hinkal();
    const tx = await h.deposit(chainId, [token], [BigInt(amount)]);
    return { txHash: (tx as ethers.TransactionResponse).hash };
  }

  async privateSendBatch(args: { chainId: number; token: string; recipients: string[]; amounts: string[]; completionUnixSec?: number }) {
    const h = await this.hinkal();
    const res = await h.depositAndWithdraw(
      args.chainId,
      args.token,
      args.amounts.map((a) => BigInt(a)),
      args.recipients,
      args.completionUnixSec,
    );
    return { depositTxHash: res.depositTxHash as string, scheduleId: res.scheduleId as string };
  }

  async getSendStatus(scheduleId: string): Promise<SendStatus> {
    const h = await this.hinkal();
    return (await h.checkSendTransactionStatus(scheduleId)) as SendStatus;
  }

  async privateTransfer(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }) {
    const h = await this.hinkal();
    const txHash = await h.transfer(args.chainId, [args.token], [BigInt(args.amount)], args.recipientInfoRaw);
    return { txHash: String(txHash) };
  }

  async depositForOther(args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }) {
    const h = await this.hinkal();
    const tx = await h.depositForOther(args.chainId, [args.token], [BigInt(args.amount)], args.recipientInfoRaw);
    return { txHash: (tx as ethers.TransactionResponse).hash };
  }

  async readOnlyBalances(viewingKey: string, chainId: number): Promise<TokenBalance[]> {
    const { helpers } = loadSdk();
    const roUseCache = process.env.HINKAL_USE_FILE_CACHE === "1";
    const ro = await helpers.prepareEthersHinkalFromNullifyingKey(this.wallet, viewingKey, {
      useFileCache: roUseCache,
      ...(roUseCache ? { cacheFilePath: process.env.HINKAL_RO_CACHE_FILE || ".hinkal-cache-ro.json" } : {}),
    });
    const balances = await ro.getTotalBalances([chainId]);
    return (balances.get(chainId) ?? [])
      .filter((b: any) => BigInt(b.balance ?? 0) > 0n)
      .map((b: any) => ({ chainId, token: b.erc20Address as string, balance: String(b.balance) }));
  }

  private static TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

  private transfersOf(receipt: ethers.TransactionReceipt, txValue: bigint, to: string | null): TransferLog[] {
    const out: TransferLog[] = [];
    // Native value transfers are NOT indexed as settlement/funding evidence: only real token Transfer logs count.
    void txValue;
    for (const log of receipt.logs) {
      if (log.topics.length >= 3 && log.topics[0].toLowerCase() === SdkHinkalAdapter.TRANSFER_TOPIC) {
        const from = "0x" + log.topics[1].slice(26);
        const recipient = "0x" + log.topics[2].slice(26);
        let amount = "0";
        try { amount = BigInt(log.data).toString(); } catch { continue; }
        out.push({ token: log.address, from, to: recipient, amount, logIndex: log.index });
      }
    }
    return out;
  }

  async getTransactionReceipt(txHash: string): Promise<ReceiptStatus> {
    const [receipt, tx, head] = await Promise.all([
      this.provider.getTransactionReceipt(txHash),
      this.provider.getTransaction(txHash),
      this.provider.getBlockNumber(),
    ]);
    if (!receipt) return { found: false, success: false, confirmations: 0, chainId: this.chainIdNum, from: tx?.from ?? null, to: tx?.to ?? null, transfers: [] };
    const to = tx?.to ?? null;
    return {
      found: true,
      success: receipt.status === 1,
      confirmations: Math.max(1, head - receipt.blockNumber + 1),
      chainId: this.chainIdNum,
      from: receipt.from ?? null,
      to,
      transfers: receipt.status === 1 ? this.transfersOf(receipt, tx?.value ?? 0n, to) : [],
    };
  }

  async getFundingEvidence(txHash: string, _req: { from: string; token: string; minAmount: string }): Promise<FundingEvidence> {
    const [tx, receipt, head] = await Promise.all([
      this.provider.getTransaction(txHash),
      this.provider.getTransactionReceipt(txHash),
      this.provider.getBlockNumber(),
    ]);
    if (!tx || !receipt) return { found: false, success: false, confirmations: 0, chainId: this.chainIdNum, from: null, to: null, transfers: [], logEmitters: [] };
    const to = tx.to ?? null;
    return {
      found: true,
      success: receipt.status === 1,
      confirmations: Math.max(1, head - receipt.blockNumber + 1),
      chainId: this.chainIdNum,
      from: tx.from ?? null,
      to,
      transfers: receipt.status === 1 ? this.transfersOf(receipt, tx.value ?? 0n, to) : [],
      logEmitters: receipt.logs.map((l) => l.address),
    };
  }

  getTreasuryAddress(): string | null {
    return this.wallet.address.toLowerCase();
  }
}
