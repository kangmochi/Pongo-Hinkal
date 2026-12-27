/**
 * LIVE POC - real BNB Smart Chain mainnet (chainId 56) transactions.
 *
 * !! MOVES REAL FUNDS (default 3.0 USDT across 4 legs + ~0.001 BNB gas/fees) !!
 * Requires:
 *   POC_PRIVATE_KEY   funded wallet (treasury)
 *   POC_SECOND_ADDRESS  a second public address that receives Mode A payouts
 *   CONFIRM_LIVE=pongo  explicit go signal
 *   POC_MAX_USD         hard budget guard (default 5)
 *
 * Flow (Pongo blueprint Goal 1):
 *   1. shield 1 USDT  -> project private balance            (deposit)
 *   2. Mode A: private_send batch, 2 recipients (0.5 + 0.5 USDT) -> depositAndWithdraw + scheduleId polling
 *   3. Mode B2: depositForOther 0.5 USDT to a researcher's recipientInfo
 *   4. Mode B1: private_transfer from treasury private balance to researcher's recipientInfo
 *   5. Viewing key: export nullifying key, read private balance in a read-only session
 *
 * Run: CONFIRM_LIVE=pongo npm run poc:live
 */
import "dotenv/config";
import fs from "node:fs";
import { ethers } from "ethers";
import { createHash } from "node:crypto";
import { hinkalFromWallet, hinkalReadOnlyFromKey, BNB_CHAIN_ID, BNB_RPC, TOKENS, assertBudget, DEFAULTS, defaultFeeHaircutUsd } from "./sdk.js";

const ERC20_ABI = ["function balanceOf(address) view returns (uint256)"] as const;
const SHIELD_USD = 1; // step 1
const MODE_A_TOTAL_USD = 1; // step 2 (0.5 + 0.5)
const MODE_B_USD = 0.5; // steps 3 & 4
const MAX_FEE_BNB = ethers.parseEther(String(DEFAULTS.maxGasBnb));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (k: string, v?: unknown) =>
  console.log(v === undefined ? k : `[${new Date().toISOString()}] ${k}: ${typeof v === "string" ? v : JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x))}`);

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

async function pollStatus(hinkal: any, scheduleId: string, timeoutMs = 15 * 60_000) {
  const start = Date.now();
  let last = "";
  while (Date.now() - start < timeoutMs) {
    const st = await hinkal.checkSendTransactionStatus(scheduleId);
    const summary = (st.transactions ?? []).map((t: any) => `${t.status}${t.txHash ? `:${t.txHash}` : ""}`).join("|");
    if (summary !== last) {
      log("schedule", { scheduleId, summary });
      last = summary;
    }
    const statuses = (st.transactions ?? []).map((t: any) => t.status);
    if (statuses.length && statuses.every((s: string) => ["completed", "failed", "deposit_failed"].includes(s))) return st;
    await sleep(15_000);
  }
  throw new Error(`schedule ${scheduleId} did not finish within ${timeoutMs} ms`);
}

