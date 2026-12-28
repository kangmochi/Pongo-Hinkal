/**
 * LIVE POC - real BNB Smart Chain mainnet (chainId 56) transactions.
 *
 * !! MOVES REAL FUNDS (default 3.0 USDT across 4 legs + ~0.001 BNB gas/fees) !!
 * Requires:
 *   POC_PRIVATE_KEY              funded wallet (treasury)
 *   POC_SECOND_PRIVATE_KEY       controlled wallet for Mode A leg 1 (proves control by key derivation)
 *   POC_RESEARCHER_PRIVATE_KEY   fresh isolated researcher wallet (proves control for Mode A leg 2 & Mode B)
 *   CONFIRM_LIVE=pongo           explicit go signal
 *   POC_MAX_USD                  hard budget guard (default 5)
 *
 * Flow (Pongo blueprint Goal 1, hardened per P-06):
 *   1. shield 1 USDT  -> treasury private balance (bounded [minNet, gross] delta)
 *   2. Mode A: private_send batch -> 2 key-controlled recipients (0.5 + 0.5 USDT):
 *      decodes canonical Hinkal ERC-20 Transfer log per receipt and requires exact delta === decoded log amount
 *   3. Mode B2: depositForOther 0.5 USDT -> fresh researcher wallet (baseline === 0), bounded [minNet, gross] delta
 *   4. Mode B1: private_transfer 0.5 USDT -> bounded [minNet, gross] delta on top of B2
 *   5. Viewing key: read-only balance MUST equal exact sum (legB2Delta + legB1Delta) and local
 *      read-only capability check (`getRecipientInfo()`) MUST throw "No signature provided" (never broadcasts on mainnet!)
 *
 * Run: CONFIRM_LIVE=pongo npm run poc:live
 */
import "dotenv/config";
import fs from "node:fs";
import { ethers } from "ethers";
import { createHash } from "node:crypto";
import { hinkalFromWallet, hinkalReadOnlyFromKey, BNB_CHAIN_ID, BNB_RPC, TOKENS, assertBudget, DEFAULTS, defaultFeeHaircutUsd } from "./sdk.js";

const ERC20_ABI = ["function balanceOf(address) view returns (uint256)"] as const;
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const HINKAL_BSC_ADDRESSES = new Set([
  "0x7cb60446d7635c68edf1c568cac74a1f98c1cfa4",
  "0x22ec8949e47795e01a8e42d60f7681075071fd95",
  "0x0fab8c78cc588d2dc2b96971685747fc980c08fb",
]);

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

function decodeHinkalWithdrawalLog(receipt: ethers.TransactionReceipt, expectedRecipient: string, minAmt: bigint, maxAmt: bigint): bigint {
  const target = expectedRecipient.toLowerCase();
  const token = TOKENS.USDT.toLowerCase();
  const matches: bigint[] = [];
  for (const l of receipt.logs) {
    if (l.address.toLowerCase() !== token) continue;
    if (l.topics.length < 3 || l.topics[0].toLowerCase() !== TRANSFER_TOPIC) continue;
    const from = ("0x" + l.topics[1].slice(26)).toLowerCase();
    const to = ("0x" + l.topics[2].slice(26)).toLowerCase();
    if (!HINKAL_BSC_ADDRESSES.has(from) || to !== target) continue;
    const amt = BigInt(l.data);
    if (amt >= minAmt && amt <= maxAmt) matches.push(amt);
  }
  if (matches.length !== 1) {
    throw new Error(`Expected exactly 1 canonical Hinkal USDT Transfer log to ${expectedRecipient} in [${minAmt}, ${maxAmt}], found ${matches.length}`);
  }
  return matches[0];
}

