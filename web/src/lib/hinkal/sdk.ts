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
import type { FundingEvidence } from "../funding";
import { HINKAL_BSC_ADDRESSES } from "../funding";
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
  private hinkalPromise: Promise<any> | null = null;

  constructor() {
    const key = process.env.TREASURY_PRIVATE_KEY;
    if (!key) throw new Error("TREASURY_PRIVATE_KEY is required for HINKAL_ADAPTER=sdk");
    const chainId = Number(process.env.CHAIN_ID || 56);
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

  async getTransactionReceipt(txHash: string): Promise<ReceiptStatus> {
    const receipt = await this.provider.getTransactionReceipt(txHash);
    if (!receipt) return { found: false, success: false, confirmations: 0 };
    const head = await this.provider.getBlockNumber();
    return { found: true, success: receipt.status === 1, confirmations: Math.max(1, head - receipt.blockNumber + 1) };
  }

  async getFundingEvidence(txHash: string, _expectedFrom: string): Promise<FundingEvidence> {
    const tx = await this.provider.getTransaction(txHash);
    if (!tx) return { found: false, success: false, confirmations: 0, from: null, targetsHinkal: false, amount: null };
    const receipt = await this.provider.getTransactionReceipt(txHash);
    const head = await this.provider.getBlockNumber();
    const confirmations = receipt ? Math.max(1, head - receipt.blockNumber + 1) : 0;
    const success = !!receipt && receipt.status === 1;
    const to = (tx.to ?? "").toLowerCase();
    const hinkal = (a: string) => HINKAL_BSC_ADDRESSES.has(a.toLowerCase());
    let targetsHinkal = hinkal(to);
    let amount: string | null = null;
    if (targetsHinkal && tx.value > 0n) amount = tx.value.toString();
    // ERC-20 Transfer logs into a Hinkal contract: topic0 = Transfer, topic2 = recipient
    const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
    if (receipt) {
      let tokenSum = 0n;
      for (const log of receipt.logs) {
        if (log.topics.length >= 3 && log.topics[0].toLowerCase() === TRANSFER) {
          const recipient = "0x" + log.topics[2].slice(26).toLowerCase();
          if (hinkal(recipient)) {
            targetsHinkal = true;
            try { tokenSum += BigInt(log.data); } catch { /* non-standard log */ }
          }
        }
      }
      if (tokenSum > 0n) amount = (amount ? BigInt(amount) + tokenSum : tokenSum).toString();
    }
    return { found: true, success, confirmations, from: tx.from ?? null, targetsHinkal, amount };
  }
}
