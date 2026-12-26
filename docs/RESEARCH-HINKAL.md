# Pongo — Hinkal Research & POC (Stage 1)

Status: **dry-run verified on BNB Smart Chain mainnet (chainId 56)**. Live transactions (real money) not executed yet — waiting for a funded treasury wallet + approval.
Research date: 26 Dec 2026. Sources: Hinkal docs (`docs.hinkal.io`, gitbook `.md`) and the **type definitions + actual code of `@hinkal/common@0.4.2`** (npm publish 17 Dec 2026).

## 1. Summary

- Official Hinkal SDK: **`@hinkal/common` version `0.4.2`** (clean install, Node 22, ethers 6).
- **BNB Chain mainnet (`chainId 56`) is fully supported** — runtime `hinkal.getSupportedChains()` = `[1, 8453, 137, 42161, 56, 5042, 5042002, 4217, 4663]`.
- Hinkal contract addresses on BSC (from the SDK's `deploy-data-bnbMainnet`), all with bytecode on-chain (checked at block 141,609,035):

| Role | Address |
| --- | --- |
| Hinkal (core) | `0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4` |
| HinkalHelper | `0x22EC8949E47795E01A8e42D60f7681075071fD95` |
| HinkalWrapper | `0x0fAb8C78cC588D2dc2B96971685747FC980c08fb` |
| Emporium | `0x0AEcD18E04FB5263155476059fDcAA41a8efF0F9` |
| HinkalWallet | `0xb34e79F356aBd059DF1B1ef0A136Db65f6659e49` |
| ReceiveVaultFactory | `0xB2445b1f2fB462F4cF4EAdb90584ce19DBB0acfd` |

- Backend API (enclave/relayer): `https://api.hinkal.io` — relayer routes: `/general-transact`, `/schedule-transactions`, `/scheduled-transactions/{scheduleId}`, `/scheduled-transactions/nullifier-indexes`.

## 2. Blueprint feature -> SDK 0.4.2 method (verified from `.d.ts` + runtime)

| Blueprint feature | Actual SDK method | Evidence / notes |
| --- | --- | --- |
| Private Balance + shield/top-up | `deposit(chainId, erc20Addresses[], amountChanges[], preEstimateGas?, returnTxData?)` | unsigned tx -> `to` = Hinkal contract, selector `0x50fe69df`; native BNB via `value` |
| Private Send Batch (`private_send`) — **Mode A** | **`depositAndWithdraw(chainId, erc20Address, recipientAmounts[], recipientAddresses[], txCompletionTime?, feeStructureOverride?, preEstimateGas?)`** -> `{ depositTxHash, scheduleId }` | There is no method named `privateSend` in the SDK. `txCompletionTime` = **Unix timestamp in seconds** (relayer deadline, not embargo). EVM batch is not limited to 4 recipients (limit 4 is TRON only). |
| Polling `scheduleId` (`getSendStatus`) | **`checkSendTransactionStatus(scheduleId)`** -> `{ scheduleId, chainId, transactions:[{status, scheduledTime, txHash}] }` | Statuses: `pending -> processing -> waiting_for_relayer -> sent_on_chain -> completed` (failures: `failed`, `deposit_failed`). Route: `GET https://api.hinkal.io/scheduled-transactions/{id}` |
| Private Transfer — **Mode B1** | `transfer(chainId, erc20Addresses[], amountChanges[], recipientAddress, feeToken?, feeStructureOverride?)` -> tx hash | `recipientAddress` = raw `recipientInfo` string. Needs a private balance first. |
| `depositForOther` — **Mode B2** | `depositForOther(chainId, erc20Addresses[], amountChanges[], recipientInfo, preEstimateGas?, returnTxData?)` | Unsigned tx builds (same selector, `to` = Hinkal contract). |
| Withdraw (private -> public, single) | `withdraw(chainId, erc20Addresses[], deltaAmounts[], recipientAddress, isRelayerOff, ...)` | Possible fallback for single-recipient Mode A. |
| Viewing Key | `getNullifyingKey()` -> string; read-only session: `prepareEthersHinkalFromNullifyingKey(signer, key, cfg)` | Read-only session: `getTotalBalances()` works, `transfer()` and `getRecipientInfo()` **throw "No signature provided"** — truly cannot spend. |
| `recipientInfo` | `getRecipientInfo()` | Runtime returns **6 components** comma-separated (stealth address 0x... + 4 numeric coordinates + encryption key 0x...), while the docs list 5. **Never parse/validate the format yourself — store it raw** (as the blueprint says). |
| Fee | `getFeeStructure(chainId, feeToken, erc20Addresses[], externalActionId, calls?, variableRate?)` | Current BNB mainnet quote: `flatFee = 41_800_000_000_000 wei` (~0.0000418 BNB), `variableRate = 25` (0.25%), `feeToken = native BNB`. |
| WaaS / Enclave (`X-Stamp`) | `prepare*HinkalWithEnclaveSignIn`, `storeAndGetInitialSignature`, `initUserKeysWithEnclaveSignature` | Optional; deterministic SDK (`prepareEthersHinkal`) is enough for the MVP. |

## 3. Key findings & risks (remember for Stages 2–3)

1. **No `privateSend` in the SDK** — the method is `depositAndWithdraw`. The REST API docs mention a `/private-send` endpoint, but SDK 0.4.2 uses `depositAndWithdraw` + `checkSendTransactionStatus`. The Pongo adapter must use the SDK names, not the blueprint names.
2. **`recipientInfo` has 6 components at runtime vs 5 in the docs.** Treat it as an opaque string. REST `/deposit-for-other` also accepts a plain EVM address; SDK `depositForOther` needs `recipientInfo`.
3. **Hinkal identity = login signature** (deterministic). For the backend/treasury: use a dedicated wallet (env `POC_PRIVATE_KEY` during POC) or `prepare*HinkalWithEnclaveSignIn` for non-deterministic wallets (smart wallet/hardware). Consequence: the private balance is bound to the same wallet signature — rotating keys loses access to old balances.
4. **`getRecipientInfo()` needs the signing key**, so a viewing key cannot produce it. In Pongo's DB, `recipientInfoRaw` must be stored at submit time.
5. **Node ESM quirk:** the ESM build of `@hinkal/common` imports `@coral-xyz/anchor` (CJS) as a named import -> crashes in plain Node. Workaround in `poc/src/sdk.ts` and `web/src/lib/hinkal/sdk.ts`: load the CJS build. Bundlers (Next.js) can use the ESM path.
6. **The package's `exports` map only opens `./providers/prepareEthersHinkal`**; the other helpers (`FromNullifyingKey`, `FromSignature`, `WithEnclaveSignIn`) live in the same file but must be required by path (wrapped in `sdk.ts`).
7. **Internal rate limit**: `depositForOther` is wrapped in `enforceRateLimit` in the SDK -> the adapter needs retry/backoff.
8. **Fee token must be native BNB** (paid from the private balance) or a supported token; check `getFeeStructure` before every payout.
9. **Mode A batch** pays public addresses; per blueprint the UI must warn researchers to use a fresh address.
10. `checkSendTransactionStatus("bogus")` -> HTTP 500 from the API. The poller must handle non-200 errors and retry rather than crash.

## 4. Implication for the Hinkal Adapter (Stage 2)

The adapter interface used by Pongo (`web/src/lib/hinkal/types.ts`): `quote`, `shieldPrivate`, `privateSendBatch` (Mode A), `getSendStatus`, `privateTransfer` (B1), `depositForOther` (B2), `readOnlyBalances` (viewing key). `MockHinkalAdapter` is the default; `SdkHinkalAdapter` wraps the SDK (server signer from `TREASURY_PRIVATE_KEY`, per-identity SDK cache file, `txCompletionTime` in Unix seconds).

## 5. Not done yet / needs Nes' decision

1. **Live BNB mainnet transactions** (shield -> Mode A -> poll `scheduleId` -> Mode B -> viewing key) are written in `poc/src/poc-live.ts` but not run because they need:
   - `POC_PRIVATE_KEY` — funded treasury wallet (~2.5–3 USDT + ~0.01 BNB for gas/fees),
   - `POC_SECOND_ADDRESS` — second recipient address (can be Nes' own address).
   All moving steps are locked by 3 guards: `CONFIRM_LIVE=pongo`, `POC_MAX_USD=5`, BNB balance >= 0.01.
2. BNB testnet (chain 97) is not in the SDK's chain list -> the POC targets mainnet directly with small amounts (USDT on BSC has 18 decimals).
3. Verification of REST `/recipient-info` and WaaS `X-Stamp` style follows when/if WaaS onboarding happens (optional).