async function waitForBoundedPrivateDelta(
  hinkalInstance: any,
  before: bigint,
  minDelta: bigint,
  maxDelta: bigint,
  label: string,
  timeoutMs = 180_000,
): Promise<{ after: bigint; delta: bigint }> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const cur = await getPrivateUsdt(hinkalInstance);
    const delta = cur - before;
    if (delta > maxDelta) {
      throw new Error(`${label} FAILED: unexpected inflow delta ${delta} exceeds upper bound ${maxDelta} (wallet not isolated)`);
    }
    if (delta >= minDelta) {
      log(`${label} bounded private delta verified`, { before: before.toString(), after: cur.toString(), delta: delta.toString() });
      return { after: cur, delta };
    }
    await sleep(6_000);
  }
  const finalBal = await getPrivateUsdt(hinkalInstance);
  throw new Error(`${label} FAILED: private USDT delta ${finalBal - before} not in [${minDelta}, ${maxDelta}]`);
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
  if (process.env.ENABLE_EXPERIMENTAL_MODE_B_POC !== "1") {
    throw new Error("Use `npm run poc:mode-a` for the approved Mode A-only Stage 5 run. Full Mode B research PoC is disabled unless ENABLE_EXPERIMENTAL_MODE_B_POC=1.");
  }
  if (process.env.CONFIRM_LIVE !== "pongo") throw new Error("Set CONFIRM_LIVE=pongo to run live POC");
  assertBudget(SHIELD_USD + MODE_A_TOTAL_USD + MODE_B_USD + MODE_B_USD, defaultFeeHaircutUsd());

  const provider = new ethers.JsonRpcProvider(BNB_RPC, BNB_CHAIN_ID, { staticNetwork: true });
  const rpcChainHex: unknown = await provider.send("eth_chainId", []);
  if (typeof rpcChainHex !== "string" || !/^0x[1-9a-fA-F][0-9a-fA-F]*$/.test(rpcChainHex) || BigInt(rpcChainHex) !== BigInt(BNB_CHAIN_ID)) {
    throw new Error(`RPC eth_chainId mismatch or malformed quantity: expected 0x38 (${BNB_CHAIN_ID}), got ${JSON.stringify(rpcChainHex)}`);
  }

  // Cryptographic control of EVERY participant wallet is proven by deriving addresses from operator-controlled keys.
  const wallet = new ethers.Wallet(requireEnv("POC_PRIVATE_KEY"), provider);
  const secondWallet = new ethers.Wallet(requireEnv("POC_SECOND_PRIVATE_KEY"));
  const researcherWallet = new ethers.Wallet(requireEnv("POC_RESEARCHER_PRIVATE_KEY"));
  const second = secondWallet.address;
  const third = researcherWallet.address;
  if (new Set([wallet.address.toLowerCase(), second.toLowerCase(), third.toLowerCase()]).size !== 3) {
    throw new Error("Treasury, POC_SECOND_PRIVATE_KEY, and POC_RESEARCHER_PRIVATE_KEY must be 3 distinct wallets");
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

  // Strictly require an isolated fresh researcher private balance (baseline === 0, no override).
  const researcherBaseline = await getPrivateUsdt(researcher);
  if (researcherBaseline !== 0n) {
    throw new Error(`Fresh isolated researcher wallet required (expected 0 private USDT baseline, got ${researcherBaseline})`);
  }

  // 1. Shield (bounded [minNet, gross] delta)
  const shieldAmt = ethers.parseUnits(String(SHIELD_USD), 18);
  const treasuryPrivBefore = await getPrivateUsdt(hinkal);
  log("step1 shield", `${SHIELD_USD} USDT`);
  const dep = await hinkal.deposit(BNB_CHAIN_ID, [TOKENS.USDT], [shieldAmt]);
  const depHash = String((dep as ethers.TransactionResponse).hash ?? dep);
  out.deposit = depHash;
  log("step1 deposit", depHash);
  await waitForTxConfirmed(provider, depHash, "step1 shield");
  await waitForBoundedPrivateDelta(hinkal, treasuryPrivBefore, minNetOf(shieldAmt), shieldAmt, "step1 shield");

  // 2. Mode A - private_send batch (2 key-controlled recipients, receipt logs decoded + exact delta === log amount)
  log("step2 private_send batch", `${MODE_A_TOTAL_USD} USDT -> 2 controlled recipients (${second}, ${third})`);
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
  const expectedRecipients = [second, third];
  const decodedLegAmounts: bigint[] = [];
  for (let i = 0; i < psTxs.length; i++) {
    const rcpt = await waitForTxConfirmed(provider, psTxs[i].txHash as string, `step2 Mode A leg ${i}`);
    decodedLegAmounts.push(decodeHinkalWithdrawalLog(rcpt, expectedRecipients[i], minModeALeg, amountEach));
  }
  const secondAfter: bigint = await usdt.balanceOf(second);
  const thirdAfter: bigint = await usdt.balanceOf(third);
  const secondDelta = secondAfter - secondBefore;
  const thirdDelta = thirdAfter - thirdBefore;
  out.modeADeltas = {
    secondDelta: secondDelta.toString(),
    secondDecodedLog: decodedLegAmounts[0].toString(),
    thirdDelta: thirdDelta.toString(),
    thirdDecodedLog: decodedLegAmounts[1].toString(),
  };
  if (secondDelta !== decodedLegAmounts[0]) {
    throw new Error(`step2 FAILED: recipient 1 delta ${secondDelta} !== decoded Hinkal log ${decodedLegAmounts[0]}`);
  }
  if (thirdDelta !== decodedLegAmounts[1]) {
    throw new Error(`step2 FAILED: recipient 2 delta ${thirdDelta} !== decoded Hinkal log ${decodedLegAmounts[1]}`);
  }

  // 3. Mode B2 - depositForOther (bounded [minNet, gross] independent delta)
  const modeBAmt = ethers.parseUnits(String(MODE_B_USD), 18);
  const minModeBLeg = minNetOf(modeBAmt);
  log("step3 depositForOther", `${MODE_B_USD} USDT (baseline=${researcherBaseline})`);
  const dfo = await hinkal.depositForOther(BNB_CHAIN_ID, [TOKENS.USDT], [modeBAmt], researcherInfo);
  const dfoHash = String((dfo as ethers.TransactionResponse).hash ?? dfo);
  out.depositForOther = dfoHash;
  log("step3 tx", dfoHash);
  await waitForTxConfirmed(provider, dfoHash, "step3 depositForOther");
  const legB2 = await waitForBoundedPrivateDelta(researcher, researcherBaseline, minModeBLeg, modeBAmt, "step3 depositForOther");

  // 4. Mode B1 - private_transfer (bounded [minNet, gross] independent second delta)
  log("step4 private_transfer", `${MODE_B_USD} USDT (baseline=${legB2.after})`);
  const ptRes = await hinkal.transfer(BNB_CHAIN_ID, [TOKENS.USDT], [modeBAmt], researcherInfo);
  const ptHash = String((ptRes as ethers.TransactionResponse)?.hash ?? ptRes);
  out.privateTransfer = ptHash;
  log("step4 tx", ptHash);
  await waitForTxConfirmed(provider, ptHash, "step4 private_transfer");
  const legB1 = await waitForBoundedPrivateDelta(researcher, legB2.after, minModeBLeg, modeBAmt, "step4 private_transfer");
  out.modeBDeltas = {
    baseline: researcherBaseline.toString(),
    afterB2: legB2.after.toString(),
    afterB1: legB1.after.toString(),
    legB2Delta: legB2.delta.toString(),
    legB1Delta: legB1.delta.toString(),
    totalDelta: (legB2.delta + legB1.delta).toString(),
  };

  // 5. Viewing key - read-only balance MUST equal exact sum of verified Mode B legs,
  //    and local read-only capability check (no mainnet broadcast!) MUST reject signing.
  const nullifyingKey = researcher.getNullifyingKey();
  out.viewingKeyFingerprint = createHash("sha256").update(nullifyingKey).digest("hex").slice(0, 12);
  const ro = await hinkalReadOnlyFromKey(researcherWallet.connect(provider) as any, nullifyingKey, { useFileCache: false });
  const roUsdt = await getPrivateUsdt(ro);
  out.researcherPrivateBalance = [{ token: TOKENS.USDT, balance: roUsdt.toString() }];
  log("step5 viewingKey read", out.researcherPrivateBalance);
  const expectedTotal = researcherBaseline + legB2.delta + legB1.delta;
  if (roUsdt !== expectedTotal) {
    throw new Error(`step5 FAILED: read-only balance ${roUsdt} !== exact verified sum ${expectedTotal}`);
  }
  // Purely local read-only capability assertion (never broadcasts a transaction on mainnet).
  let roNoSignatureError = false;
  try {
    ro.getRecipientInfo();
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (/no signature/i.test(msg)) {
      roNoSignatureError = true;
    } else {
      throw new Error(`step5 FAILED: unexpected non-signature error from read-only session: ${msg}`);
    }
  }
  if (!roNoSignatureError) {
    throw new Error("step5 FAILED: read-only viewing key session did not reject signer-only getRecipientInfo()");
  }
  out.readOnlyCapabilityVerified = true;

  const file = `poc-live-result-${Date.now()}.json`;
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  log("saved", file);
  process.exit(0);
}

main().catch((e) => {
  console.error("LIVE POC FAILED:", e);
  process.exit(1);
});
