/**
 * Read-only smoke POC - no funds moved, works with a throwaway random wallet.
 * Proves on BNB mainnet (chainId 56):
 *   1. ethers + @hinkal/common init against the live Hinkal API
 *   2. deterministic Hinkal identity (signature -> keys)
 *   3. getRecipientInfo() string (used by Pongo payout Mode B)
 *   4. viewing key: getNullifyingKey() + read-only session
 *   5. private balances read
 *   6. Hinkal contract bytecode exists on BSC at the SDK's BNB addresses
 *   7. unsigned calldata can be built for depositForOther (Mode B2)
 *
 * Usage: npm run poc:readonly
 */
import { ethers } from "ethers";
import { hinkalFromWallet, hinkalReadOnlyFromKey, BNB_CHAIN_ID, BNB_RPC, HINKAL_BNB, TOKENS, DEFAULTS } from "./sdk.js";

function line(k: string, v: unknown) {
  console.log(`  ${k}: ${typeof v === "string" ? v : JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x))}`);
}

async function main() {
  const provider = new ethers.JsonRpcProvider(BNB_RPC, BNB_CHAIN_ID, { staticNetwork: true });
  const net = await provider.getNetwork();
  const block = await provider.getBlockNumber();
  console.log(`[1] RPC ok - chainId=${net.chainId} block=${block}`);

  // Throwaway wallet: this POC is read-only, the wallet never needs funds.
  const wallet = process.env.POC_PRIVATE_KEY
    ? new ethers.Wallet(process.env.POC_PRIVATE_KEY, provider)
    : ethers.Wallet.createRandom().connect(provider);
  const ephemeral = !process.env.POC_PRIVATE_KEY;
  line("wallet", wallet.address);
  line("ephemeral", ephemeral);

  // Hinkal contracts present on BSC?
  for (const [name, addr] of Object.entries(HINKAL_BNB)) {
    const code = await provider.getCode(addr);
    console.log(`[6] contract ${name} ${addr} codeBytes=${(code.length - 2) / 2}`);
  }

  const cfg = { useFileCache: true, cacheFilePath: ephemeral ? ".hinkal-cache-ephemeral.json" : DEFAULTS.cacheFile };

  console.log("[2] initializing Hinkal (signs login message, derives keys)…");
  const t0 = Date.now();
  const hinkal = await hinkalFromWallet(wallet as any, cfg);
  console.log(`    ok in ${Date.now() - t0} ms - supported=${JSON.stringify(hinkal.getSupportedChains())}`);

  console.log("[3] recipientInfo (Mode B target string, pass raw):");
  const recipientInfo = hinkal.getRecipientInfo();
  // sensitive material is redacted from logs on purpose
  line("recipientInfo", `${recipientInfo.slice(0, 10)}…[redacted ${recipientInfo.length} chars]`);
  line("parts", recipientInfo.split(",").length);

  console.log("[4] viewing key (read-only, nullifying key):");
  const viewKey = hinkal.getNullifyingKey();
  line("nullifyingKey", `${viewKey.slice(0, 10)}…[redacted ${viewKey.length} chars]`);
  const ro = await hinkalReadOnlyFromKey(wallet as any, viewKey, cfg);
  // A nullifying-key session can read balances but must not be able to derive
  // spending material (getRecipientInfo needs the spending key) or move funds.
  let recipientBlocked = false;
  try {
    ro.getRecipientInfo();
  } catch (e) {
    recipientBlocked = true;
    line("readonly.getRecipientInfo.blocked", String((e as Error).message).slice(0, 80));
  }
  if (!recipientBlocked) throw new Error("read-only session exposed recipientInfo!");
  const roBals = await ro.getTotalBalances([BNB_CHAIN_ID]);
  line("readonly.balances.readable", roBals.has(BNB_CHAIN_ID));
  let spendBlocked = false;
  try {
    await ro.transfer(BNB_CHAIN_ID, [TOKENS.USDT], [1n], recipientInfo);
  } catch (e) {
    spendBlocked = true;
    line("readonly.transfer.blocked", String((e as Error).message).slice(0, 120));
  }
  if (!spendBlocked) throw new Error("read-only session was able to call transfer!");

  console.log("[5] private balances on BNB (chain 56):");
  const bals = await hinkal.getTotalBalances([BNB_CHAIN_ID]);
  const bnb = bals.get(BNB_CHAIN_ID) ?? [];
  line("tokenCount", bnb.length);
  line("nonZero", bnb.filter((b: any) => BigInt(b.balance ?? 0) > 0n).map((b: any) => ({ token: b.erc20Address, balance: b.balance })));

  console.log("[7] build UNSIGNED depositForOther calldata (returnTxData=true) for 0.001 USDT…");
  const amount = 1_000_000_000_000_000n; // 0.001 USDT (18 decimals)
  const tx = await hinkal.depositForOther(BNB_CHAIN_ID, [TOKENS.USDT], [amount], recipientInfo, false, true);
  const t = tx as ethers.TransactionRequest;
  line("to", t.to);
  line("data.length", t.data ? (t.data as string).length : 0);
  line("selector", t.data ? (t.data as string).slice(0, 10) : null);

  console.log("\nDONE - read-only POC passed, nothing was sent on-chain.");
  process.exit(0); // SDK keeps sockets/timers open
}

main().catch((e) => {
  console.error("POC FAILED:", e);
  process.exit(1);
});
