# Pongo — Blueprint & Hackathon Goals

> [!IMPORTANT]
> **Target Track:** BNB Privacy Hackathon — **Hinkal (Private Transactions on BNB Chain)**  
> **Total Pool Track:** \$2,500 USD | **Deadline Submission:** 15 Januari 2027, 23:59 UTC (16 Jan 2027, 06:59 WIB)  
> **Target Selesai & Submit:** **14 Januari 2027** (buffer H-1)

---

## 1. Identitas & Positioning Produk

**Pongo** adalah platform *Confidential Web3 Bug Bounty & Security Payout* di **BNB Smart Chain Mainnet (`chainId: 56`)** yang ditenagai oleh **Hinkal**.

Pongo mengadopsi alur kerja standar industri yang sudah familiar bagi protokol Web3 dan *white-hat researcher* (seperti Immunefi, Hats Finance, HackenProof, dan Remedy), namun menyelesaikan celah privasi finansial terbesarnya:

| Aspek | Platform Bug Bounty Konvensional | **Pongo (Powered by Hinkal)** |
| :--- | :--- | :--- |
| **Dana Bounty Pool** | Saldo vault/multisig protokol terlihat publik di on-chain | Disimpan di **Hinkal Private Balance** milik organisasi project |
| **Keterkaitan Dompet** | Transfer dari multisig langsung terhubung ke dompet peneliti di BscScan | Terputus lewat **`private_send`** (private routing) atau **`private_transfer` / `depositForOther`** |
| **Split Payout (Finder + Triager)** | Nominal & penerima per orang bocor ke publik | Dibayar sekaligus lewat **`Private Send batch`** tanpa ekspos nominal per penerima |
| **Bukti Pajak & Audit** | Harus membuka alamat dompet publik (seluruh riwayat keuangan terlihat) | Cukup bagikan **Viewing Key (read-only)** untuk *selective disclosure* |

---

## 2. Goals & Kriteria Menang (KPIs)

Agar langsung unggul di 4 kriteria juri Hinkal (*Real-world usefulness, End-to-end BNB Mainnet integration, Privacy design + limits, Usability*), Pongo mengunci **4 Goal Utama**:

1. **Goal 1 — Eksekusi Real di BNB Smart Chain Mainnet (`chainId: 56`)**
   * Membuktikan minimal **1 alur end-to-end nyata** (bukan simulasi) di BNB Mainnet dengan nominal uji kecil (\$1–\$5 USDT/BNB):
     * Top-up/Shield ke *Private Balance* project.
     * Payout via **Mode A (`private_send` batch/single)** ke alamat publik + polling live `scheduleId`, **dan/atau** **Mode B (`private_transfer` / `depositForOther`)** ke *Private Balance* peneliti.
     * Verifikasi aktivitas terbatas lewat **Viewing Key**.
2. **Goal 2 — UX Kelas Industri yang Langsung Dipahami dalam 10 Detik**
   * Dilengkapi 2–3 *showcase bounty listings* agar direktori hidup, severity matrix standar (`Critical`, `High`, `Medium`, `Low`), status triage asli (`Submitted → Triaging → Confirmed (Embargoed) → Ready for Payout → Paid`), serta fitur **Multi-Recipient Split** (Finder + Co-Finder/Triager).
3. **Goal 3 — Desain Privasi & Batasan yang Jujur (*Zero Misclaim*)**
   * Menampilkan panel **Privacy & Threat Model** langsung di UI & README yang merinci apa yang terlindungi secara kriptografis dan apa batasannya (*limits*).
4. **Goal 4 — 4 Deliverable Wajib HackQuest Lengkap Sebelum H-1**
   * Public GitHub Repository (kode bersih + dokumentasi lengkap).
   * Live App Website (dapat dibuka & dicoba juri).
   * Video Pitch & Demo (2–3 menit, menampilkan transaksi real di BNB Mainnet).
   * X (Twitter) Launch Post.

---

## 3. Arsitektur Final Sistem

