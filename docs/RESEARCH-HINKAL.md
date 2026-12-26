# Pongo — Riset & POC Integrasi Hinkal (Tahap 1)

Status: **dry-run terverifikasi di BNB Smart Chain mainnet (chainId 56)**. Transaksi live (uang sungguhan) belum dijalankan — menunggu wallet treasury yang berisi dana + approval.
Tanggal riset: 26 Des 2026. Sumber utama: docs Hinkal (`docs.hinkal.io`, gitbook `.md`), dan **type definition + kode aktual `@hinkal/common@0.4.2`** (npm publish 17 Des 2026).

## 1. Ringkasan

- SDK Hinkal resmi: **`@hinkal/common` versi `0.4.2`** (install bersih, Node 22, ethers 6).
- **BNB Chain mainnet (`chainId 56`) didukung penuh** — `hinkal.getSupportedChains()` di runtime = `[1, 8453, 137, 42161, 56, 5042, 5042002, 4217, 4663]`.
- Alamat kontrak Hinkal di BSC (dari `deploy-data-bnbMainnet` SDK), semua ada bytecode on-chain — dicek di blok 141,609,035:
  | Peran | Alamat |
  | --- | --- |
  | Hinkal (core) | `0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4` |
  | HinkalHelper | `0x22EC8949E47795E01A8e42D60f7681075071fD95` |
  | HinkalWrapper | `0x0fAb8C78cC588D2dc2B96971685747FC980c08fb` |
  | Emporium | `0x0AEcD18E04FB5263155476059fDcAA41a8efF0F9` |
  | HinkalWallet | `0xb34e79F356aBd059DF1B1ef0A136Db65f6659e49` |
  | ReceiveVaultFactory | `0xB2445b1f2fB462F4cF4EAdb90584ce19DBB0acfd` |
- API backend (enclave/relayer): `https://api.hinkal.io` — relayer route: `/general-transact`, `/schedule-transactions`, `/scheduled-transactions/{scheduleId}`, `/scheduled-transactions/nullifier-indexes`.

## 2. Pemetaan Fitur Blueprint → API SDK 0.4.2 (terverifikasi dari `.d.ts` & runtime)

| Fitur di blueprint | Method SDK aktual | Bukti / catatan |
| --- | --- | --- |
| Private Balance + shield/top-up | `deposit(chainId, erc20Addresses[], amountChanges[], preEstimateGas?, returnTxData?)` | unsigned tx → `to` = kontrak Hinkal, selector `0x50fe69df`; native BNB lewat `value` |
| Private Send Batch (`private_send`) — **Mode A** | **`depositAndWithdraw(chainId, erc20Address, recipientAmounts[], recipientAddresses[], txCompletionTime?, feeStructureOverride?, preEstimateGas?)`** → `{ depositTxHash, scheduleId }` | Tidak ada method bernama `privateSend` di SDK. `txCompletionTime` = **Unix timestamp detik** (batas waktu relayer, bukan embargo). Batch EVM tidak dibatasi 4 penerima (limit 4 hanya TRON). |
| Polling `scheduleId` (`getSendStatus`) | **`checkSendTransactionStatus(scheduleId)`** → `{ scheduleId, chainId, transactions:[{status, scheduledTime, txHash}] }` | Status: `pending → processing → waiting_for_relayer → sent_on_chain → completed` (gagal: `failed`, `deposit_failed`). Route: `GET https://api.hinkal.io/scheduled-transactions/{id}` |
| Private Transfer — **Mode B1** | `transfer(chainId, erc20Addresses[], amountChanges[], recipientAddress, feeToken?, feeStructureOverride?)` → tx hash | `recipientAddress` = string `recipientInfo` mentah. Harus dari private balance (butuh saldo privat dulu). |
| `depositForOther` — **Mode B2** | `depositForOther(chainId, erc20Addresses[], amountChanges[], recipientInfo, preEstimateGas?, returnTxData?)` | Unsigned tx terbentuk (selector sama, `to` = kontrak Hinkal). |
| Withdraw (private → public 1 penerima) | `withdraw(chainId, erc20Addresses[], deltaAmounts[], recipientAddress, isRelayerOff, ...)` | Bisa jadi fallback Mode A single. |
| Viewing Key | `getNullifyingKey()` → string; sesi read-only: `prepareEthersHinkalFromNullifyingKey(signer, key, cfg)` | Sesi read-only: `getTotalBalances()` jalan, `transfer()` dan `getRecipientInfo()` **melempar error "No signature provided"** — benar-benar tidak bisa spend. |
| `recipientInfo` | `getRecipientInfo()` | Runtime mengembalikan **6 komponen** dipisah koma (stealth address 0x… + 4 koordinat angka + encryption key 0x…), sedangkan docs menyebut 5 komponen. **Jangan parsing/validasi format sendiri — simpan raw** (sesuai blueprint). |
| Fee | `getFeeStructure(chainId, feeToken, erc20Addresses[], externalActionId, calls?, variableRate?)` | Quote BNB mainnet saat ini: `flatFee = 41_800_000_000_000 wei` (~0.0000418 BNB), `variableRate = 25` (0.25%), `feeToken = native BNB`. |
| WaaS / Enclave (`X-Stamp`) | `prepare*HinkalWithEnclaveSignIn`, `storeAndGetInitialSignature`, `initUserKeysWithEnclaveSignature` | Opsional; SDK deterministik (`prepareEthersHinkal`) cukup untuk MVP. |

