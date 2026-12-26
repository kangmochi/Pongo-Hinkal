# Tahap 2 — Backend & Logic Web (hasil)

Status: **selesai & terverifikasi** — 15 unit test + 30 assertion E2E API lulus terhadap `next build && next start` (adapter Hinkal mode `mock`).

## Stack

- Next.js 16.5.3 (App Router, route handlers di `src/app/api/**`), TypeScript strict, Zod 4 (validasi), Prisma 6.19.3 + SQLite (ganti `provider` ke `postgresql` untuk deploy).
- Domain logic murni di `src/lib/**` (tanpa Next/DB, gampang dites), route handler tipis di atas service (`src/lib/services.ts`).

## Skema database (`web/prisma/schema.prisma`)

| Tabel | Kolom kunci |
| --- | --- |
| `Program` | `id, name, slug(unique), ownerWallet, scopeJson, rewardTiersJson, allocatedBudget, tokenAddress, chainId=56, status` |
| `Report` | `id, programId, title, severity, pocSummary, payoutMode(PUBLIC_ROUTING\|SHIELDED_BALANCE), recipientAddress, recipientInfoRaw, status, releaseAt, payoutId` |
| `Payout` | `id, programId, reportIdsJson, recipientsJson, totalAmount, tokenAddress, chainId, mode(PRIVATE_SEND_BATCH\|PRIVATE_TRANSFER\|DEPOSIT_FOR_OTHER), txCompletionTime, depositTxHash, scheduleId, txHash, status` |
| `ApprovalLog` | `id, entityId, actorRole, actorAddress, action, timestamp` |

Semua nominal token disimpan sebagai **string desimal (wei)** — tidak pernah float.

## Aturan bisnis

### Triage & peran (`src/lib/triage.ts`)

| Action | Dari | Ke | Role | Syarat |
| --- | --- | --- | --- | --- |
| `START_TRIAGE` | SUBMITTED | TRIAGING | SECURITY_LEAD | — |
| `EMBARGO` | TRIAGING | EMBARGOED | SECURITY_LEAD | `releaseAt` wajib, di masa depan |
| `RELEASE` | EMBARGOED | READY | SECURITY_LEAD \| FINANCE | hanya boleh kalau `now >= releaseAt` |
| `EARLY_RELEASE` | EMBARGOED | READY | FINANCE | wajib `reason` ≥ 5 char; `releaseAt` di-set ke `now` |
| `REJECT` | SUBMITTED..READY | REJECTED | SECURITY_LEAD | ditolak (409 `REPORT_IN_PAYOUT`) kalau report sudah masuk payout |

- Setiap transisi sukses dicatat ke `approval_logs` (role + address).
- Role header: `x-actor-role: SECURITY_LEAD|FINANCE` (+ opsional `x-actor-address`). Tanpa header → 403.
- `shortcut: belum ada verifikasi tanda tangan wallet (wallet-signed session) — dikerjakan Tahap 3/4`.

### Embargo (`src/lib/embargo.ts`)

- Gate embargo ditegakkan di **transisi** (RELEASE/EARLY_RELEASE), jadi `READY` = sudah dirilis = payable; `EMBARGOED` tidak pernah payable.
- `embargoState()` mengembalikan `{status, releaseAt, payable, msRemaining}` untuk countdown UI.
- `txCompletionTime` (opsional saat payout) = Unix detik untuk relayer Hinkal — **bukan embargo**.

### Payout planner (`src/lib/payout.ts`)

- Semua report harus `READY`, belum punya `payoutId`, milik program yang sama, dan tidak duplikat.
- Nominal per report = `rewardTiers[severity]` (bigint).
- `PRIVATE_SEND_BATCH` (Mode A): 1..n penerima alamat publik.
- `PRIVATE_TRANSFER` (Mode B1) / `DEPOSIT_FOR_OTHER` (Mode B2): **tepat 1 report**, report harus `SHIELDED_BALANCE` + `recipientInfoRaw` (diteruskan mentah).
- Total payout + `committed` sebelumnya ≤ `allocatedBudget` (kalau lewat → 409 `BUDGET_EXCEEDED`).

### Hinkal Adapter (`src/lib/hinkal/`)

