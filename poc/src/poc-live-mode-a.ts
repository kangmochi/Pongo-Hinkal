/**
 * STAGE 5 MODE A-ONLY LIVE POC — BNB Smart Chain Mainnet (chainId 56).
 *
 * !! MOVES REAL FUNDS (default 1.0 USDT across 2 Mode A legs + gas/fees) !!
 * HARD SCOPE: Mode A (`depositAndWithdraw` + `checkSendTransactionStatus`) ONLY.
 * Contains ZERO Mode B (`transfer` / `depositForOther`) code paths (P-06).
 *
 * Requires:
 *   POC_PRIVATE_KEY           funded treasury wallet
 *   POC_SECOND_PRIVATE_KEY    fresh operator-controlled recipient wallet 1 (key proves control)
 *   POC_THIRD_PRIVATE_KEY     fresh operator-controlled recipient wallet 2 (key proves control)
 *   CONFIRM_LIVE=pongo        explicit go signal
 *   POC_MAX_USD               hard budget guard (default 5)
 *
 * Run: CONFIRM_LIVE=pongo npm run poc:mode-a
 */
import "dotenv/config";
import fs from "node:fs";
import { ethers } from "ethers";
import { hinkalFromWallet, BNB_CHAIN_ID, BNB_RPC, TOKENS, assertBudget, DEFAULTS, defaultFeeHaircutUsd } from "./sdk.js";

const ERC20_ABI = ["function balanceOf(address) view returns (uint256)"] as const;
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const HINKAL_BSC_ADDRESSES = new Set([
  "0x7cb60446d7635c68edf1c568cac74a1f98c1cfa4",
  "0x22ec8949e47795e01a8e42d60f7681075071fd95",
  "0x0fab8c78cc588d2dc2b96971685747fc980c08fb",
]);

const MODE_A_TOTAL_USD = 1; // 0.5 + 0.5 USDT across 2 controlled recipients
const FEE_TOLERANCE_BPS = 500n;
const MIN_CONFIRMATIONS = 2;
const MAX_FEE_BNB = ethers.parseEther(String(DEFAULTS.maxGasBnb));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (k: string, v?: unknown) =>
  console.log(v === undefined ? k : `[${new Date().toISOString()}] ${k}: ${typeof v === "string" ? v : JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x))}`);

function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

/** Strict JSON-RPC QUANTITY parser for eth_chainId (rejects "38", "0x38junk", newlines, etc.). */
function assertStrictBscChainHex(raw: unknown): void {
  if (typeof raw !== "string" || !/^0x[1-9a-fA-F][0-9a-fA-F]*$/.test(raw)) {
    throw new Error(`Invalid RPC eth_chainId quantity: ${JSON.stringify(raw)}`);
  }
  const n = BigInt(raw);
  if (n !== BigInt(BNB_CHAIN_ID)) {
    throw new Error(`RPC eth_chainId mismatch: expected ${BNB_CHAIN_ID} (0x38), got ${n.toString()} (${raw})`);
  }
}

function minNetOf(gross: bigint): bigint {
  return gross - (gross * FEE_TOLERANCE_BPS) / 10_000n;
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
        log(`${label} confirmed`, { txHash, confirmations: confs, block: receipt.blockNumber, from: receipt.from, to: receipt.to });
        return receipt;
      }
    }
    await sleep(4_000);
  }
  throw new Error(`${label} tx ${txHash} did not reach ${MIN_CONFIRMATIONS} confirmations within ${timeoutMs} ms`);
}

