# Pongo — Confidential Web3 Bug Bounty & Security Payout (BNB Chain × Hinkal)

Repo ini adalah working repo Pongo untuk **BNB Privacy Hackathon — Track Hinkal**.
Tahap sekarang: **Tahap 2 — Backend & Logic Web** selesai (Tahap 1 riset & POC juga selesai; live tx ditunda ke Tahap 5).

## Isi repo

| Path | Isi |
| --- | --- |
| `docs/pongo_blueprint.md` | Blueprint & goals dari Nes |
| `docs/RESEARCH-HINKAL.md` | Riset integrasi Hinkal (SDK 0.4.2, alamat BSC, pemetaan fitur→method, risiko) |
| `docs/STAGE1-POC.md` | Hasil & bukti POC Hinkal |
| `docs/STAGE2-BACKEND.md` | Skema DB, aturan triage/embargo/payout, referensi API, bukti verifikasi |
| `docs/evidence/` | Log nyata: `poc-readonly.log`, `poc-dryrun.log`, `stage2-api-e2e.log` |
| `docs/hinkal-sdk-docs.md` | Salinan docs SDK Hinkal untuk referensi offline |
| `poc/` | Kode POC Hinkal (TypeScript): `poc-readonly.ts`, `poc-dryrun.ts`, `poc-live.ts` |
| `web/` | Aplikasi Next.js 16 + Prisma (SQLite): domain logic, API, Hinkal adapter, seed, test, e2e |

## Status per tahap

### Tahap 1 — Riset & POC Hinkal (selesai, live ditunda)
- [x] SDK `@hinkal/common@0.4.2` jalan di Node 22 + ethers 6 terhadap BNB mainnet (chainId 56).
- [x] Kontrak Hinkal BSC diverifikasi ada on-chain; `recipientInfo`, viewing key read-only, private balance read.
- [x] Calldata unsigned: `deposit`, `depositForOther`; fee quote via `getFeeStructure`.
- [x] Pemetaan: `private_send` → `depositAndWithdraw` + `checkSendTransactionStatus`; `private_transfer` → `transfer`.
- [ ] Transaksi live BNB mainnet (ditunda ke Tahap 5, butuh wallet treasury berisi dana).

### Tahap 2 — Backend & Logic Web (selesai)
- [x] Prisma schema: `Program`, `Report`, `Payout`, `ApprovalLog` (angka = string wei).
- [x] Domain: triage state machine + role gate (SECURITY_LEAD / FINANCE), embargo app-layer (`releaseAt`), payout planner (Mode A batch, Mode B1/B2, budget guard).
- [x] Hinkal adapter: `mock` (dev/test) + `sdk` (bungkus `@hinkal/common`, aktif via `HINKAL_ADAPTER=sdk`).
- [x] 12 route API (`/api/programs`, `/api/reports`, `/api/payouts`, `/api/audit`, `/api/health`).
- [x] Verifikasi: 15 unit test + 30 assertion E2E, `next build` sukses.

## Cara jalan cepat

```bash
# Tahap 1 — POC Hinkal (aman, tanpa dana)
cd poc && npm install
npm run poc:readonly
npm run poc:dryrun

# Tahap 2 — Web backend
cd web && npm install
cp .env.example .env && npx prisma db push && npx tsx prisma/seed.ts
npm test && npm run build
npm start                                  # http://127.0.0.1:3000
BASE_URL=http://127.0.0.1:3000 npm run e2e  # terminal lain
```

Live test Hinkal: lihat `docs/STAGE1-POC.md` (3 guard: `CONFIRM_LIVE=pongo`, `POC_MAX_USD=5`, cek gas).
Detail API & aturan bisnis: lihat `docs/STAGE2-BACKEND.md`.

## Catatan privasi

`.env`, cache SDK, database SQLite lokal, dan hasil live test (berisi viewing key) tidak pernah di-commit.