```mermaid
flowchart TD
    subgraph UI["1. Frontend (Next.js App Router + Tailwind + wagmi/viem)"]
        A["/ Explore Bounties (Listing + Create Program)"]
        B["/programs/[id] (Scope, Severity Matrix, Submit Report)"]
        C["/dashboard (Private Balance, Triage, Embargo Queue, Payout)"]
        D["/audit (Read-Only Viewing Key Verifier)"]
    end

    subgraph APP["2. App Layer & Backend (Next.js API + Prisma DB)"]
        E["Database: programs, reports, payouts, approval_logs"]
        F["App-Layer Embargo Engine (releaseAt + Role Gate)"]
        G["Hinkal Adapter (SDK Primary + Optional WaaS X-Stamp)"]
    end

    subgraph CHAIN["3. Privacy & Blockchain Layer (Hinkal + BNB Mainnet)"]
        H["Shield / Top-Up ke Private Balance Project"]
        I["Mode A: private_send batch/single + scheduleId Polling"]
        J["Mode B: private_transfer / depositForOther (raw recipientInfo)"]
        K["Viewing Key Selective Disclosure"]
    end

    A --> E
    B --> E
    C --> F
    F --> G
    D --> G
    G --> H
    G --> I
    G --> J
    G --> K
```

---

## 4. Pemetaan Fitur Hinkal (Terverifikasi Sesuai Dokumentasi)

| Fitur Hinkal | Peran Spesifik di **Pongo** | Catatan Teknis Kritis |
| :--- | :--- | :--- |
| **Private Balance** (`deposit` / shield & unshield) | Menampung dana kas bounty milik organisasi project | *"Bounty Pool"* adalah pembukuan budget di app-layer; tidak ada objek vault terpisah di Hinkal |
| **Private Send Batch** (`private_send`) | **Payout Mode A:** Bayar 1 atau banyak penerima (Finder + Triager) ke alamat publik BNB dengan *private routing* | Penerima tidak wajib punya akun Hinkal; dana mendarat di alamat publik penerima |
| **Private Transfer** (`private_transfer`) | **Payout Mode B1:** Transfer *private → private* langsung ke Hinkal private balance peneliti | Penerima harus merupakan user Hinkal terdaftar |
| **depositForOther** | **Payout Mode B2:** Shield dana *public → private balance* milik peneliti | Wajib meneruskan string `recipientInfo` (dari `getRecipientInfo()`) mentah tanpa trim/re-checksum |
| **Scheduled Send** (`txCompletionTime` + `scheduleId`) | Opsional *completion deadline* untuk relayer + live status tracker (`getSendStatus(scheduleId)`) | `txCompletionTime` adalah batas waktu selesai relayer, **bukan embargo**. Embargo (`releaseAt`) ditangani di app-layer |
| **Viewing Key** | Halaman `/audit` *read-only* bagi akuntan protokol & pajak peneliti | Terpisah dari *spending key* (hanya baca, tidak bisa membelanjakan dana) |
| **WaaS (Opsional)** | Pengelolaan Org, Role (Security Lead vs Finance), dan Policy via enclave (`X-Stamp` Ed25519) | Core tetap dibangun modular pakai **Hinkal SDK** terlebih dahulu agar tidak terhambat *onboarding* enterprise |

---

## 5. Privacy Design & Trust Limits

> [!NOTE]
> Bagian ini akan ditampilkan langsung di UI Pongo (tab **Privacy Model**) dan `README.md` untuk menjawab rubrik penilaian Hinkal secara transparan.

* **Yang Terlindungi:**
  1. Keterkaitan on-chain (*sender-recipient graph*) antara dompet treasury protokol dan dompet *white-hat researcher*.
  2. Saldo operasional kas bounty milik protokol serta nominal pembagian hadiah antar-peneliti dalam satu batch.
  3. Saldo akhir penerima jika peneliti memilih **Payout Mode B** (`private_transfer` / `depositForOther`).
* **Batasan (*Limits*) yang Dinyatakan Jujur:**
  1. **Embargo (`releaseAt`)** adalah *app-layer queue + role approval gate* (bukan *trustless smart-contract timelock*).
  2. **`txCompletionTime`** mengatur target waktu penyelesaian oleh relayer, bukan kunci klaim pasca-tanggal.
  3. Pada **Payout Mode A (`private_send`)**, dana mendarat di alamat publik BNB — UI Pongo akan memberi peringatan agar peneliti menggunakan *fresh address*.
  4. Aktivitas *top-up/shield* awal tetap tercatat di on-chain saat dilakukan, sehingga protokol disarankan mengisi *private balance* sebelum insiden terjadi.

---

## 6. Sitemap MVP & Skema Database Ringkas