- Interface: `quote, shieldPrivate, privateSendBatch, getSendStatus, privateTransfer, depositForOther, readOnlyBalances`.
- `HINKAL_ADAPTER=mock` (default): tiruan deterministik, status schedule `pending → processing → sent_on_chain → completed`.
- `HINKAL_ADAPTER=sdk`: `SdkHinkalAdapter` membungkus `@hinkal/common@0.4.2` (BNB mainnet 56) — mapping sudah sesuai riset Tahap 1 (`depositAndWithdraw` + `checkSendTransactionStatus` untuk Mode A). Belum diuji live karena butuh `TREASURY_PRIVATE_KEY` berisi dana.
- Mode A: payout `PENDING` + `scheduleId` → `POST /api/payouts/:id/poll` → `COMPLETED` + `txHash`, report jadi `PAID`.
- Mode B: dianggap `COMPLETED` begitu tx hash didapat (SDK belum memberi tracker async untuk transfer/depositForOther).

## API (`web/src/app/api/**`)

| Method & Path | Role | Fungsi |
| --- | --- | --- |
| `GET /api/health` | — | status service + adapter aktif |
| `GET /api/programs?status=` | — | list program (+ `reportCount`) |
| `POST /api/programs` | — | buat program (slug unik → 409 `SLUG_TAKEN`) |
| `GET /api/programs/:id` | — | detail + reports (+embargo) + payouts + `budget{allocated,committed,remaining}` |
| `GET /api/programs/:id/reports` | — | list report program |
| `POST /api/programs/:id/reports` | — | submit report (validasi `recipientInfoRaw` raw untuk `SHIELDED_BALANCE`) |
| `GET /api/reports?programId=&status=` | — | list report |
| `GET /api/reports/:id` | — | detail + embargo + `approvalLogs` |
| `PATCH /api/reports/:id/triage` | SECURITY_LEAD / FINANCE | aksi triage/embargo/release/reject |
| `GET /api/payouts?programId=` | — | list payout |
| `POST /api/payouts` | FINANCE | eksekusi payout (Mode A/B) |
| `GET /api/payouts/:id` | — | detail payout |
| `POST /api/payouts/:id/poll` | — | poll `getSendStatus(scheduleId)` → update status + PAID |
| `GET /api/audit?viewingKey=0x…` | — | selective disclosure read-only (validasi format key, saldo privat via adapter, ledger payout publik) |

Error format seragam: `{ "error": "...", "code": "..." }` + HTTP status (`400 VALIDATION_ERROR`, `403 ROLE_NOT_ALLOWED`, `404 ...`, `409 ...`, `502 ADAPTER_ERROR/STATUS_UNAVAILABLE`).

## Cara jalan

```bash
cd web
npm install
cp .env.example .env        # default: SQLite + HINKAL_ADAPTER=mock
npx prisma db push          # bikin prisma/dev.db
npx tsx prisma/seed.ts      # 2 showcase program (KopiSwap DEX, Aurora Lending)
npm test                    # 15 unit test domain
npx next build && npx next start -p 3100
# terminal lain:
BASE_URL=http://127.0.0.1:3100 npx tsx scripts/e2e-api.ts
```

## Bukti verifikasi

- Unit test: `test/domain.test.ts` — 15/15 lulus (embargo, state machine + role gate, payout planner + budget, validasi zod, mock adapter).
- E2E API: `scripts/e2e-api.ts` — 30 assertion lulus (log: `docs/evidence/stage2-api-e2e.log`): create/dup program, validasi report, seluruh transisi triage + penolakan role/embargo, Mode A → PENDING + poll 4x → COMPLETED + report PAID, Mode B1 & B2, double payout 409, budget accounting (committed 270, remaining 130 dari 400), approval_logs, reject report in-payout 409.
- `npx next build` sukses (12 route API + 1 halaman placeholder).

## Batasan jujur (belum dikerjakan, sengaja ditunda)

1. Auth masih header role (belum wallet-signed) → Tahap 3 (wallet connect) + Tahap 4 (audit).
2. Adapter `sdk` belum pernah dijalankan dengan dana nyata → Tahap 5 (live test).
3. Belum ada pagination/rate-limit; SQLite single-file (cukup untuk demo hackathon).
4. `GET /api/audit` pada mode mock tidak menampilkan saldo privat (adapter mock tidak memegang saldo); `viewingKey` hanya divalidasi format.
5. UI belum ada — halaman `/` masih placeholder daftar endpoint (Tahap 3).
