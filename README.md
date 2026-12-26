# Pongo — Confidential Web3 Bug Bounty & Security Payouts (BNB Chain × Hinkal)

Working repo for **BNB Privacy Hackathon — Hinkal Track**.
Current stage: **Stage 3 — UI/UX done** (Stage 1 Hinkal research & POC and Stage 2 backend are done too; live mainnet tx is deferred to Stage 5).

## Repo layout

| Path | Contents |
| --- | --- |
| `docs/pongo_blueprint.md` | Product blueprint & goals (English translation of Nes' original) |
| `docs/RESEARCH-HINKAL.md` | Hinkal integration research (SDK 0.4.2, BSC addresses, feature→method map, risks) |
| `docs/STAGE1-POC.md` | Hinkal POC results & evidence |
| `docs/STAGE2-BACKEND.md` | DB schema, triage/embargo/payout rules, API reference, verification |
| `docs/STAGE3-UI.md` | UI pages, zine design system, adaptations, UI smoke evidence |
| `docs/DESIGN-BRIEF.md` | Design brief (HUNTBOOK prompt adapted to Pongo) |
| `docs/evidence/` | Real logs: `poc-readonly.log`, `poc-dryrun.log`, `stage2-api-e2e.log`, `stage3-ui-smoke.log` |
| `docs/shots/` | Desktop 1440px & mobile 390px screenshots |
| `docs/hinkal-sdk-docs.md` | Offline copy of the Hinkal SDK docs |
| `poc/` | Hinkal POC scripts (TypeScript): `poc-readonly.ts`, `poc-dryrun.ts`, `poc-live.ts` |
| `web/` | Next.js 16 + Prisma (SQLite) app: domain logic, API, Hinkal adapter, seed/demo data, tests, UI |

## Status per stage

### Stage 1 — Hinkal research & POC (done; live tx deferred)
- [x] `@hinkal/common@0.4.2` runs on Node 22 + ethers 6 against BNB mainnet (chainId 56).
- [x] Hinkal BSC contracts verified on-chain; `recipientInfo`, read-only viewing key, private balance read.
- [x] Unsigned calldata: `deposit`, `depositForOther`; fee quote via `getFeeStructure`.
- [x] Mapping: `private_send` → `depositAndWithdraw` + `checkSendTransactionStatus`; `private_transfer` → `transfer`.
- [ ] Live BNB mainnet tx (deferred to Stage 5, needs a funded treasury wallet).

### Stage 2 — Backend & web logic (done)
- [x] Prisma schema: `Program`, `Report`, `Payout`, `ApprovalLog` (amounts are wei strings).
- [x] Domain logic: triage state machine + role gate (SECURITY_LEAD / FINANCE), app-layer embargo (`releaseAt`), payout planner (Mode A batch, Mode B1/B2, budget guard).
- [x] Hinkal adapter: `mock` (dev/test) + `sdk` (wraps `@hinkal/common`, enabled via `HINKAL_ADAPTER=sdk`).
- [x] 12 API routes (`/api/programs`, `/api/reports`, `/api/payouts`, `/api/audit`, `/api/health`).
- [x] Verified: 15 unit tests + 30 E2E assertions, clean `next build`.

### Stage 3 — UI/UX (done)
- [x] 4 blueprint pages: `/` (landing + explore + create program), `/programs/[id]` (scope, tiers, submit report), `/dashboard` (triage queue + role-action drawer + payout executor + poll tracker), `/audit` (viewing key verifier).
- [x] Zine/marker style: cream graph paper, ink borders, hard shadows, lime/butter/coral/sky palette, Archivo Black + Space Grotesk + JetBrains Mono, SVG doodles, Pongo gorilla logo.
- [x] Privacy Model & Limits panel, footer Network status, dummy Leaderboard (temporary, per Nes' instruction).
- [x] Verified: 15 unit tests, 30 API E2E assertions, 11/11 UI smoke via Chrome CDP, 1440px & 390px screenshots.

## Quick start

```bash
# Stage 1 — Hinkal POC (safe, no funds)
cd poc && npm install
npm run poc:readonly
npm run poc:dryrun

# Stage 2/3 — Web app
cd web && npm install
cp .env.example .env && npx prisma db push
npx tsx prisma/seed.ts        # 2 showcase programs (CoinSwap DEX, Aurora Lending)
npx tsx prisma/demo-data.ts   # optional: 8 demo reports + 1 completed payout
npm test && npm run build
npm start                     # http://127.0.0.1:3000
BASE_URL=http://127.0.0.1:3000 npm run e2e   # in another terminal
```

Live Hinkal test: see `docs/STAGE1-POC.md` (3 guards: `CONFIRM_LIVE=pongo`, `POC_MAX_USD=5`, gas check).
API reference & business rules: see `docs/STAGE2-BACKEND.md`.

## Privacy notes

`.env`, SDK caches, the local SQLite database, and live-test outputs (which contain viewing keys) are never committed.
