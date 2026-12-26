# Pongo — UI/UX Design Brief (adaptasi dari prompt HUNTBOOK)

Status: **sudah dibangun di Tahap 3** (lihat `docs/STAGE3-UI.md` untuk hasil & penyesuaian akhir: Leaderboard dummy, tanpa Researcher toggle, footer Network status). Basis: mockup HUNTBOOK dari Nes + prompt default, disesuaikan ke fitur Pongo (blueprint §6) dan API Tahap 2.

## 1. Identitas

- Nama: **PONGO** — *Confidential Bug Bounty & Security Payouts on BNB Chain, powered by Hinkal*.
- Gaya: **Retro Hacker Zine × Hand-Drawn Ink** (sama seperti mockup): kertas krem `#F6F2E9` + grid 24px, border tinta `2.5px #111`, hard shadow `4px 4px 0 #111`, radius 8–12px, press-down `translate(3px,3px)`.
- Light mode saja (paper). Tanpa gradient gelap, glassmorphism, atau blur.
- Palet:
  - Ink `#111111`, Paper `#F6F2E9`, Paper-2 `#EDE7DA` (footer/strip)
  - Acid Lime `#B8FF57` — CTA utama, status `READY`/`PAID`
  - Butter Yellow `#FFD93D` — highlight uang/private balance, status `TRIAGING`/`EMBARGOED` countdown
  - Coral Red `#FF5E5B` — `CRITICAL`, error, embargo aktif
  - Electric Blue `#5CA4FF` — `MEDIUM`, link
  - Oranye/amber outline untuk `HIGH`, outline tinta untuk `LOW` (samakan pola pill gambar)
- Tipografi (Google Fonts via `next/font`): display **Archivo Black** (headline, angka), body/data **Space Grotesk**, mono **JetBrains Mono** (ID report, alamat wallet, hash, nominal token, nav tag). Logo/heading boleh lettering SVG agar terasa marker seperti mockup.
- Ikon/doodle: SVG garis tinta buatan sendiri — bug, kaca pembesar, kunci/viewing key, shield, stempel "PAID PRIVATELY!", bintang & panah melengkung. Doodle hanya di header/kartu/empty state/badge; tabel data tetap bersih.
- Tanda khas privasi: nominal yang bersifat privat ditampilkan sebagai **redaction bar** hitam (bisa di-reveal toggle) — bukan angka karangan.

## 2. Navigasi (sticky, dalam frame browser zine)

- Logo PONGO + ikon bug tinta.
- Link: `Home`, `Programs` (explore), `Dashboard`, `Audit`, plus anchor `Privacy Model`.
- Kanan: **Connect Wallet** (lime, chunky) + sekunder `+ Create Program` (outline). Kalau wallet belum connect → tombol lime menampilkan modal connect sederhana (Tahap 3 masih placeholder, label alamat terhubung disimpan di state).
- Mobile: hamburger → drawer kertas krem dengan border tinta.

## 3. Halaman & pemetaan fitur (API Tahap 2)

### A. Landing `/`
1. Hero split: kiri headline besar **"Break Things. Get Paid. Leak Nothing."** + subcopy 1–2 baris (bug bounty dengan payout privat di BNB Chain lewat Hinkal) + CTA `EXPLORE PROGRAMS` (lime) & `OPEN CONSOLE` (outline). Kanan ilustrasi SVG: CRT monitor + kaca pembesar di atas bug + halftone + stiker `BUG FOUND!`; tempel stiker kecil `PRIVATE PAYOUT`.
2. Marquee strip (klaim jujur, bukan angka fiktif): `PRIVATE PAYOUTS VIA HINKAL • BNB SMART CHAIN (CHAIN 56) • MODE A PRIVATE SEND BATCH • MODE B SHIELDED BALANCE • VIEWING KEY AUDIT`.
3. How It Works 4 kartu (dulu 3): `01 Pick a Program` → `02 Submit PoC` (pilih mode payout) → `03 Triaged & Embargoed` (releaseAt app-layer) → `04 Paid Privately`.
4. Featured Programs — ambil 2 showcase dari `GET /api/programs` (KopiSwap DEX, Aurora Lending): nama, scope chips (`SMART CONTRACT`, `DEX`), max bounty dari `rewardTiers.CRITICAL` (mono), tombol buka detail.
5. Panel **Privacy Model & Limits** (sticky-note kuning): kolom "What's hidden" (tautan treasury↔researcher, saldo kas, split payout, saldo akhir Mode B) vs "Honest limits" (embargo app-layer bukan trustless timelock, `txCompletionTime` bukan kunci klaim, Mode A mendarat ke alamat publik → pakai fresh address, top-up awal tetap on-chain) — diambil dari `docs/pongo_blueprint.md` §5.

### B. Programs `/programs` dan `/programs/[id]`
- `/programs`: grid kartu program (status, max bounty, jumlah report), filter status.
- `/programs/[id]`: header program (nama, owner wallet mono, budget pool — angka pool bisa ditampilkan tapi dana privat tidak), kartu Scope, tabel Reward Tiers 4 severity dengan pill warna, dan form **Submit Report**: title, severity, PoC summary, pilih payout (`Fresh public BNB address` = PUBLIC_ROUTING / `Hinkal shielded balance` = SHIELDED_BALANCE), input recipient address atau recipientInfoRaw (raw, ada peringatan jangan di-trim), validasi inline, sukses → kartu "Report submitted" + ID mono.
- Halaman juga menampilkan daftar report publik yang sudah ada (tanpa recipientInfoRaw — data sensitif disembunyikan).

