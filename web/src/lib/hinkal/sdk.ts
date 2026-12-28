/**
 * Real Hinkal SDK adapter (BNB mainnet, chainId 56) - wrapped so route
 * handlers never touch @hinkal/common directly.
 *
 * Fail-closed production invariants (P-01 & P-03):
 *  - Requires explicit PONGO_MODE=production, CHAIN_ID=56, durable Postgres DATABASE_URL,
 *    PONGO_DEMO_MODE off, valid 32-byte TREASURY_PRIVATE_KEY, and explicit BNB_RPC_URL.
 *  - Verifies live RPC eth_chainId === 56 in health AND before EVERY read and write call.
 *  - Mode B1 (PRIVATE_TRANSFER) and Mode B2 (DEPOSIT_FOR_OTHER) fail closed in SDK production
 *    until recipient-bound commitment proofs are verified against live BSC receipt fixtures.
 */
import { createRequire } from "node:module";
import { join } from "node:path";
import { ethers } from "ethers";
import { assertDurableDatabaseUrl, assertProductionChainId, isProductionMode, parseStrictBscChainIdHex } from "../env";
import type { FundingEvidence, TransferLog } from "../funding";
import { HINKAL_BSC_ADDRESSES } from "../funding";
import type { AdapterHealth, FeeQuote, HinkalAdapter, ReceiptStatus, SendStatus, TokenBalance } from "./types";

const NATIVE = "0x0000000000000000000000000000000000000000";

/**
 * Load @hinkal/common CJS entrypoints via native Node createRequire anchored at process.cwd()/package.json
 * so neither Turbopack nor webpack rewrites specifiers into numeric bundler module IDs on serverless.
 */
function runtimeRequire(id: string): any {
  const cwdReq = createRequire(join(process.cwd(), "package.json"));
  try {
    return cwdReq(id);
  } catch {
    const fileReq = createRequire(import.meta.url);
    return fileReq(id);
  }
}

function loadSdk() {
  const helpers = runtimeRequire("@hinkal/common/providers/prepareEthersHinkal");
  const { ExternalActionId } = runtimeRequire("@hinkal/common");
  return { helpers, ExternalActionId };
}

function parseRelayerAllowlist(raw = process.env.HINKAL_RELAYER_ADDRESSES): Set<string> | null {
  if (!raw || !raw.trim()) return null;
  const parts = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const addr of parts) {
    if (!/^0x[a-f0-9]{40}$/.test(addr)) {
      throw new Error(`Invalid address in HINKAL_RELAYER_ADDRESSES: ${addr}`);
    }
  }
  return parts.length ? new Set(parts) : null;
}

export class SdkHinkalAdapter implements HinkalAdapter {
  readonly kind = "sdk" as const;
  private provider: ethers.JsonRpcProvider;
  private wallet: ethers.Wallet;
  private chainIdNum: number;
  private allowedRelayers: Set<string> | null;
  private hinkalPromise: Promise<any> | null = null;

  constructor(customProvider?: ethers.JsonRpcProvider) {
    // Independent fail-closed guards (P-03) so direct construction can never bypass production invariants.
    if (!isProductionMode()) {
      throw new Error("SdkHinkalAdapter requires explicit PONGO_MODE=production");
    }
    if (process.env.PONGO_DEMO_MODE === "1") {
      throw new Error("SdkHinkalAdapter refuses PONGO_DEMO_MODE=1");
    }
    const chainId = assertProductionChainId();
    assertDurableDatabaseUrl();

    const key = process.env.TREASURY_PRIVATE_KEY?.trim();
    if (!key || !/^0x[a-fA-F0-9]{64}$/.test(key)) {
      throw new Error("TREASURY_PRIVATE_KEY must be a valid 0x + 64 hex private key for HINKAL_ADAPTER=sdk");
    }
    const rpcUrl = process.env.BNB_RPC_URL?.trim();
    if (!rpcUrl || !/^https?:\/\//i.test(rpcUrl)) {
      throw new Error("Trusted BNB_RPC_URL (https://...) is required for HINKAL_ADAPTER=sdk");
    }

    this.chainIdNum = chainId;
    this.allowedRelayers = parseRelayerAllowlist();
    this.provider = customProvider ?? new ethers.JsonRpcProvider(rpcUrl, chainId, { staticNetwork: true });
    this.wallet = new ethers.Wallet(key, this.provider);
  }

  /** Independently query live RPC eth_chainId with strict hex quantity parsing (P-03). */
  async assertRpcChain(): Promise<number> {
    const rawHex: unknown = await this.provider.send("eth_chainId", []);
    const reported = parseStrictBscChainIdHex(rawHex);
    if (reported !== this.chainIdNum) {
      throw new Error(`RPC eth_chainId mismatch: expected ${this.chainIdNum}, got ${reported}`);
    }
    return reported;
  }

