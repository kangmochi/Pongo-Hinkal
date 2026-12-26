# Pongo — Confidential Web3 Bug Bounty & Security Payout (BNB Chain × Hinkal)

Repo ini adalah working repo Pongo untuk **BNB Privacy Hackathon — Track Hinkal**.
Tahap sekarang: **Tahap 1 — Riset & POC Integrasi Hinkal**.

## Isi repo

| Path | Isi |
| --- | --- |
| `docs/pongo_blueprint.md` | Blueprint & goals dari Nes |
| `docs/RESEARCH-HINKAL.md` | Riset integrasi Hinkal (SDK 0.4.2, alamat BSC, pemetaan fitur→method, risiko) |
| `docs/STAGE1-POC.md` | Hasil & bukti POC |
| `docs/evidence/` | Log nyata `poc:readonly` dan `poc:dryrun` |
| `poc/` | Kode POC (TypeScript): `poc-readonly.ts`, `poc-dryrun.ts`, `poc-live.ts` |
| `docs/hinkal-sdk-docs.md` | Salinan docs SDK Hinkal untuk referensi offline |

## Status Tahap 1

- [x] SDK `@hinkal/common@0.4.2` jalan di Node 22 + ethers 6 terhadap BNB mainnet (chainId 56).
- [x] Kontrak Hinkal BSC diverifikasi ada on-chain.
- [x] `recipientInfo`, viewing key (nullifying key) read-only, private balance read.
- [x] Calldata unsigned: `deposit`, `depositForOther`; fee quote via `getFeeStructure`.
- [x] Pemetaan fitur: `private_send` → `depositAndWithdraw` + `checkSendTransactionStatus`; `private_transfer` → `transfer`.
- [ ] Transaksi live BNB mainnet (butuh wallet treasury berisi dana + approval Nes).

## Cara jalan cepat

```bash
cd poc && npm install
npm run poc:readonly   # aman, tanpa dana
npm run poc:dryrun     # aman, tanpa dana
```

Live test: lihat `docs/STAGE1-POC.md` (3 guard: `CONFIRM_LIVE=pongo`, `POC_MAX_USD=5`, cek gas).

## Catatan privasi

`.env`, cache SDK, dan hasil live test (berisi viewing key) tidak pernah di-commit.