### Halaman Utama (4 Route + 1 Info Panel)
1. **`/` — Explore Bounties:** Daftar program bug bounty aktif (dengan 2–3 *showcase listings*), filter severity/status, dan tombol **Create Bounty Program**.
2. **`/programs/[id]` — Program Detail & Submit:** Scope kontrak, tabel reward per severity (`Critical / High / Medium / Low`), dan form submit laporan bug + pilihan tujuan pembayaran (*Fresh Public BNB Address* atau *Hinkal `recipientInfo`*).
3. **`/dashboard` — Protocol Console:**
   * *Private Balance Card* (saldo privat + tombol Shield/Top-up).
   * *Triage & Embargo Queue* (ubah status laporan, atur `releaseAt`, lihat countdown embargo).
   * *Payout Executor & Live Tracker* (pilih 1 atau multi-penerima, pilih Mode A/B, opsional `txCompletionTime`, polling status `scheduleId`).
4. **`/audit` — Selective Disclosure Verifier:** Input Viewing Key untuk melihat ringkasan transaksi yang sah (*read-only*).

### Tabel Database Inti (Prisma + SQLite/PostgreSQL)
* `programs`: `id`, `name`, `slug`, `ownerWallet`, `scopeJson`, `rewardTiersJson`, `allocatedBudget`, `status`, `createdAt`
* `reports`: `id`, `programId`, `title`, `severity`, `pocSummary`, `payoutMode` (`PUBLIC_ROUTING` | `SHIELDED_BALANCE`), `recipientAddress`, `recipientInfoRaw`, `status` (`SUBMITTED` | `TRIAGING` | `EMBARGOED` | `READY` | `PAID` | `REJECTED`), `releaseAt`, `createdAt`
* `payouts`: `id`, `programId`, `reportIdsJson`, `recipientsJson`, `totalAmount`, `tokenAddress`, `mode` (`PRIVATE_SEND_BATCH` | `PRIVATE_TRANSFER` | `DEPOSIT_FOR_OTHER`), `txCompletionTime`, `scheduleId`, `txHash`, `status`, `createdAt`
* `approval_logs`: `id`, `entityId`, `actorRole` (`SECURITY_LEAD` | `FINANCE`), `action`, `timestamp`

---

## 7. Alur Eksekusi 6 Tahap & Pembagian Peran Agent (27 Des 2026 – 14 Jan 2027)

> [!TIP]
> **Keputusan Teknis:** Pongo **tidak membuat custom smart contract penyimpanan dana** — seluruh transaksi privat langsung berjalan di smart contract resmi Hinkal di BNB Mainnet (`chainId: 56`).

| Tahap | Fokus Pekerjaan | PIC / Agent | Output Terukur |
| :---: | :--- | :---: | :--- |
| **1** | **Riset & POC Integrasi Hinkal** *(pengganti smart contract)* — verifikasi SDK/WaaS di BNB Mainnet (`Private Balance`, `private_send`, `private_transfer` / `depositForOther`, `scheduleId`, `Viewing Key`) | **Hermes** | POC berhasil jalan & terverifikasi di BNB Mainnet |
| **2** | **Coding Backend & Logic Web** — database (`programs`, `reports`, `payouts`, `approval_logs`), API triage, app-layer embargo (`releaseAt`), dan Hinkal Adapter | **Hermes** | API & business logic siap dihubungkan ke frontend |
| **3** | **Integrasi Logic ke UI/UX** — 4 halaman utama (`/`, `/programs/[id]`, `/dashboard`, `/audit`) + panel *Privacy Model & Limits* + wallet connect | **Hermes** | Aplikasi end-to-end berjalan mulus di browser |
| **4** | **Audit Web & Privacy Flow** — security review (auth/role, validasi input, keamanan `recipientInfo`/keys, akurasi klaim privasi & batasan) | **Mistral** | Laporan audit bersih & seluruh temuan kritis diperbaiki |
| **5** | **Testing Live di BNB Mainnet** — uji transaksi real nominal kecil (\$1–\$5), polling `scheduleId` hingga `completed`, verifikasi Viewing Key | **Tim / Final QA** | Bukti tx hash BNB Mainnet & screenshot terverifikasi |
| **6** | **Bundle GitHub & Pembuatan Video Demo** — rapikan repo & `README.md` (termasuk Privacy Design & Limits), deploy live web, produksi video pitch/demo 2–3 menit, buat X post, submit HackQuest (target **14 Jan 2027**) | **Antigravity** | 4 link wajib HackQuest lengkap & siap dinilai juri |