  async checkHealth(): Promise<AdapterHealth> {
    const reported = await this.assertRpcChain();
    return { chainId: reported, chainVerified: reported === 56 };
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
    await this.assertRpcChain();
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
    await this.assertRpcChain();
    const h = await this.hinkal();
    const tx = await h.deposit(chainId, [token], [BigInt(amount)]);
    return { txHash: (tx as ethers.TransactionResponse).hash };
  }

  async privateSendBatch(args: { chainId: number; token: string; recipients: string[]; amounts: string[]; completionUnixSec?: number }) {
    await this.assertRpcChain();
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
    await this.assertRpcChain();
    const h = await this.hinkal();
    return (await h.checkSendTransactionStatus(scheduleId)) as SendStatus;
  }

  async privateTransfer(_args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }): Promise<{ txHash: string }> {
    // Fail-closed (P-01): Mode B1 shielded transfers do not emit public recipient/amount proofs.
    // Disabled in SDK production until recipient-bound commitment/viewing-key proofs are implemented and verified.
    throw new Error(
      "Mode B1 (PRIVATE_TRANSFER) is disabled in SDK production until recipient-bound shielded credit proofs are verified; use Mode A (PRIVATE_SEND_BATCH)",
    );
  }

  async depositForOther(_args: { chainId: number; token: string; amount: string; recipientInfoRaw: string }): Promise<{ txHash: string }> {
    // Fail-closed (P-01): Mode B2 public deposit receipts do not prove recipientInfoRaw binding without commitment decoding.
    // Disabled in SDK production until live recipient-binding proofs are implemented and verified.
    throw new Error(
      "Mode B2 (DEPOSIT_FOR_OTHER) is disabled in SDK production until recipientInfoRaw commitment binding is verified on live BSC receipts; use Mode A (PRIVATE_SEND_BATCH)",
    );
  }

  async readOnlyBalances(viewingKey: string, chainId: number): Promise<TokenBalance[]> {
    await this.assertRpcChain();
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

  private transfersOf(receipt: ethers.TransactionReceipt): TransferLog[] {
    const out: TransferLog[] = [];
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
    const verifiedChain = await this.assertRpcChain();
    const [receipt, tx, head] = await Promise.all([
      this.provider.getTransactionReceipt(txHash),
      this.provider.getTransaction(txHash),
      this.provider.getBlockNumber(),
    ]);
    if (!receipt) {
      return {
        found: false,
        success: false,
        confirmations: 0,
        chainId: verifiedChain,
        from: tx?.from ?? null,
        to: tx?.to ?? null,
        transfers: [],
        logEmitters: [],
        hinkalLogIndex: null,
        recipientBindingHash: null,
        privateCreditProof: null,
      };
    }
    const to = tx?.to ?? null;
    const hinkalLog = receipt.logs.find((l) => HINKAL_BSC_ADDRESSES.has(l.address.toLowerCase()));
    return {
      found: true,
      success: receipt.status === 1,
      confirmations: Math.max(1, head - receipt.blockNumber + 1),
      chainId: verifiedChain,
      from: receipt.from ?? null,
      to,
      transfers: receipt.status === 1 ? this.transfersOf(receipt) : [],
      logEmitters: receipt.logs.map((l) => l.address),
      hinkalLogIndex: hinkalLog ? hinkalLog.index : null,
      recipientBindingHash: null,
      privateCreditProof: null,
    };
  }

  async getFundingEvidence(txHash: string, _req: { from: string; token: string; minAmount: string }): Promise<FundingEvidence> {
    const verifiedChain = await this.assertRpcChain();
    const [tx, receipt, head] = await Promise.all([
      this.provider.getTransaction(txHash),
      this.provider.getTransactionReceipt(txHash),
      this.provider.getBlockNumber(),
    ]);
    if (!tx || !receipt) return { found: false, success: false, confirmations: 0, chainId: verifiedChain, from: null, to: null, transfers: [], logEmitters: [] };
    const to = tx.to ?? null;
    return {
      found: true,
      success: receipt.status === 1,
      confirmations: Math.max(1, head - receipt.blockNumber + 1),
      chainId: verifiedChain,
      from: tx.from ?? null,
      to,
      transfers: receipt.status === 1 ? this.transfersOf(receipt) : [],
      logEmitters: receipt.logs.map((l) => l.address),
    };
  }

  getTreasuryAddress(): string | null {
    return this.wallet.address.toLowerCase();
  }

  getAllowedRelayers(): Set<string> | null {
    return this.allowedRelayers;
  }

  supportedPayoutModes(): ("PRIVATE_SEND_BATCH" | "PRIVATE_TRANSFER" | "DEPOSIT_FOR_OTHER")[] {
    return ["PRIVATE_SEND_BATCH"];
  }

  supportedReportModes(): ("PUBLIC_ROUTING" | "SHIELDED_BALANCE")[] {
    return ["PUBLIC_ROUTING"];
  }
}
