# Stage 1 - Hinkal POC (results & evidence)

Status: **read-only POC + dry-run PASSED on BNB mainnet**. Live tx: ready, waiting for a funded key.

## How to run

```bash
cd poc
npm install
npm run poc:readonly   # no funds, random wallet, read-only
npm run poc:dryrun     # no funds, builds unsigned calldata + fee quotes
# LIVE (real funds, default 2.5 USDT + gas):
cp .env.example .env   # fill POC_PRIVATE_KEY, POC_SECOND_ADDRESS
CONFIRM_LIVE=pongo npm run poc:live
```

## `poc:readonly` results (log: `evidence/poc-readonly.log`)

- `chainId=56`, BSC mainnet RPC OK.
- All 6 Hinkal contracts on BSC have bytecode (22454 / 14428 / 5611 / 2227 / 3589 / 708 bytes).
- `prepareEthersHinkal` init ~3.3 s, supported chains include **56**.
- `getRecipientInfo()` -> 6-component string (stored raw, never reformatted).
- `getNullifyingKey()` -> read-only viewing key; the read-only session can call `getTotalBalances()` but **`transfer()` and `getRecipientInfo()` are rejected** ("No signature provided").
- `getTotalBalances([56])` -> 51 listed tokens, zero balances (fresh wallet).
- `depositForOther(... returnTxData=true)` -> unsigned tx to Hinkal contract `0x7cb6...1Cfa4`, 8074 hex chars of data, selector `0x50fe69df`.

## `poc:dryrun` results (log: `evidence/poc-dryrun.log`)

- `deposit` native BNB 0.001: unsigned tx -> `to` Hinkal, `value=1000000000000000`.
- `deposit` USDT: unsigned tx to the Hinkal contract (selector `0x50fe69df`).
- Fee quote `getFeeStructure(56, native, [USDT], Transact)`: `flatFee=41800000000000 wei` (~0.0000418 BNB) + `variableRate=25` (0.25%).
- `depositForOther` USDT 0.5: valid unsigned tx, recipientInfo with 6 components.
- `checkSendTransactionStatus("pongo-poc-probe")` -> HTTP 500 (the poller must retry).

## What `poc:live.ts` will exercise

1. Shield 1 USDT -> confirm the private balance appears.
2. Mode A `depositAndWithdraw` 0.5 + 0.5 USDT to 2 addresses -> store `depositTxHash` + `scheduleId` -> poll `checkSendTransactionStatus` until `completed`.
3. Mode B2 `depositForOther` 0.5 USDT to the researcher's `recipientInfo`.
4. Mode B1 `transfer` 0.5 USDT private -> private to the researcher.
5. Viewing key: researcher's nullifying key + read-only session reads the private balance.

Output is written to `poc/poc-live-result-<ts>.json` (contains a viewing key - never commit results; gitignored).
