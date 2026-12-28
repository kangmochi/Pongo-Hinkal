/**
 * LIVE POC - real BNB Smart Chain mainnet (chainId 56) transactions.
 *
 * !! MOVES REAL FUNDS (default 3.0 USDT across 4 legs + ~0.001 BNB gas/fees) !!
 * Requires:
 *   POC_PRIVATE_KEY              funded wallet (treasury)
 *   POC_RESEARCHER_PRIVATE_KEY   controlled researcher wallet (used for Mode B & Mode A leg 2)
 *   POC_SECOND_ADDRESS           second controlled public address for Mode A leg 1
 *   POC_THIRD_ADDRESS            (optional) third controlled public address for Mode A leg 2; defaults to researcher wallet
 *   CONFIRM_LIVE=pongo           explicit go signal
 *   POC_MAX_USD                  hard budget guard (default 5)
 *
 * Flow (Pongo blueprint Goal 1, hardened per P-06):
 *   1. shield 1 USDT  -> treasury private balance (baseline-verified delta)
 *   2. Mode A: private_send batch, 2 distinct controlled recipients (0.5 + 0.5 USDT) -> BOTH deltas + receipts verified
 *   3. Mode B2: depositForOther 0.5 USDT -> receipt confirmed + independent researcher private-balance delta verified
 *   4. Mode B1: private_transfer 0.5 USDT -> receipt confirmed + independent researcher private-balance delta verified
 *   5. Viewing key: export nullifying key, verify total delta >= both Mode B legs, and verify spend attempt throws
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
const FEE_TOLERANCE_BPS = 500n; // allow up to 5% relayer/protocol fee haircut
const MIN_CONFIRMATIONS = 2;
const MAX_FEE_BNB = ethers.parseEther(String(DEFAULTS.maxGasBnb));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (k: string, v?: unknown) =>
  console.log(v === undefined ? k : `[${new Date().toISOString()}] ${k}: ${typeof v === "string" ? v : JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x))}`);

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

function minNetOf(gross: bigint): bigint {
  return gross - (gross * FEE_TOLERANCE_BPS) / 10_000n;
}

async function getPrivateUsdt(hinkalInstance: any): Promise<bigint> {
  const bals = await hinkalInstance.getTotalBalances([BNB_CHAIN_ID]);
  const entry = (bals.get(BNB_CHAIN_ID) ?? []).find((t: any) => (t.erc20Address ?? "").toLowerCase() === TOKENS.USDT.toLowerCase());
  return entry ? BigInt(entry.balance ?? 0) : 0n;
}

async function waitForTxConfirmed(provider: ethers.JsonRpcProvider, txHash: string, label: string, timeoutMs = 180_000) {
  if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) throw new Error(`${label} returned invalid txHash: ${txHash}`);
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const [receipt, head] = await Promise.all([provider.getTransactionReceipt(txHash), provider.getBlockNumber()]);
    if (receipt) {
      if (receipt.status !== 1) throw new Error(`${label} transaction reverted on-chain (${txHash})`);
      const confs = Math.max(1, head - receipt.blockNumber + 1);
      if (confs >= MIN_CONFIRMATIONS) {
        log(`${label} confirmed`, { txHash, confirmations: confs, block: receipt.blockNumber });
        return receipt;
      }
    }
    await sleep(4_000);
  }
  throw new Error(`${label} tx ${txHash} did not reach ${MIN_CONFIRMATIONS} confirmations within ${timeoutMs} ms`);
}

async function waitForPrivateDelta(hinkalInstance: any, before: bigint, minDelta: bigint, label: string, timeoutMs = 180_000): Promise<bigint> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const cur = await getPrivateUsdt(hinkalInstance);
    const delta = cur - before;
    if (delta >= minDelta) {
      log(`${label} private delta verified`, { before: before.toString(), after: cur.toString(), delta: delta.toString() });
      return cur;
    }
    await sleep(6_000);
  }
  const finalBal = await getPrivateUsdt(hinkalInstance);
  throw new Error(`${label} FAILED: private USDT delta ${finalBal - before} < expected minimum ${minDelta}`);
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
  assertBudget(SHIELD_USD + MODE_A_TOTAL_USD + MODE_B_USD + MODE_B_USD, defaultFeeHaircutUsd());

  const provider = new ethers.JsonRpcProvider(BNB_RPC, BNB_CHAIN_ID, { staticNetwork: true });
  const rpcChainHex = (await provider.send("eth_chainId", [])) as string;
  if (Number.parseInt(rpcChainHex, 16) !== BNB_CHAIN_ID) {
    throw new Error(`RPC eth_chainId mismatch: expected ${BNB_CHAIN_ID}, got ${rpcChainHex}`);
  }

  const wallet = new ethers.Wallet(requireEnv("POC_PRIVATE_KEY"), provider);
  const researcherWallet = new ethers.Wallet(requireEnv("POC_RESEARCHER_PRIVATE_KEY"));
  const second = ethers.getAddress(requireEnv("POC_SECOND_ADDRESS"));
  const third = ethers.getAddress(process.env.POC_THIRD_ADDRESS || researcherWallet.address);
  if (second.toLowerCase() === third.toLowerCase()) {
    throw new Error("Mode A requires two distinct controlled recipients (POC_SECOND_ADDRESS != POC_THIRD_ADDRESS/researcher)");
  }
  if (second.toLowerCase() === wallet.address.toLowerCase() || third.toLowerCase() === wallet.address.toLowerCase()) {
    throw new Error("Mode A recipients must be distinct from the treasury wallet so both incoming deltas are cleanly measured");
  }

  const cfg = { useFileCache: false };
  const hinkal = await hinkalFromWallet(wallet as any, cfg);
  const out: Record<string, unknown> = { wallet: wallet.address, second, third, startedAt: new Date().toISOString() };

  const bnbBal = await provider.getBalance(wallet.address);
  log("treasury", { address: wallet.address, bnb: ethers.formatEther(bnbBal) });
  if (bnbBal < MAX_FEE_BNB) throw new Error(`Treasury BNB below ${DEFAULTS.maxGasBnb} - top up gas first`);

  const researcher = await hinkalFromWallet(researcherWallet.connect(provider) as any, { useFileCache: false });
  const researcherInfo = researcher.getRecipientInfo();
  log("researcher.recipientInfo.parts", researcherInfo.split(",").length);

  // 1. Shield (baseline-verified delta)
  const shieldAmt = ethers.parseUnits(String(SHIELD_USD), 18);
  const treasuryPrivBefore = await getPrivateUsdt(hinkal);
  log("step1 shield", `${SHIELD_USD} USDT`);
  const dep = await hinkal.deposit(BNB_CHAIN_ID, [TOKENS.USDT], [shieldAmt]);
  const depHash = String((dep as ethers.TransactionResponse).hash ?? dep);
  out.deposit = depHash;
  log("step1 deposit", depHash);
  await waitForTxConfirmed(provider, depHash, "step1 shield");
  await waitForPrivateDelta(hinkal, treasuryPrivBefore, minNetOf(shieldAmt), "step1 shield");

  // 2. Mode A - private_send batch (2 distinct controlled recipients, BOTH deltas + receipts independently verified)
  log("step2 private_send batch", `${MODE_A_TOTAL_USD} USDT -> 2 recipients (${second}, ${third})`);
  const amountEach = ethers.parseUnits(String(MODE_A_TOTAL_USD / 2), 18);
  const minModeALeg = minNetOf(amountEach);
  const usdt = new ethers.Contract(TOKENS.USDT, ERC20_ABI, provider);
  const secondBefore: bigint = await usdt.balanceOf(second);
  const thirdBefore: bigint = await usdt.balanceOf(third);
  const ps = await hinkal.depositAndWithdraw(BNB_CHAIN_ID, TOKENS.USDT, [amountEach, amountEach], [second, third]);
  out.privateSend = { depositTxHash: ps.depositTxHash, scheduleId: ps.scheduleId };
  log("step2 result", out.privateSend);
  const psStatus = await pollStatus(hinkal, ps.scheduleId);
  out.privateSendStatus = psStatus;
  log("step2 final", psStatus);

  const psTxs = (psStatus.transactions ?? []) as { status: string; txHash?: string | null }[];
  if (psTxs.length !== 2 || psTxs.some((t) => t.status !== "completed" || !t.txHash)) {
    throw new Error(`step2 FAILED: expected 2 completed legs with txHashes, got ${JSON.stringify(psTxs)}`);
  }
  for (let i = 0; i < psTxs.length; i++) {
    await waitForTxConfirmed(provider, psTxs[i].txHash as string, `step2 Mode A leg ${i}`);
  }
  const secondAfter: bigint = await usdt.balanceOf(second);
  const thirdAfter: bigint = await usdt.balanceOf(third);
  const secondDelta = secondAfter - secondBefore;
  const thirdDelta = thirdAfter - thirdBefore;
  out.modeADeltas = { secondDelta: secondDelta.toString(), thirdDelta: thirdDelta.toString(), minExpectedPerLeg: minModeALeg.toString() };
  if (secondDelta < minModeALeg) throw new Error(`step2 FAILED: recipient 1 delta ${secondDelta} < ${minModeALeg}`);
  if (thirdDelta < minModeALeg) throw new Error(`step2 FAILED: recipient 2 delta ${thirdDelta} < ${minModeALeg}`);

  // 3. Mode B2 - depositForOther (baseline -> confirm tx -> verify independent delta)
  const modeBAmt = ethers.parseUnits(String(MODE_B_USD), 18);
  const minModeBLeg = minNetOf(modeBAmt);
  const researcherBaseline = await getPrivateUsdt(researcher);
  log("step3 depositForOther", `${MODE_B_USD} USDT (baseline=${researcherBaseline})`);
  const dfo = await hinkal.depositForOther(BNB_CHAIN_ID, [TOKENS.USDT], [modeBAmt], researcherInfo);
  const dfoHash = String((dfo as ethers.TransactionResponse).hash ?? dfo);
  out.depositForOther = dfoHash;
  log("step3 tx", dfoHash);
  await waitForTxConfirmed(provider, dfoHash, "step3 depositForOther");
  const afterB2 = await waitForPrivateDelta(researcher, researcherBaseline, minModeBLeg, "step3 depositForOther");

  // 4. Mode B1 - private_transfer (baseline after B2 -> confirm tx -> verify independent second delta)
  log("step4 private_transfer", `${MODE_B_USD} USDT (baseline=${afterB2})`);
  const ptRes = await hinkal.transfer(BNB_CHAIN_ID, [TOKENS.USDT], [modeBAmt], researcherInfo);
  const ptHash = String((ptRes as ethers.TransactionResponse)?.hash ?? ptRes);
  out.privateTransfer = ptHash;
  log("step4 tx", ptHash);
  await waitForTxConfirmed(provider, ptHash, "step4 private_transfer");
  const afterB1 = await waitForPrivateDelta(researcher, afterB2, minModeBLeg, "step4 private_transfer");
  out.modeBDeltas = {
    baseline: researcherBaseline.toString(),
    afterB2: afterB2.toString(),
    afterB1: afterB1.toString(),
    legB2Delta: (afterB2 - researcherBaseline).toString(),
    legB1Delta: (afterB1 - afterB2).toString(),
    totalDelta: (afterB1 - researcherBaseline).toString(),
  };

  // 5. Viewing key - read-only disclosure verifies total delta >= 2 legs AND spend attempt is rejected
  const nullifyingKey = researcher.getNullifyingKey();
  out.viewingKeyFingerprint = createHash("sha256").update(nullifyingKey).digest("hex").slice(0, 12);
  const ro = await hinkalReadOnlyFromKey(researcherWallet.connect(provider) as any, nullifyingKey, { useFileCache: false });
  const roUsdt = await getPrivateUsdt(ro);
  out.researcherPrivateBalance = [{ token: TOKENS.USDT, balance: roUsdt.toString() }];
  log("step5 viewingKey read", out.researcherPrivateBalance);
  if (roUsdt - researcherBaseline < minModeBLeg * 2n) {
    throw new Error(`step5 FAILED: read-only total delta ${roUsdt - researcherBaseline} < 2 legs (${minModeBLeg * 2n})`);
  }
  let roSpendBlocked = false;
  try {
    await ro.transfer(BNB_CHAIN_ID, [TOKENS.USDT], [1n], researcherInfo);
  } catch {
    roSpendBlocked = true;
  }
  if (!roSpendBlocked) throw new Error("step5 FAILED: read-only viewing key session unexpectedly allowed transfer()");
  out.readOnlySpendBlocked = true;

  const file = `poc-live-result-${Date.now()}.json`;
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  log("saved", file);
  process.exit(0);
}

main().catch((e) => {
  console.error("LIVE POC FAILED:", e);
  process.exit(1);
});