async function main() {
  if (process.env.CONFIRM_LIVE !== "pongo") throw new Error("Set CONFIRM_LIVE=pongo to run live POC");
  // every token leg is summed (steps 3 and 4 each move MODE_B_USD) + fee haircut checked inside assertBudget
  // fee haircut is derived from the max gas allowance and a conservative BNB price (audit F-12 retest)
  assertBudget(SHIELD_USD + MODE_A_TOTAL_USD + MODE_B_USD + MODE_B_USD, defaultFeeHaircutUsd());

  const provider = new ethers.JsonRpcProvider(BNB_RPC, BNB_CHAIN_ID, { staticNetwork: true });
  const wallet = new ethers.Wallet(requireEnv("POC_PRIVATE_KEY"), provider);
  const second = requireEnv("POC_SECOND_ADDRESS");
  const cfg = { useFileCache: false };
  const hinkal = await hinkalFromWallet(wallet as any, cfg);
  const out: Record<string, unknown> = { wallet: wallet.address, second, startedAt: new Date().toISOString() };

  const bnbBal = await provider.getBalance(wallet.address);
  log("treasury", { address: wallet.address, bnb: ethers.formatEther(bnbBal) });
  if (bnbBal < MAX_FEE_BNB) throw new Error(`Treasury BNB below ${DEFAULTS.maxGasBnb} - top up gas first`);

  // 0. researcher private identity: MUST be a wallet the operator controls (recovery key kept by caller)
  const researcherWallet = new ethers.Wallet(requireEnv("POC_RESEARCHER_PRIVATE_KEY"));
  const researcher = await hinkalFromWallet(researcherWallet.connect(provider) as any, {
    useFileCache: false,
  });
  const researcherInfo = researcher.getRecipientInfo();
  log("researcher.recipientInfo.parts", researcherInfo.split(",").length);

  // 1. Shield
  log("step1 shield", `${SHIELD_USD} USDT`);
  const dep = await hinkal.deposit(BNB_CHAIN_ID, [TOKENS.USDT], [ethers.parseUnits(String(SHIELD_USD), 18)]);
  out.deposit = (dep as ethers.TransactionResponse).hash ?? dep;
  log("step1 deposit", out.deposit);
  let shieldSeen = false;
  for (let i = 0; i < 20; i++) {
    const b = await hinkal.getTotalBalances([BNB_CHAIN_ID]);
    const usdt = (b.get(BNB_CHAIN_ID) ?? []).find((t: any) => t.erc20Address.toLowerCase() === TOKENS.USDT.toLowerCase());
    if (usdt && BigInt(usdt.balance) > 0n) { log("step1 privateBalance", usdt.balance); shieldSeen = true; break; }
    await sleep(6000);
  }
  if (!shieldSeen) throw new Error("step1 FAILED: shielded USDT balance never appeared in private balance");

  // 2. Mode A - private_send batch (2 recipients)
  log("step2 private_send batch", `${MODE_A_TOTAL_USD} USDT -> 2 recipients`);
  const amountEach = ethers.parseUnits(String(MODE_A_TOTAL_USD / 2), 18);
  const usdt = new ethers.Contract(TOKENS.USDT, ERC20_ABI, provider);
  const secondBefore: bigint = await usdt.balanceOf(second);
  const treasuryBefore: bigint = await usdt.balanceOf(wallet.address);
  const ps = await hinkal.depositAndWithdraw(BNB_CHAIN_ID, TOKENS.USDT, [amountEach, amountEach], [second, wallet.address]);
  out.privateSend = { depositTxHash: ps.depositTxHash, scheduleId: ps.scheduleId };
  log("step2 result", out.privateSend);
  out.privateSendStatus = await pollStatus(hinkal, ps.scheduleId);
  log("step2 final", out.privateSendStatus);

  // 3. Mode B2 - depositForOther (public -> researcher private balance)
  log("step3 depositForOther", `${MODE_B_USD} USDT`);
  const dfo = await hinkal.depositForOther(BNB_CHAIN_ID, [TOKENS.USDT], [ethers.parseUnits(String(MODE_B_USD), 18)], researcherInfo);
  out.depositForOther = (dfo as ethers.TransactionResponse).hash ?? dfo;
  log("step3 tx", out.depositForOther);

  // wait for private balance to reflect, then 4. Mode B1 - private_transfer
  await sleep(30_000);
  log("step4 private_transfer", `${MODE_B_USD} USDT`);
  try {
    out.privateTransfer = await hinkal.transfer(BNB_CHAIN_ID, [TOKENS.USDT], [ethers.parseUnits(String(MODE_B_USD), 18)], researcherInfo);
    log("step4 tx", out.privateTransfer);
  } catch (e) {
    log("step4 error", String((e as Error).message).slice(0, 300));
    out.privateTransferError = String((e as Error).message);
  }

  // 5. Viewing key - read-only disclosure of the researcher's private balance
  const nullifyingKey = researcher.getNullifyingKey();
  // never persist the raw viewing key: only a short fingerprint for correlation (audit F-08 retest)
  out.viewingKeyFingerprint = createHash("sha256").update(nullifyingKey).digest("hex").slice(0, 12);
  const ro = await hinkalReadOnlyFromKey(researcherWallet.connect(provider) as any, nullifyingKey, {
    useFileCache: false,
  });
  const bals = await ro.getTotalBalances([BNB_CHAIN_ID]);
  out.researcherPrivateBalance = (bals.get(BNB_CHAIN_ID) ?? [])
    .filter((t: any) => BigInt(t.balance ?? 0) > 0n)
    .map((t: any) => ({ token: t.erc20Address, balance: t.balance }));
  log("step5 viewingKey read", out.researcherPrivateBalance);

  const file = `poc-live-result-${Date.now()}.json`;
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  log("saved", file);
  // failure guard: every Mode A leg must be completed and step 4 must have succeeded (audit round 3)
  const psStatuses = ((out.privateSendStatus as { transactions?: { status: string }[] } | undefined)?.transactions ?? []).map((t) => t.status);
  const modeAFailed = psStatuses.length === 0 || psStatuses.some((x) => x !== "completed");
  if (modeAFailed) {
    console.error("LIVE POC PARTIAL: Mode A legs did not all complete:", psStatuses.join(","));
    process.exit(1);
  }
  if (out.privateTransferError) {
    console.error("LIVE POC PARTIAL: step4 private_transfer failed, see", file);
    process.exit(1);
  }
  const secondAfter: bigint = await usdt.balanceOf(second);
  if (secondAfter - secondBefore < amountEach) {
    console.error(`LIVE POC PARTIAL: recipient balance delta ${secondAfter - secondBefore} < expected ${amountEach}`);
    process.exit(1);
  }
  const researcherPriv = (out.researcherPrivateBalance as { token?: string; balance: string }[] | undefined) ?? [];
  const usdtPriv = researcherPriv.find((b) => (b.token ?? "").toLowerCase() === TOKENS.USDT.toLowerCase());
  if (!usdtPriv || BigInt(usdtPriv.balance) < ethers.parseUnits(String(MODE_B_USD), 18)) {
    console.error("LIVE POC PARTIAL: researcher private USDT balance missing or below expected");
    process.exit(1);
  }
  void treasuryBefore;
  process.exit(0);
}

main().catch((e) => {
  console.error("LIVE POC FAILED:", e);
  process.exit(1);
});
