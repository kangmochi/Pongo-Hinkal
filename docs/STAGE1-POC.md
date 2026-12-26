# Tahap 1 — POC Integrasi Hinkal (hasil & bukti)

Status: **POC read-only + dry-run LULUS di BNB mainnet**. Live tx: siap, menunggu key & dana.

## Cara jalan

```bash
cd poc
npm install
npm run poc:readonly   # tanpa dana, wallet random, read-only
npm run poc:dryrun     # tanpa dana, membangun calldata unsigned + fee quote
# LIVE (uang nyata, default 2.5 USDT + gas):
cp .env.example .env   # isi POC_PRIVATE_KEY, POC_SECOND_ADDRESS
CONFIRM_LIVE=pongo npm run poc:live
```

## Hasil `poc:readonly` (log: `evidence/poc-readonly.log`)

- `chainId=56`, RPC BSC mainnet OK.
- 6 kontrak Hinkal di BSC ada bytecode (22454 / 14428 / 5611 / 2227 / 3589 / 708 bytes).
- `prepareEthersHinkal` init ± 3.3 detik, supported chains termasuk **56**.
- `getRecipientInfo()` → string 6 komponen (raw, disimpan apa adanya).
- `getNullifyingKey()` → viewing key read-only; sesi read-only bisa `getTotalBalances()`, **tapi `transfer()` & `getRecipientInfo()` ditolak** ("No signature provided").
- `getTotalBalances([56])` → 51 token terdaftar, saldo nol (wallet baru).
- `depositForOther(... returnTxData=true)` → tx unsigned ke kontrak Hinkal `0x7cb6…1Cfa4`, data 8074 hex, selector `0x50fe69df`.

## Hasil `poc:dryrun` (log: `evidence/poc-dryrun.log`)

- `deposit` native BNB 0.001: unsigned tx → `to` Hinkal, `value=1000000000000000`.
- `deposit` USDT: unsigned tx ke kontrak Hinkal (selector `0x50fe69df`).
- Fee quote `getFeeStructure(56, native, [USDT], Transact)`: `flatFee=41800000000000 wei` (~0.0000418 BNB) + `variableRate=25` (0.25%).
- `depositForOther` USDT 0.5: unsigned tx valid, recipientInfo 6 komponen.
- `checkSendTransactionStatus("pongo-poc-probe")` → HTTP 500 (poller harus retry).

## Yang diuji live nanti (`poc:live.ts`)

1. Shield 1 USDT → cek private balance muncul.
2. Mode A `depositAndWithdraw` 0.5 + 0.5 USDT ke 2 alamat → simpan `depositTxHash` + `scheduleId` → poll `checkSendTransactionStatus` sampai `completed`.
3. Mode B2 `depositForOther` 0.5 USDT ke `recipientInfo` peneliti.
4. Mode B1 `transfer` 0.5 USDT private → private peneliti.
5. Viewing key: nullifying key peneliti + sesi read-only membaca saldo privat.

Output ditulis ke `poc/poc-live-result-<ts>.json` (berisi viewing key — jangan commit file hasil; sudah di-gitignore).