## 3. Temuan penting & risiko (harus diingat di Tahap 2–3)

1. **Tidak ada `privateSend` di SDK** — nama method-nya `depositAndWithdraw`. Dokumentasi REST API (`hinkal.io/docs`) memang menyebut endpoint `/private-send`, tapi SDK 0.4.2 memakai `depositAndWithdraw` + `checkSendTransactionStatus`. Adapter Pongo harus pakai nama SDK, bukan nama di blueprint.
2. **`recipientInfo` 6 komponen di runtime vs 5 di docs.** Perlakukan sebagai opaque string. REST `/deposit-for-other` juga menerima alamat EVM biasa; SDK `depositForOther` butuh `recipientInfo`.
3. **Identity Hinkal = signature login** (deterministik). Untuk backend/treasury: pakai wallet dedicated (env `POC_PRIVATE_KEY` saat POC) atau `prepare*HinkalWithEnclaveSignIn` untuk wallet non-deterministik (smart wallet/hardware). Konsekuensi: private balance terikat ke signature wallet yang sama — ganti wallet/rotasi key = kehilangan akses ke saldo lama.
4. **`getRecipientInfo()` butuh signing key**, jadi tidak bisa dihasilkan dari viewing key. Di DB Pongo, `recipientInfoRaw` harus disimpan saat peneliti submit.
5. **Kendala teknis Node ESM:** build ESM `@hinkal/common` mengimpor `@coral-xyz/anchor` (CJS) secara named → crash di Node murni. Workaround ada di `poc/src/sdk.ts`: load build CJS (`prepareEthersHinkal.cjs`). Di Next.js/bundler pakai jalur ESM biasa.
6. **`exports` map package hanya membuka `./providers/prepareEthersHinkal`**, helper lain (`FromNullifyingKey`, `FromSignature`, `WithEnclaveSignIn`) ada di file yang sama tapi harus di-require by path (sudah dibungkus di `sdk.ts`).
7. **Rate limit internal**: `depositForOther` dibungkus `enforceRateLimit` di SDK → adapter perlu retry/backoff.
8. **Fee token harus native BNB** (dibayar dari private balance) atau token yang didukung; cek `getFeeStructure` sebelum setiap payout.
9. **Batch Mode A** mengirim ke alamat publik; sesuai blueprint UI harus mengingatkan peneliti pakai fresh address.
10. `checkSendTransactionStatus("bogus")` → HTTP 500 dari API. Poller harus handle error non-200 dan retry, bukan crash.

## 4. Implikasi desain Hinkal Adapter (Tahap 2)

```ts
// Bentuk yang disarankan (server-side, Next.js API)
interface HinkalAdapter {
  getPrivateBalances(chainId: number): Promise<TokenBalance[]>;
  quotePayout(chainId: number, token: string, amounts: bigint[]): Promise<FeeStructure>;
  shield(chainId: number, token: string, amount: bigint): Promise<{ txHash: string }>;
  // Mode A
  privateSendBatch(args: { chainId; token; recipients: string[]; amounts: bigint[]; completionUnixSec?: number }):
    Promise<{ depositTxHash: string; scheduleId: string }>;
  getSendStatus(scheduleId: string): Promise<ScheduledTransactionByIdResponse>;
  // Mode B
  privateTransfer(args: { chainId; token; amount: bigint; recipientInfoRaw: string }): Promise<{ txHash: string }>;
  depositForOther(args: { chainId; token; amount: bigint; recipientInfoRaw: string }): Promise<{ txHash: string }>;
  // Viewing key
  createReadOnly(viewingKey: string): HinkalReadOnly; // hanya getTotalBalances
}
```
Catatan implementasi:
- POC/backend signer: `Wallet` dari env (key tidak pernah masuk repo; `.env` di-gitignore).
- Production UI: `wagmi` + `prepareWagmiHinkal` (koneksi wallet user), atau backend dengan wallet treasury dedicated.
- Simpan `scheduleId` + `txCompletionTime` di tabel `payouts`, poller cron memanggil `getSendStatus` dan update `txHash`/`status`.
- `txCompletionTime` = detik Unix; embargo `releaseAt` tetap app-layer.
- Cache SDK (`useFileCache` + `cacheFilePath`) di server wajib per-identity (jangan satu file untuk banyak wallet).
- Sebelum payout: `getFeeStructure` → pastikan total + fee ≤ budget program.

## 5. Yang belum selesai / butuh keputusan Nes

1. **Transaksi live BNB mainnet** (shield → Mode A → polling `scheduleId` → Mode B → viewing key) sudah ditulis di `poc/src/poc-live.ts`, belum dijalankan karena butuh:
   - `POC_PRIVATE_KEY` wallet treasury yang ada saldo (≈ 2.5–3 USDT + ~0.01 BNB untuk gas/fee),
   - alamat penerima kedua (`POC_SECOND_ADDRESS`, bisa alamat Nes sendiri).
   Semua langkah movers dikunci 3 guard: `CONFIRM_LIVE=pongo`, `POC_MAX_USD=5`, cek saldo BNB ≥ 0.01.
2. Testnet BNB (chain 97) tidak ada di daftar chain SDK → POC langsung ke mainnet dengan nominal kecil (USDT di BSC 18 desimal).
3. Verifikasi endpoint REST `/recipient-info` & style WaaS `X-Stamp` menyusul saat onboarding WaaS (opsional).