### C. Dashboard `/dashboard` — Protocol Console
1. KPI row 4 kartu: **Private Balance** (nominal di-redaction bar, ada ikon shield + tombol Reveal; sumber: `GET /api/audit` atau adapter private balance; di mode mock tampil `MOCK` stamp kecil), **Active Programs** (`GET /api/programs`), **Reports in Triage** (hitung dari `/api/reports`), **Embargo Active** (countdown `msRemaining`), plus kartu komik kecil "BUG FOUND!".
2. Layout 68/32:
   - Kiri: **Triage & Embargo Queue** — search + filter pill `ALL | CRITICAL | HIGH | MEDIUM | LOW`; kolom `ID / PROGRAM`, `VULNERABILITY`, `SEVERITY` pill, `STATUS` pill (`SUBMITTED`, `TRIAGING`, `EMBARGOED` + countdown, `READY`, `PAID`, `REJECTED`), `REWARD` mono, `AGE`; klik baris → drawer detail (PoC, recipient, approval_logs, tombol aksi role: `Start Triage`, `Embarque` + datetime `releaseAt`, `Release`, `Early Release` (Finance + alasan), `Reject`).
   - Kanan: **Payout Executor** — pilih report READY (checkbox), pilih mode (`PRIVATE_SEND_BATCH` / `PRIVATE_TRANSFER` / `DEPOSIT_FOR_OTHER`), opsional `txCompletionTime`, tombol lime `EXECUTE PAYOUT` → tampil kartu `scheduleId` + `depositTxHash` dengan tombol `POLL STATUS` (panggil `/api/payouts/[id]/poll`) dan badge `PAID PRIVATELY!` saat COMPLETED. Di bawahnya kartu **Recent Payouts** (pengganti Leaderboard).
3. Modal `+ Submit Report` (pengganti `+ NEW REPORT`): pilih program, title, severity, payout mode, recipient, submit → tabel refresh.
4. Role switch kecil di header console (SECURITY_LEAD / FINANCE) untuk demo role gate — dikirim sebagai header `x-actor-role`; label jelas "demo auth".

### D. Audit `/audit`
- Kartu "Viewing key verifier": input `0x…` 64 hex (validasi), tombol lime `VERIFY READ-ONLY`, stempel `READ-ONLY • CANNOT SPEND`.
- Hasil: tabel saldo privat (from `GET /api/audit?viewingKey=`) + ledger payout publik (mode, amount, txHash, tanggal).
- Di mode mock: badge kecil `MOCK ADAPTER` + catatan jujur bahwa saldo privat tidak tersedia.

### E. Footer global (semua halaman)
- Border atas `3px #111`, background `#EDE7DA`, 4 kolom:
  1. `PONGO` + ringkasan 1 baris + stamp `POWERED BY HINKAL` / `BNB CHAIN • 56`.
  2. Platform: `Explore Programs`, `Protocol Console`, `Audit Verifier`, `Privacy Model`.
  3. Resources: `GitHub Repo`, `README`, `Privacy Design & Limits`, `Scope Rules`.
  4. Kotak "Network status" (ganti newsletter): pill `● BNB MAINNET` + `Hinkal adapter: mock|sdk` dari `GET /api/health` + input dummy untuk wallet address watch (tanpa submit sungguhan → tombol `COPY CONTRACT` atau link explorer).
- Bottom bar: `© 2026 PONGO // BUILT ON BNB CHAIN × HINKAL` + pill status `● API OPERATIONAL` (dari `/api/health`).

## 4. Komponen & aturan konsistensi

- Satu set token: warna, radius, shadow, spacing; pill severity/status konsisten di semua halaman.
- Tombol: lime = aksi utama, outline = sekunder, coral = destructive (Reject). Semua punya press-down + focus ring tinta 2px.
- Tabel: header mono uppercase, baris border tinta 2px, scroll horizontal di mobile (`overflow-x-auto`).
- Toast zine untuk sukses/error API (border tinta + shadow keras).
- Motion: marquee linear pelan, hover lift kecil, hormati `prefers-reduced-motion`.
- Aksesibilitas: kontras teks ≥ 4.5:1 (ink di atas krem/lime/kuning), target sentuh ≥ 44px, modal pakai focus trap + Esc.
- Semua angka dari API (tanpa metrik karangan); kalau data kosong → empty state doodle + copy jujur.

## 5. Teknis

- Next.js 16 App Router + Tailwind CSS v4 (tokens di `globals.css` `@theme`), font via `next/font/google` (Archivo Black, Space Grotesk, JetBrains Mono).
- Data via fetch ke route API Tahap 2 (`/api/programs`, `/api/reports`, `/api/payouts`, `/api/audit`, `/api/health`) — komponen client untuk interaksi, server component untuk fetch awal bila cocok.
- Tidak ada dependency UI berat; SVG doodle inline.
- Cek akhir: 390px dan 1440px di browser (screenshot), `next build` bersih.

## 6. Yang masih perlu diputuskan Nes

1. Dashboard: cukup Protocol Console saja (sesuai blueprint) atau tambah toggle "Researcher view" (report saya + payout saya)? → rekomendasi: Console dulu, researcher view menyusul kalau ada waktu.
2. Leaderboard diganti Recent Payouts (data nyata) — setuju?
3. Kotak newsletter di footer diganti Network status — setuju, atau mau tetap ada newsletter (non-fungsional)?
4. Logo: lettering SVG marker "PONGO" atau font Archivo Black biasa?
