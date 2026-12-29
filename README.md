<div align="center">

<img src="assets/brand/banner-github.jpg" alt="Pongo - Break Things. Get Paid. Leak Nothing." width="100%">

# Pongo

**Break Things. Get Paid. Leak Nothing.**

Confidential Web3 bug bounty & private security payout infrastructure on **BNB Smart Chain Mainnet (`chainId: 56`)**, powered by **Hinkal Protocol**.

[![Live App](https://img.shields.io/badge/Live%20App-MAINNET%20LIVE-EBAE7E?style=for-the-badge&logo=vercel&logoColor=0A1633)](https://pongo-hinkal.vercel.app)
[![BscScan](https://img.shields.io/badge/BNB%20Mainnet-Hinkal%20Core-F0B90B?style=for-the-badge&logo=binance&logoColor=black)](https://bscscan.com/address/0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4)
[![Health](https://img.shields.io/badge/Health-BSC%2056%20Verified-10B981?style=for-the-badge)](https://pongo-hinkal.vercel.app/api/health)
[![License](https://img.shields.io/badge/License-MIT-1E3D6E?style=for-the-badge)](LICENSE)

![BNB Chain](https://img.shields.io/badge/BNB%20Smart%20Chain-Mainnet%2056-F0B90B?logo=binance&logoColor=black)
![Hinkal SDK](https://img.shields.io/badge/Hinkal%20SDK-0.4.2-0A1633)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tests](https://img.shields.io/badge/Tests-55%20unit%20%26%20race%20%2B%20150%20E2E-10B981)
[![CI](https://github.com/kangmochi/Pongo-Hinkal/actions/workflows/ci.yml/badge.svg)](https://github.com/kangmochi/Pongo-Hinkal/actions/workflows/ci.yml)

</div>

---

## What is Pongo?

Conventional Web3 bug bounty platforms leak critical operational intelligence on-chain: public vault balances expose treasury reserves, direct multisig transfers permanently link protocol treasuries to whitehat researcher wallets, and settlement timestamps broadcast exactly when a zero-day is patched.

**Pongo** preserves the battle-tested bug bounty workflow (program listings, severity matrices, triage pipelines, responsible-disclosure embargo windows, and Finder/Triager reward splits) while settling payouts privately through **canonical Hinkal Protocol smart contracts on BNB Smart Chain Mainnet (`chainId: 56`)** — with **read-only viewing-key auditability** and **zero custom fund-holding smart contracts**.

## Highlights

- **Live on BNB Smart Chain Mainnet (`chainId: 56`):** Production deployment on Vercel + Neon PostgreSQL executing real `@hinkal/common@0.4.2` Mode A (`PRIVATE_SEND_BATCH` / `depositAndWithdraw`) settlements against canonical Hinkal contracts (`chainVerified: true`).
- **Institutional bug bounty workflow:** Active protocol programs (`Hyperion Vaults`, `Aegis Yield Finance`, `Veloce Protocol`, `Kestrel Bridge`), severity-tiered rewards (`CRITICAL → LOW`), full triage state machine (`SUBMITTED → TRIAGING → EMBARGOED → READY → PAID`), and Finder + Triager splits backed by EIP-191 `recipientSignature` ownership proofs.
- **Private batch routing (Mode A production rail):** Protocol treasuries fund Hinkal Core once and settle multi-recipient splits asynchronously through Hinkal's relayer pool, severing the on-chain link between treasury and researcher wallets while verifying every leg cryptographically from canonical on-chain `Transfer` receipts (zero array-position trust).
- **App-layer embargo & default-deny privacy:** Holds payouts until `releaseAt` with dual-control separation of duties (`SECURITY_LEAD` sets embargo, `FINANCE` approves early release/payouts). Public APIs mask all unpublished (`SUBMITTED`, `TRIAGING`, `EMBARGOED`, `READY`) titles, severities, PoCs, pending payouts, and commitments; only `PAID` settlements are disclosed.
- **Selective disclosure audit (`/audit`):** Read-only verification via Hinkal viewing keys (`prepareEthersHinkalFromNullifyingKey`) proves real shielded balances on BSC Mainnet (`BALANCES_VERIFIED`, currently **`4.50 USDT`** verified live) without granting signing or spending capability.
- **Tamper-evident hash-chained trail:** Every program activation, triage transition, allocation split, and payout reconciliation appends to a PostgreSQL-locked SHA-256 `ApprovalLog` (**57 verified events**, `chainValid: true`).
- **Externally audited (Pre-Mainnet & Cross-Patch Regression):** Closed all findings `P-01`–`P-06` and cross-patch conflicts `X-01`–`X-06` (`FULL REGRESSION PASS (0 CODE CONFLICTS)` at commit `0e3e9f8`), backed by **55 Vitest unit, security & concurrency tests**.

## Architecture

```mermaid
flowchart LR
    Researcher -->|EIP-191 Sign-In + Submit PoC| Web[Next.js 16 App & API]
    SecLead[Security Lead] -->|Triage + Embargo + EIP-191 Split| Web
    Finance -->|Approve + Mode A Batch Payout| Web
    Web -->|Serializable Tx + SHA-256 Log| DB[(Neon PostgreSQL)]
    Web -->|depositAndWithdraw + Relayer Poll| Hinkal[Hinkal Core · BSC Mainnet 56]
    Hinkal -->|Private Routing via Relayers| Recip[Fresh Researcher BNB Addresses]
    Auditor -->|Read-Only Viewing Key| Web
    Web -->|getTotalBalances · No Spend Key| Hinkal
```

## Live BNB Smart Chain Mainnet Proofs (`chainId: 56`)

All transactions below were executed live on **BNB Smart Chain Mainnet** against canonical Hinkal contracts (`0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4`) using real BEP-20 USDT (`0x55d398326f99059fF775485246999027B3197955`).

### 1. Live Dashboard Settlements (`https://pongo-hinkal.vercel.app`)

| Program | Report / Split | Amount | Deposit Tx (Treasury → Hinkal Core) | Relayer Withdrawal Tx(s) (Hinkal Core → Recipients) | Status |
|---|---|---:|---|---|---|
| **Hyperion Vaults** | CRITICAL · 80/20 split (`1.60` Finder + `0.40` Triager) | `2.00 USDT` | [`0x8878...c2d6`](https://bscscan.com/tx/0x887896b59c882bfb32f5e0db6fc9f3fe4f00cfeb453dcc256fdd8172e596c2d6) | [`0x9255...a76c`](https://bscscan.com/tx/0x92551f206b68de3b8d4ffc441b32ebd3525f7c2629fac9708ddcbba1d883a76c) · [`0xb144...711e`](https://bscscan.com/tx/0xb1445d783af40eb5659f3a2f7eeb6edda6b879ef1da2799881aea3883f0e711e) | `COMPLETED` |
| **Aegis Yield Finance** | HIGH · 70/30 split (`0.70` Finder + `0.30` Triager) | `1.00 USDT` | [`0xad7c...fbb6`](https://bscscan.com/tx/0xad7cf52134a623a7efa605b4953ea6e5386cfbb74c3278ead0a966f48339fbb6) | [`0x6535...26b1`](https://bscscan.com/tx/0x6535a5142f31df4a9fadf6167cb8373915bf89e4b0b10a4b0c3e02985a8526b1) · [`0xdc40...77b1`](https://bscscan.com/tx/0xdc40999ec341b850ed9b79157c9d07e368dc94bca4c6a5d0107ced304add77b1) | `COMPLETED` |
| **Kestrel Bridge** | CRITICAL · 75/25 split (`0.45` Finder + `0.15` Triager) | `0.60 USDT` | [`0xc773...6254`](https://bscscan.com/tx/0xc7732f0dd847179461f4e58d530534b8c798252f7e8df5f5f3a16a089ff46254) | [`0x0d49...c34a`](https://bscscan.com/tx/0x0d494319cfb7e3016941733567f42aa5a29a4fd12f3e5ac3ebdb5c22023fc34a) · [`0x4336...ead8`](https://bscscan.com/tx/0x433604e02c74a8c82f7603569d2d4304dce69291ca8a83dacb5e4458bceeead8) | `COMPLETED` |
| **Veloce Protocol** | CRITICAL · 80/20 split (`0.40` Finder + `0.10` Triager) | `0.50 USDT` | [`0x3bce...1a84`](https://bscscan.com/tx/0x3bceef84c13b732fe0595773b178799a6aef7bac0ab38c0247dcc78b5add1a84) | [`0x518c...c0ab`](https://bscscan.com/tx/0x518ce03a2c1e639ef8ef1ed9a4ada4e45837ad858e3e71e137d896ead716c0ab) · [`0x1c44...ff10`](https://bscscan.com/tx/0x1c44573300cd4e05c8e4c8781df057b9b97acf4b196cbbb48d42eb16bbedff10) | `COMPLETED` |
| **Veloce Protocol** | MEDIUM · Single-leg (`0.20` Finder) | `0.20 USDT` | [`0x3b5e...d0e1`](https://bscscan.com/tx/0x3b5e0fb8132dd5fb87fb4b4fc781a972a033788ac457f7f451459d9c686ad0e1) | [`0x7972...35a5`](https://bscscan.com/tx/0x79722957853b03c6985f15f08f924e8a2a9ac99a48687f94ade928c15e5435a5) | `COMPLETED` |

### 2. Treasury Shield Deposits & Dedicated Mode A CLI PoC

| Flow | Amount | On-Chain Proof (BscScan) | Purpose |
|---|---:|---|---|
| **Hinkal Shield #1** | `2.00 USDT` | [`0x7dc3...5277`](https://bscscan.com/tx/0x7dc332a9bd84f026dec8333690e0a3325fb0ce3846caef02c77fabde23ef5277) | Program activation (`Aegis Yield Finance`) + treasury shielded balance |
| **Hinkal Shield #2** | `2.50 USDT` | [`0xaeae...1fa9`](https://bscscan.com/tx/0xaeae57ff3a12d552ccacb04a9b35991db7d608385ac46c9dcb12f02ccc621fa9) | Program activation (`Hyperion Vaults`) + live `/audit` **`4.50 USDT` `BALANCES_VERIFIED`** |
| **CLI PoC (`poc:mode-a`)** | `1.00 USDT` (`0.50 + 0.50`) | Deposit [`0xf004...09a3`](https://bscscan.com/tx/0xf00480c9788b438ea25496eee5cbdf2b3f1fd437e27c5ddf727aaae9047409a3) · Legs [`0xc097...e934`](https://bscscan.com/tx/0xc09769f78d0a97010f5529c43dbcc08d46adbc41ab6f15d9cce4119a3561e934) & [`0x819a...d936`](https://bscscan.com/tx/0x819a60155e4b7c8ec7f2aed0ee345ff952d6f25c4847e19fc8add916241cd936) | Standalone Stage 5 Mode A verification (`0.50 + 0.50` exact net deltas) |

### 3. Canonical Hinkal Contracts on BSC Mainnet (`chainId: 56`)

Pongo calls canonical, unmodified Hinkal Protocol contracts via `@hinkal/common@0.4.2` — no custom escrow or fund-holding contract is deployed.

| Contract | Address (BSC Mainnet) | Explorer |
|---|---|---|
| Hinkal (Core) | [`0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4`](https://bscscan.com/address/0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4) | [BscScan](https://bscscan.com/address/0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4) |
| HinkalHelper | [`0x22EC8949E47795E01A8e42D60f7681075071fD95`](https://bscscan.com/address/0x22EC8949E47795E01A8e42D60f7681075071fD95) | [BscScan](https://bscscan.com/address/0x22EC8949E47795E01A8e42D60f7681075071fD95) |
| HinkalWrapper | [`0x0fAb8C78cC588D2dc2B96971685747FC980c08fb`](https://bscscan.com/address/0x0fAb8C78cC588D2dc2B96971685747FC980c08fb) | [BscScan](https://bscscan.com/address/0x0fAb8C78cC588D2dc2B96971685747FC980c08fb) |
| Emporium | [`0x0AEcD18E04FB5263155476059fDcAA41a8efF0F9`](https://bscscan.com/address/0x0AEcD18E04FB5263155476059fDcAA41a8efF0F9) | [BscScan](https://bscscan.com/address/0x0AEcD18E04FB5263155476059fDcAA41a8efF0F9) |
| HinkalWallet | [`0xb34e79F356aBd059DF1B1ef0A136Db65f6659e49`](https://bscscan.com/address/0xb34e79F356aBd059DF1B1ef0A136Db65f6659e49) | [BscScan](https://bscscan.com/address/0xb34e79F356aBd059DF1B1ef0A136Db65f6659e49) |
| ReceiveVaultFactory | [`0xB2445b1f2fB462F4cF4EAdb90584ce19DBB0acfd`](https://bscscan.com/address/0xB2445b1f2fB462F4cF4EAdb90584ce19DBB0acfd) | [BscScan](https://bscscan.com/address/0xB2445b1f2fB462F4cF4EAdb90584ce19DBB0acfd) |

## Verification Status

- **Stage 1 — Hinkal Mainnet POC:** Passed (`poc:readonly`, `poc:dryrun`, and live `poc:mode-a` on BSC Mainnet).
- **Stage 2 — Backend & Security Logic:** Passed (`55/55` Vitest unit, security & race tests + `150/150` API E2E assertions).
- **Stage 3 — Kyoto Dusk UI/UX:** Passed (live production browser verification across Landing, Programs, Dashboard, and `/audit` with 0 JS console errors and 0 HTTP errors).
- **Stage 4 — Multi-Round External Security Audit:** Passed (`F-01`–`F-18`, `P-01`–`P-06`, and `X-01`–`X-06` all closed; `FULL REGRESSION PASS (0 CODE CONFLICTS)` at commit `0e3e9f8`). See [`docs/STAGE4-AUDIT-FIXES.md`](docs/STAGE4-AUDIT-FIXES.md) and [`docs/STAGE4-RETEST-FIXES.md`](docs/STAGE4-RETEST-FIXES.md).
- **Stage 5 — Live BNB Smart Chain Mainnet Proof:** Passed (4 live programs, 5 live `COMPLETED` Mode A payouts totaling `4.30 USDT` + `1.00 USDT` CLI PoC, live `/api/audit` `BALANCES_VERIFIED` `4.50 USDT`, and 57-event `chainValid: true` SHA-256 approval trail).

## Stack

| Layer | Technologies |
|---|---|
| Privacy & On-Chain | `@hinkal/common@0.4.2`, `ethers@6`, BNB Smart Chain Mainnet (`chainId: 56`) |
| Web & API | Next.js 16 (App Router, webpack server externals), React 19, TypeScript (strict), Tailwind CSS v4, Zod 4 |
| Persistence | Prisma 6 + Neon PostgreSQL (production, `Serializable` + advisory locks); SQLite for local unit tests |
| Testing | Vitest (`55` domain, security & dispatch-race tests), E2E API runner (`150` assertions), Chrome CDP smoke checks |
| Deployment | Vercel (`https://pongo-hinkal.vercel.app`) |

## Reproduce

> Requires Git and Node.js 22+ with npm.

```bash
git clone https://github.com/kangmochi/Pongo-Hinkal.git
cd Pongo-Hinkal

# 1. Stage 1 & 5 — Hinkal BNB Mainnet POC
cd poc
npm ci
npm run poc:readonly          # safe read-only check (0 funds)
npm run poc:dryrun            # quote + key format check (0 funds)
# CONFIRM_LIVE=pongo npm run poc:mode-a   # guarded live Mode A run (requires 3 keys in poc/.env)

# 2. Web app, database, tests, and production build
cd ../web
npm ci
cp .env.example .env          # set SESSION_SECRET + SECURITY_LEAD_ADDRESSES / FINANCE_ADDRESSES
npx prisma db push
npm test                      # 55/55 Vitest unit, security & concurrency tests
npm run build
npm start                     # http://127.0.0.1:3000

# 3. E2E API suite + UI smoke (mock mode)
bash scripts/run-e2e.sh
```

## Privacy Design, Security Invariants & Honest Limits

### What is protected
- **Treasury-to-researcher link:** Severed on-chain via Hinkal Mode A private routing (`depositAndWithdraw`).
- **Default-deny pre-publication privacy:** Unpublished reports (`SUBMITTED`, `TRIAGING`, `EMBARGOED`, `READY`), pending payouts, and uncommitted budget spend are withheld from anonymous callers (`P-04`, `X-05`).
- **Strict cryptographic receipt verification:** Mode A legs are matched exclusively by canonical Hinkal contract target (`receipt.to ∈ HINKAL_BSC_ADDRESSES`) and ERC-20 `Transfer` logs originating from Hinkal Core (`t.from ∈ HINKAL_BSC_ADDRESSES`), never by relayer array index (`P-01`, `P-02`).
- **Selective disclosure:** Viewing keys (`nullifyingKey`) prove real shielded treasury balances on `/audit` without exposing spend authority.

### Honest limits & operational notes
- **Mode A-only production launch scope:** `SdkHinkalAdapter` intentionally disables Mode B (`PRIVATE_TRANSFER` / `DEPOSIT_FOR_OTHER`) fail-closed (`PAYOUT_MODE_DISABLED`) until recipient-bound shielded commitment proofs are verified against live BSC fixtures (`P-01`, `X-06`).
- **App-layer embargo:** `releaseAt` is enforced at the application transition layer with dual-control RBAC (`SECURITY_LEAD` / `FINANCE`), not as a trustless on-chain timelock.
- **Mode A lands on public addresses:** Researchers are instructed in the UI to supply a fresh BNB address for `PUBLIC_ROUTING`.
- **Rotating Hinkal relayers:** Live BSC Mainnet execution confirmed Hinkal rotates across multiple relayer EOAs (e.g., `0xB8D5...BaaD`, `0xE6bD...CA5e`), so settlement verification relies on canonical Hinkal contract targeting and `Transfer.from` proofs (with optional `HINKAL_RELAYER_ADDRESSES` allowlisting).
- **Serverless CJS dependency workaround:** `web/package.json` pins `@noble/hashes` to dual CJS/ESM `1.8.2` so `circomlibjs-hinkal-fork` inside `@hinkal/common` loads cleanly on Vercel Serverless without `ERR_REQUIRE_ESM`. Upstream advisory `AIKIDO-2026-963596` (Low) has no exploit path in Pongo because no user-controlled options object reaches `@noble/hashes`.
- **Zero committed secrets:** `.env`, private keys, viewing keys, `.hinkal-cache*.json`, and live PoC artifacts are gitignored.

## Repository Map

```text
poc/                Hinkal BNB Mainnet POC scripts (readonly, dryrun, guarded Mode A live)
web/                Next.js 16 app, Prisma schemas (SQLite + PostgreSQL), Hinkal adapter, tests, UI
  prisma/           SQLite schema, PostgreSQL schema, SQL migrations, seed scripts
  src/app/          Kyoto Dusk pages (/, /programs/[id], /dashboard, /audit) + 18 API routes
  src/lib/          Domain & security modules (auth, dto, env, funding, payout, services) + Hinkal adapter
  test/             55 Vitest domain, security & dispatch-race regression tests
  scripts/          150-assertion E2E API runner & Chrome CDP UI smoke script
assets/brand/       Official Kyoto Dusk GitHub banner and Pongo mascot logo
docs/               Hinkal research, stage reports, audit remediation, evidence logs
.github/workflows/  GitHub Actions CI (Prisma + Vitest + Next.js build + POC typecheck)
```

## Documentation

- [Hinkal SDK research (BSC Mainnet 56)](docs/RESEARCH-HINKAL.md)
- [Stage 1 — Hinkal POC](docs/STAGE1-POC.md)
- [Stage 2 — Backend & API reference](docs/STAGE2-BACKEND.md)
- [Stage 3 — UI/UX & smoke checks](docs/STAGE3-UI.md)
- [Stage 4 — Audit remediation report](docs/STAGE4-AUDIT-FIXES.md) & [Retest fixes](docs/STAGE4-RETEST-FIXES.md)
- [Design brief](docs/DESIGN-BRIEF.md)
- [AI attribution](docs/AI_ATTRIBUTION.md)
- [Security policy](SECURITY.md)

## License

[MIT](LICENSE) © 2026 kangmochi
