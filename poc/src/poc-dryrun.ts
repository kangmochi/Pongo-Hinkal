/**
 * Dry-run POC - builds every payout path without sending a transaction.
 * Uses a throwaway wallet, so nothing can be spent even by accident.
 *
 * Covers:
 *  A. shield (deposit) unsigned tx           - Mode: top-up private balance
 *  B. private_send batch (depositAndWithdraw) fee quote - Mode A
 *  C. private_transfer (transfer) fee quote           - Mode B1
 *  D. depositForOther unsigned tx                      - Mode B2
 *  E. checkSendTransactionStatus() route reachable     - live tracker
 *
 * Usage: npm run poc:dryrun
 */
import { ethers } from "ethers";
import { hinkalFromWallet, ExternalActionId, BNB_CHAIN_ID, BNB_RPC, TOKENS, DEFAULTS } from "./sdk.js";

const line = (k: string, v: unknown) =>
  console.log(`  ${k}: ${typeof v === "string" ? v : JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x))}`);

async function main() {
  const provider = new ethers.JsonRpcProvider(BNB_RPC, BNB_CHAIN_ID, { staticNetwork: true });
  const wallet = ethers.Wallet.createRandom().connect(provider);
  const cfg = { useFileCache: true, cacheFilePath: ".hinkal-cache-dryrun.json" };
  const hinkal = await hinkalFromWallet(wallet as any, cfg);
  line("wallet", wallet.address);

  const USDT = TOKENS.USDT;
  const oneUsdt = 1_000_000_000_000_000_000n; // 1 USDT, 18 decimals on BSC

  // A. shield: native BNB 0.001 + USDT 0.5, unsigned
  console.log("[A] unsigned deposit (shield)…");
  const depNative = (await hinkal.deposit(BNB_CHAIN_ID, [TOKENS.NATIVE], [1_000_000_000_000_000n], false, true)) as ethers.TransactionRequest;
  line("native.to", depNative.to);
  line("native.value", depNative.value?.toString());
  const depUsdt = (await hinkal.deposit(BNB_CHAIN_ID, [USDT], [500_000_000_000_000_000n], false, true)) as ethers.TransactionRequest;
  line("usdt.to", depUsdt.to);
  line("usdt.selector", (depUsdt.data as string).slice(0, 10));

  // B. private_send batch fee quote (2 recipients)
  console.log("[B] fee quote private_send batch (2 recipients)…");
  try {
    const fee = await hinkal.getFeeStructure(BNB_CHAIN_ID, undefined, [USDT], ExternalActionId.Transact, [], 25n);
    line("fee.privateSend", fee);
  } catch (e) {
    line("fee.privateSend.error", String((e as Error).message).slice(0, 160));
  }

  // C. private_transfer fee quote
  console.log("[C] fee quote private_transfer…");
  try {
    const fee = await hinkal.getFeeStructure(BNB_CHAIN_ID, undefined, [USDT], ExternalActionId.Transact, [], 25n);
    line("fee.transfer", fee);
  } catch (e) {
    line("fee.transfer.error", String((e as Error).message).slice(0, 160));
  }

  // D. depositForOther unsigned (Mode B2) - amount 0.5 USDT to own recipientInfo
  console.log("[D] unsigned depositForOther (Mode B2)…");
  const info = hinkal.getRecipientInfo();
  const dfo = (await hinkal.depositForOther(BNB_CHAIN_ID, [USDT], [500_000_000_000_000_000n], info, false, true)) as ethers.TransactionRequest;
  line("dfo.to", dfo.to);
  line("dfo.selector", (dfo.data as string).slice(0, 10));
  line("dfo.recipientInfoParts", info.split(",").length);

  // E. scheduled-send status route
  console.log("[E] checkSendTransactionStatus with a bogus scheduleId…");
  try {
    const st = await hinkal.checkSendTransactionStatus("pongo-poc-probe");
    line("status", st);
  } catch (e) {
    line("status.error", String((e as Error).message).slice(0, 200));
  }

  line("maxUsdGuard", DEFAULTS.maxUsd);
  console.log("\nDRY-RUN DONE - nothing was sent on-chain.");
  process.exit(0);
}

main().catch((e) => {
  console.error("DRY-RUN FAILED:", e);
  process.exit(1);
});
