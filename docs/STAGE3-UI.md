# Tahap 3 — Integrasi Logic ke UI/UX (hasil)

Status: **selesai** — 4 halaman blueprint jalan di atas API Tahap 2, gaya *Retro Hacker Zine × Hand-Drawn Ink* dengan logo gorilla Pongo. Verifikasi: `next build` sukses, 15 unit test, 30 assertion E2E API, **11/11 UI smoke** via Chrome CDP (klik nyata di browser), screenshot desktop 1440px + mobile 390px ada di `docs/shots/`.

## Halaman (sesuai blueprint §6)

| Route | Isi |
| --- | --- |
| `/` | Landing + Explore: hero "Break Things. Get Paid. Leak Nothing." + ilustrasi CRT/bug, marquee (klaim jujur, bukan angka fiktif), How It Works 4 langkah, grid **Featured bounty programs** dari DB (filter/isi real), panel **Privacy Model & Limits**, tombol **+ Create Program** (modal → `POST /api/programs`). |
| `/programs/[id]` | Detail program: budget pool (allocated/committed/remaining + progress bar), Scope, tabel Reward Tiers 4 severity, form **Submit Report** (severity, PoC, pilih payout Mode A fresh public address / Mode B Hinkal shielded + `recipientInfoRaw` raw), tabel report publik (tanpa `recipientInfoRaw`). |
| `/dashboard` | Protocol Console: KPI (Private Balance redaction+reveal, Bounty Pool, Queue, kartu komik BUG FOUND), **Triage & Embargo Queue** (search + filter severity, pill status + countdown embargo, checkbox untuk report READY), **drawer detail** (PoC, recipient, approval_logs, tombol aksi role: Start Triage / Embarque + releaseAt / Release / Early Release + alasan / Reject), sidebar **Leaderboard (dummy sementara)**, **Payout Executor** (mode A/B, `txCompletionTime`, execute → `scheduleId` + **Poll Status** live tracker), Recent Payouts, Programs Status. Role switch demo (`SECURITY_LEAD` / `FINANCE`) dikirim via header `x-actor-role`. |
| `/audit` | Viewing key verifier: validasi 0x+64 hex → `GET /api/audit`, badge `READ-ONLY · CANNOT SPEND`, tabel private balances + public payout ledger. |

Global: sticky nav dalam frame zine (Home, Programs, Dashboard, Audit, Privacy Model + Connect Wallet + Create Program + hamburger mobile), footer 4 kolom (brand + stamp, Platform, Resources, **Network status** dari `/api/health`), toasts zine, modal create program.

## Sistem visual (dari mockup HUNTBOOK + prompt, disesuaikan)

- Kertas krem `#F6F2E9` + grid 24px, border tinta `2.5px`, hard shadow `4px 4px 0 #111`, press-down button, radius 8–12px. Light mode saja.
- Palet: lime `#B8FF57` (CTA, READY/PAID), butter `#FFD93D` (highlight uang, TRIAGING/EMBARGOED), coral `#FF5E5B` (CRITICAL, error), sky `#5CA4FF` (MEDIUM), ink `#111`.
- Font via `next/font/google` (di-host lokal saat build): **Archivo Black** display, **Space Grotesk** body, **JetBrains Mono** data/ID/alamat/hash.
- Aset logo: `web/public/pongo-logo.png` (gorilla bertopi, dari Nes) + favicon `web/src/app/icon.png`. Doodle SVG inline (CRT+bug+magnifier+starburst, bug, shield, koin, trophy, crown, panah melengkung, bintang) di `src/components/Doodles.tsx`.
- Nominal privat ditampilkan sebagai redaction bar (bisa Reveal) — bukan angka karangan; label `MOCK ADAPTER` jujur saat adapter mock.

## Penyesuaian dari prompt default HUNTBOOK

| Prompt default | Jadi di Pongo |
| --- | --- |
| Merek HUNTBOOK | PONGO + logo gorilla |
| Nav Home/Dashboard/Targets/Reports/Leaderboard | Home, Programs, Dashboard, Audit, Privacy Model |
| Metrik $18,900 / 94% success rate | Data nyata dari API; tidak ada metrik fiktif |
| Leaderboard | **Dummy sesuai instruksi Nes** (label "dummy data"), diganti saat indexer tersedia |
| + NEW REPORT modal | Submit report di `/programs/[id]` (sesuai blueprint); modal dipakai untuk **+ Create Program** |
| Newsletter footer | Kotak **Network status** (adapter mock/sdk + chain 56 dari `/api/health`) |
| Halaman Targets/Reports/Leaderboard terpisah | Tidak dibuat — blueprint hanya 4 route |

## Bukti verifikasi

- `npx next build` → 4 halaman + 12 API route, sukses tanpa error TS.
- `npx vitest run` → 15/15 lulus.
- E2E API (`scripts/e2e-api.ts`) → 30/30 assertion lulus (log `docs/evidence/stage2-api-e2e.log`).
- **UI smoke** (`scripts/ui-smoke.mjs`, Chrome CDP, klik & isi form sungguhan):
  1. dashboard load, checkbox READY muncul, pilih report, klik EXECUTE PAYOUT → Mode A `PENDING` + `scheduleId`, POLL STATUS → `COMPLETED`;
  2. klik baris → drawer detail, FINANCE ditolak saat START_TRIAGE (toast error), ganti role SECURITY_LEAD → START_TRIAGE sukses;
  3. landing → klik kartu program → isi form → SUBMIT REPORT → "Report tersimpan";
  4. `/audit` isi viewing key → `KEY ACCEPTED` + ledger.
  Log: `docs/evidence/stage3-ui-smoke.log` (11/11 PASS).
- Screenshot: `docs/shots/{home,dashboard,program,audit}-desktop.png` & `{home,dashboard,program}-mobile.png` (diperiksa manual via vision: tidak ada clipping/overlap; tabel scroll horizontal di 390px).

## Cara jalan

```bash
cd web && npm install
cp .env.example .env && npx prisma db push
npx tsx prisma/seed.ts        # 2 showcase program
npx tsx prisma/demo-data.ts   # 8 report demo + 1 payout completed (opsional)
npm run build && npm start -- -p 3100
# UI smoke (butuh DB demo fresh + Chrome CDP di :9223):
node scripts/ui-smoke.mjs
```

## Batasan jujur

1. Connect Wallet pakai `window.ethereum` (EIP-1193) bila ada; tanpa wallet → alamat demo (`…DEMO`) supaya console tetap bisa dicoba. Belum ada wallet-signed session/verifikasi tanda tangan, dan role console masih switch demo (masuk Tahap 4 audit).
2. Private Balance card di mode mock menampilkan `0.00 USDT` + stamp MOCK; angka nyata baru muncul saat `HINKAL_ADAPTER=sdk`.
3. Leaderboard dummy; Recent Payouts pakai data nyata.
4. Link `GitHub Repo` di footer masih `https://github.com` (ganti saat repo publik dibuat).
5. Tabel queue & ledger scroll horizontal di mobile (by design).
