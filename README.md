<div align="center">

<img src="assets/brand/banner-github.jpg" alt="Pongo - Break Things. Get Paid. Leak Nothing." width="100%">

# Pongo

**Break Things. Get Paid. Leak Nothing.**

Confidential Web3 bug bounty & security payout platform on BNB Smart Chain, powered by Hinkal.

[![Live App](https://img.shields.io/badge/Live%20App-Vercel-C5FF4A?style=for-the-badge&logo=vercel&logoColor=black)](https://pongo-hinkal.vercel.app)
[![BscScan](https://img.shields.io/badge/BNB%20Mainnet-Hinkal%20Core-F0B90B?style=for-the-badge&logo=binance&logoColor=black)](https://bscscan.com/address/0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4)
[![Docs](https://img.shields.io/badge/Docs-Architecture-181717?style=for-the-badge&logo=github&logoColor=white)](docs/STAGE2-BACKEND.md)
[![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

![BNB Chain](https://img.shields.io/badge/BNB%20Smart%20Chain-Mainnet%2056-F0B90B?logo=binance&logoColor=black)
![Hinkal SDK](https://img.shields.io/badge/Hinkal%20SDK-0.4.2-111111)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tests](https://img.shields.io/badge/Tests-33%20unit%20%2B%20150%20E2E%20%2B%2017%20UI-brightgreen)
[![CI](https://github.com/kangmochi/Pongo-Hinkal/actions/workflows/ci.yml/badge.svg)](https://github.com/kangmochi/Pongo-Hinkal/actions/workflows/ci.yml)

</div>

---

## What is Pongo?

Conventional Web3 bug bounty platforms expose sensitive operational metadata on-chain: public vault balances reveal treasury size, direct multisig payouts link protocol treasuries to white-hat wallets, and payment timing leaks when critical vulnerabilities are patched.

**Pongo** keeps the familiar Web3 bug bounty workflow (program listings, severity matrices, triage states, responsible-disclosure embargo windows, and multi-recipient finder/triager splits) while executing every payout privately through **Hinkal Protocol on BNB Smart Chain Mainnet (`chainId: 56`)**.

## Highlights

- **Familiar bug bounty UX:** Explore listings, severity-based payout tiers (`CRITICAL` → `LOW`), full triage state machine (`SUBMITTED → TRIAGING → EMBARGOED → READY → PAID`), and Finder + Triager splits.
- **Two real Hinkal payout modes:**
  - **Mode A (`depositAndWithdraw` batch):** private-routed batch payouts to fresh public BNB addresses with asynchronous `scheduleId` status polling (`checkSendTransactionStatus`).
  - **Mode B (`transfer` / `depositForOther`):** shielded payouts directly into a researcher's Hinkal private balance using raw 6-component `recipientInfo`.
- **App-layer embargo queue:** Holds confirmed payouts until the patch release window (`releaseAt`) with role-gated transitions (`SECURITY_LEAD` / `FINANCE`) and a hash-chained append-only `ApprovalLog` trail.
- **Wallet-signed auth & least privilege:** SIWE-style nonce + EIP-191 signature login, server-side sessions, roles resolved from server allowlists (never from headers or localStorage), deny-by-default on every mutating route.
- **Audited DTOs & payout state machine:** public APIs never return PoC text, recipient info, split amounts or `scheduleId`; embargoed reports are hidden until release; payouts are idempotent per `RewardAllocation`, track per-leg status, and mark an item `COMPLETED` only after relayer completion / on-chain receipt confirmations.
- **Selective disclosure audit (`/audit`):** Read-only verification via Hinkal viewing keys (`getNullifyingKey()` / `prepareEthersHinkalFromNullifyingKey`) - auditors can verify balances without spending power.
- **Verified on BNB Mainnet (read-only POC):** `@hinkal/common@0.4.2` read-only & dry-run POC verified against live Hinkal BSC contracts (no mainnet payout has been executed yet), plus 33 domain unit tests, 150 E2E API assertions, and 17/17 browser smoke checks.
- **Stage 4 audit remediated (round 2 retest):** see [`docs/STAGE4-AUDIT-FIXES.md`](docs/STAGE4-AUDIT-FIXES.md) and [`docs/STAGE4-RETEST-FIXES.md`](docs/STAGE4-RETEST-FIXES.md). Stage 5 live mainnet proof stays NO-GO until explicit approval.

## Architecture

```mermaid
flowchart LR
    Researcher -->|Submit PoC + target| Web[Next.js App & API]
    Protocol -->|Create program + triage| Web
    Web -->|App-layer embargo releaseAt| DB[(Prisma DB)]
    Web -->|Mode A: depositAndWithdraw| Hinkal[Hinkal BSC Mainnet 56]
    Web -->|Mode B: transfer / depositForOther| Hinkal
    Hinkal -->|Private routing + scheduleId| PublicAddr[Fresh Public BNB Addr]
    Hinkal -->|Shielded balance| PrivateBal[Researcher Hinkal Balance]
    Auditor -->|Read-only viewing key| Web
    Web -->|getTotalBalances| Hinkal
```

## BNB Chain Mainnet integration

Pongo uses **canonical Hinkal Protocol smart contracts on BNB Smart Chain Mainnet (`chainId: 56`)** unmodified via `@hinkal/common@0.4.2` - no custom fund-holding smart contract is introduced.

| Contract | Address (BSC Mainnet) | Explorer |
|---|---|---|
| Hinkal (Core) | [`0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4`](https://bscscan.com/address/0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4) | [BscScan](https://bscscan.com/address/0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4) |
| HinkalHelper | [`0x22EC8949E47795E01A8e42D60f7681075071fD95`](https://bscscan.com/address/0x22EC8949E47795E01A8e42D60f7681075071fD95) | [BscScan](https://bscscan.com/address/0x22EC8949E47795E01A8e42D60f7681075071fD95) |
| HinkalWrapper | [`0x0fAb8C78cC588D2dc2B96971685747FC980c08fb`](https://bscscan.com/address/0x0fAb8C78cC588D2dc2B96971685747FC980c08fb) | [BscScan](https://bscscan.com/address/0x0fAb8C78cC588D2dc2B96971685747FC980c08fb) |
| Emporium | [`0x0AEcD18E04FB5263155476059fDcAA41a8efF0F9`](https://bscscan.com/address/0x0AEcD18E04FB5263155476059fDcAA41a8efF0F9) | [BscScan](https://bscscan.com/address/0x0AEcD18E04FB5263155476059fDcAA41a8efF0F9) |
| HinkalWallet | [`0xb34e79F356aBd059DF1B1ef0A136Db65f6659e49`](https://bscscan.com/address/0xb34e79F356aBd059DF1B1ef0A136Db65f6659e49) | [BscScan](https://bscscan.com/address/0xb34e79F356aBd059DF1B1ef0A136Db65f6659e49) |
| ReceiveVaultFactory | [`0xB2445b1f2fB462F4cF4EAdb90584ce19DBB0acfd`](https://bscscan.com/address/0xB2445b1f2fB462F4cF4EAdb90584ce19DBB0acfd) | [BscScan](https://bscscan.com/address/0xB2445b1f2fB462F4cF4EAdb90584ce19DBB0acfd) |

### Verification status

- **Stage 1 - Hinkal Mainnet POC:** Passed (`poc:readonly` + `poc:dryrun` against BSC mainnet block `141,609,035`; live funded mainnet tx scheduled for Stage 5 after Stage 4 audit). Logs: [`docs/evidence/poc-readonly.log`](docs/evidence/poc-readonly.log), [`docs/evidence/poc-dryrun.log`](docs/evidence/poc-dryrun.log).
- **Stage 2 - Backend & Domain Logic:** Passed (`33/33` Vitest domain tests + `150/150` API E2E assertions after round 5 review fixes). Log: [`docs/evidence/stage2-api-e2e.log`](docs/evidence/stage2-api-e2e.log).
- **Stage 3 - UI/UX:** Passed (`17/17` Chrome CDP smoke checks across desktop 1440px and mobile 390px). Log: [`docs/evidence/stage3-ui-smoke.log`](docs/evidence/stage3-ui-smoke.log).
- **Stage 4 - Security Audit:** Findings F-01…F-18 fixed and regression-tested in code (see [`docs/STAGE4-AUDIT-FIXES.md`](docs/STAGE4-AUDIT-FIXES.md)); re-running the external retest matrix against a deployed preview with durable PostgreSQL is still required.
- **Stage 5 - Live Mainnet E2E Proof:** Pending post-audit execution (`poc/src/poc-live.ts` + live UI run).

## Stack

| Layer | Technologies |
|---|---|
| Privacy & On-Chain | `@hinkal/common@0.4.2`, `ethers@6`, BNB Smart Chain Mainnet (`chainId: 56`) |
| Web & API | Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, Zod 4 |
| Persistence | Prisma 6 + SQLite (local/tests); PostgreSQL required for production (`prisma/schema.postgres.prisma`) |
| Testing | Vitest (33 domain unit tests), E2E API runner (150 assertions, runs in CI), Chrome CDP smoke suite (17 checks, runs in CI) |
| Deployment | Vercel |

## Reproduce

> Requires Git and Node.js 22+ with npm.

```bash
git clone https://github.com/kangmochi/Pongo-Hinkal.git
cd Pongo-Hinkal

# 1. Stage 1 - Hinkal BNB Mainnet POC (safe, no funds required)
cd poc
npm ci
npm run poc:readonly
npm run poc:dryrun

# 2. Stage 2 & 3 - Web app, database, tests, and production build
cd ../web
npm ci
cp .env.example .env          # set SESSION_SECRET + (for staff) SECURITY_LEAD_ADDRESSES / FINANCE_ADDRESSES
npx prisma db push
npx tsx prisma/seed.ts        # 2 showcase programs (CoinSwap DEX, Aurora Lending)
npx tsx prisma/demo-data.ts   # optional: 8 demo reports + 1 completed payout
npm test                      # 33/33 domain unit tests
npm run build
npm start                     # http://127.0.0.1:3000

# 3. E2E API suite + UI smoke (starts its own mock server on :3100, PONGO_DEMO_MODE=1)
bash scripts/run-e2e.sh
```

Live BNB Mainnet POC instructions (guarded by `CONFIRM_LIVE=pongo`, `POC_MAX_USD=5`, and gas checks) are documented in [`docs/STAGE1-POC.md`](docs/STAGE1-POC.md).

## Privacy design & security invariants

### What is protected
- **Treasury-to-researcher link:** Severed on-chain via Hinkal private routing (`depositAndWithdraw`) or shielded transfers (`transfer` / `depositForOther`).
- **Operational pool & batch splits:** Protocol bounty funds reside in the organization's Hinkal private balance; per-recipient split amounts in Mode A batches are never exposed publicly.
- **Researcher balance (Mode B):** Funds delivered via `transfer` or `depositForOther` remain inside the researcher's Hinkal shielded balance.
- **Selective disclosure:** Viewing keys (`nullifyingKey`) allow read-only balance inspection while rejecting any spending/transfer calls (`No signature provided`).

### Honest limits & invariants
- **App-layer embargo:** `releaseAt` is enforced at the application transition layer (`EMBARGOED → READY`) with role gates (`SECURITY_LEAD` / `FINANCE`) - it is not a trustless on-chain timelock.
- **`txCompletionTime` is not an embargo:** It is a Unix-seconds completion deadline for the Hinkal relayer once a payout is triggered.
- **Mode A lands on public addresses:** Researchers using `PUBLIC_ROUTING` are explicitly warned in the UI to supply a fresh BNB address.
- **Initial shielding visibility:** Public-to-private top-ups are visible on-chain when executed; protocols should pre-fund their private balance before incidents occur.
- **Opaque `recipientInfo`:** Stored raw (6 runtime components) without trimming, parsing, or re-checksumming.
- **Exact accounting:** All token amounts are stored as decimal wei strings (`bigint` math); reward splits sum to the severity tier exactly, and double payouts are blocked by `PayoutItem.activeKey` (unique while an item is live) inside a Serializable/locked transaction plus `BUDGET_EXCEEDED` / `NOTHING_TO_PAY` guards; FAILED legs are retried as new items with per-leg tx hash and receipt confirmation.
- **Server-side roles:** wallet-signed login issues a session; `SECURITY_LEAD` / `FINANCE` roles come from server env allowlists and every payout item is confirmed against relayer status or an on-chain receipt (`CONFIRMATIONS_REQUIRED`).
- **Zero committed secrets:** `.env`, `.hinkal-cache*.json`, local SQLite files, and live POC results (containing viewing keys) are gitignored.

## Repository map

```text
poc/                Hinkal BNB Mainnet POC scripts (readonly, dryrun, guarded live)
web/                Next.js 16 app, Prisma schema, domain logic, Hinkal adapter, tests, UI
  prisma/           SQLite schema, PostgreSQL schema, showcase seed, and demo data scripts
  src/app/          Pages (/, /programs/[id], /dashboard, /audit) + 18 API routes
  src/lib/          Domain modules (auth, dto, triage, embargo, payout, ratelimit) + Hinkal adapter
  test/             22 Vitest domain unit tests
  scripts/          150-assertion E2E API runner & 17-check Chrome CDP UI smoke script
assets/brand/       Official Pongo GitHub banner and mascot logo
docs/               Hinkal research, stage reports, audit remediation, evidence logs, screenshots
.github/workflows/  GitHub Actions CI (Prisma + Vitest + Next.js build + POC typecheck)
```

## Documentation

- [Hinkal SDK research (BSC Mainnet 56)](docs/RESEARCH-HINKAL.md)
- [Stage 1 - Hinkal POC](docs/STAGE1-POC.md)
- [Stage 2 - Backend & API reference](docs/STAGE2-BACKEND.md)
- [Stage 3 - UI/UX & smoke checks](docs/STAGE3-UI.md)
- [Stage 4 - Audit remediation report](docs/STAGE4-AUDIT-FIXES.md)
- [Design brief](docs/DESIGN-BRIEF.md)
- [AI attribution](docs/AI_ATTRIBUTION.md)
- [Security policy](SECURITY.md)

## License

[MIT](LICENSE) © 2026 kangmochi
