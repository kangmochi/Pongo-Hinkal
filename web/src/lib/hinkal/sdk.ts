/**
 * Adapter Hinkal SDK asli (BNB mainnet, chainId 56) — dibungkus supaya route
 * handler tidak pernah menyentuh @hinkal/common langsung.
 *
 * Catatan dari riset Tahap 1 (docs/RESEARCH-HINKAL.md):
 *  - build ESM @hinkal/common crash di Node murni (named import @coral-xyz/anchor),
 *    jadi SDK dimuat lewat build CJS + require path (sama seperti poc/src/sdk.ts).
 *  - map method: private_send → depositAndWithdraw + checkSendTransactionStatus,
 *    private_transfer → transfer, depositForOther → depositForOther.
 *  - recipientInfoRaw diteruskan mentah (jangan trim/reformat).
 *
 * Hanya dipakai kalau HINKAL_ADAPTER=sdk + TREASURY_PRIVATE_KEY terisi.
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { ethers } from "ethers";
import type { FeeQuote, HinkalAdapter, SendStatus, TokenBalance } from "./types";

const nodeRequire = createRequire(import.meta.url);
const NATIVE = "0x0000000000000000000000000000000000000000";

/** Resolve at runtime only (turbopack/webpack tidak boleh mem-bundle SDK ini). */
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
    if (!key) throw new Error("TREASURY_PRIVATE_KEY wajib untuk HINKAL_ADAPTER=sdk");
    const chainId = Number(process.env.CHAIN_ID || 56);
    this.provider = new ethers.JsonRpcProvider(process.env.BNB_RPC_URL || "https://bsc-dataseed.bnbchain.org", chainId, {
      staticNetwork: true,
    });
    this.wallet = new ethers.Wallet(key, this.provider);
  }

  private hinkal(): Promise<any> {
    if (!this.hinkalPromise) {
      const { helpers } = loadSdk();
      this.hinkalPromise = helpers.prepareEthersHinkal(this.wallet, {
        useFileCache: true,
        cacheFilePath: process.env.HINKAL_CACHE_FILE || ".hinkal-cache.json",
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
    const ro = await helpers.prepareEthersHinkalFromNullifyingKey(this.wallet, viewingKey, {
      useFileCache: true,
      cacheFilePath: process.env.HINKAL_RO_CACHE_FILE || ".hinkal-cache-ro.json",
    });
    const balances = await ro.getTotalBalances([chainId]);
    return (balances.get(chainId) ?? [])
      .filter((b: any) => BigInt(b.balance ?? 0) > 0n)
      .map((b: any) => ({ chainId, token: b.erc20Address as string, balance: String(b.balance) }));
  }
}