function decodeHinkalWithdrawalLog(receipt: ethers.TransactionReceipt, expectedRecipient: string, minAmt: bigint, maxAmt: bigint): { amount: bigint; logIndex: number } {
  if (!receipt.to || !HINKAL_BSC_ADDRESSES.has(receipt.to.toLowerCase())) {
    throw new Error(`Withdrawal receipt target ${receipt.to} is not a canonical Hinkal contract`);
  }
  const target = expectedRecipient.toLowerCase();
  const token = TOKENS.USDT.toLowerCase();
  const matches: { amount: bigint; logIndex: number }[] = [];
  for (const l of receipt.logs) {
    if (l.address.toLowerCase() !== token) continue;
    if (l.topics.length < 3 || l.topics[0].toLowerCase() !== TRANSFER_TOPIC) continue;
    const from = ("0x" + l.topics[1].slice(26)).toLowerCase();
    const to = ("0x" + l.topics[2].slice(26)).toLowerCase();
    if (!HINKAL_BSC_ADDRESSES.has(from) || to !== target) continue;
    const amt = BigInt(l.data);
    if (amt >= minAmt && amt <= maxAmt) matches.push({ amount: amt, logIndex: l.index });
  }
  if (matches.length !== 1) {
    throw new Error(`Expected exactly 1 canonical Hinkal USDT Transfer log to ${expectedRecipient} in [${minAmt}, ${maxAmt}], found ${matches.length}`);
  }
  return matches[0];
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
  if (process.env.CONFIRM_LIVE !== "pongo") throw new Error("Set CONFIRM_LIVE=pongo to run Stage 5 Mode A live POC");
  assertBudget(MODE_A_TOTAL_USD, defaultFeeHaircutUsd());

  const provider = new ethers.JsonRpcProvider(BNB_RPC, BNB_CHAIN_ID, { staticNetwork: true });
  assertStrictBscChainHex(await provider.send("eth_chainId", []));

  // Derive all 3 participant addresses from operator-controlled private keys (cryptographic proof of control).
  const wallet = new ethers.Wallet(requireEnv("POC_PRIVATE_KEY"), provider);
  const recipient1 = new ethers.Wallet(requireEnv("POC_SECOND_PRIVATE_KEY")).address;
  const recipient2 = new ethers.Wallet(requireEnv("POC_THIRD_PRIVATE_KEY")).address;
  if (new Set([wallet.address.toLowerCase(), recipient1.toLowerCase(), recipient2.toLowerCase()]).size !== 3) {
    throw new Error("POC_PRIVATE_KEY, POC_SECOND_PRIVATE_KEY, and POC_THIRD_PRIVATE_KEY must be 3 distinct wallets");
  }

  const bnbBal = await provider.getBalance(wallet.address);
  log("treasury", { address: wallet.address, bnb: ethers.formatEther(bnbBal) });
  if (bnbBal < MAX_FEE_BNB) throw new Error(`Treasury BNB below ${DEFAULTS.maxGasBnb} - top up gas first`);

  const hinkal = await hinkalFromWallet(wallet as any, { useFileCache: false });
  const amountEach = ethers.parseUnits(String(MODE_A_TOTAL_USD / 2), 18);
  const minModeALeg = minNetOf(amountEach);
  const usdt = new ethers.Contract(TOKENS.USDT, ERC20_ABI, provider);
  const r1Before: bigint = await usdt.balanceOf(recipient1);
  const r2Before: bigint = await usdt.balanceOf(recipient2);

  log("modeA batch", `${MODE_A_TOTAL_USD} USDT -> [${recipient1}, ${recipient2}]`);
  const ps = await hinkal.depositAndWithdraw(BNB_CHAIN_ID, TOKENS.USDT, [amountEach, amountEach], [recipient1, recipient2]);
  log("modeA submitted", { depositTxHash: ps.depositTxHash, scheduleId: ps.scheduleId });
  await waitForTxConfirmed(provider, ps.depositTxHash, "modeA deposit");

  const psStatus = await pollStatus(hinkal, ps.scheduleId);
  const psTxs = (psStatus.transactions ?? []) as { status: string; txHash?: string | null }[];
  if (psTxs.length !== 2 || psTxs.some((t) => t.status !== "completed" || !t.txHash)) {
    throw new Error(`Mode A FAILED: expected 2 completed legs with txHashes, got ${JSON.stringify(psTxs)}`);
  }

  // Match each recipient to its confirmed canonical Hinkal withdrawal receipt (independent of array order).
  const receipts = await Promise.all(psTxs.map((t, idx) => waitForTxConfirmed(provider, t.txHash as string, `modeA leg ${idx}`)));
  const findLeg = (recipient: string) => {
    const found: { txHash: string; amount: bigint; logIndex: number; relayerFrom: string; to: string | null }[] = [];
    for (const rcpt of receipts) {
      try {
        const dec = decodeHinkalWithdrawalLog(rcpt, recipient, minModeALeg, amountEach);
        found.push({ txHash: rcpt.hash, amount: dec.amount, logIndex: dec.logIndex, relayerFrom: rcpt.from, to: rcpt.to });
      } catch {
        // receipt belongs to the other leg
      }
    }
    if (found.length !== 1) throw new Error(`Expected exactly 1 matching withdrawal receipt for ${recipient}, found ${found.length}`);
    return found[0];
  };

  const leg1 = findLeg(recipient1);
  const leg2 = findLeg(recipient2);
  if (leg1.txHash.toLowerCase() === leg2.txHash.toLowerCase() && leg1.logIndex === leg2.logIndex) {
    throw new Error("Both Mode A recipients matched the identical (txHash, logIndex)");
  }

  const r1After: bigint = await usdt.balanceOf(recipient1);
  const r2After: bigint = await usdt.balanceOf(recipient2);
  const r1Delta = r1After - r1Before;
  const r2Delta = r2After - r2Before;
  if (r1Delta !== leg1.amount) throw new Error(`Recipient 1 delta ${r1Delta} !== decoded Hinkal log ${leg1.amount}`);
  if (r2Delta !== leg2.amount) throw new Error(`Recipient 2 delta ${r2Delta} !== decoded Hinkal log ${leg2.amount}`);

  const out = {
    rail: "MODE_A_ONLY",
    chainId: BNB_CHAIN_ID,
    treasury: wallet.address,
    depositTxHash: ps.depositTxHash,
    scheduleId: ps.scheduleId,
    legs: [
      { recipient: recipient1, ...leg1, amount: leg1.amount.toString(), balanceDelta: r1Delta.toString() },
      { recipient: recipient2, ...leg2, amount: leg2.amount.toString(), balanceDelta: r2Delta.toString() },
    ],
    completedAt: new Date().toISOString(),
  };
  const file = `poc-mode-a-result-${Date.now()}.json`;
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  log("STAGE 5 MODE A POC PASSED", file);
  process.exit(0);
}

main().catch((e) => {
  console.error("STAGE 5 MODE A POC FAILED:", e);
  process.exit(1);
});
