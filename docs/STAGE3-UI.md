# Stage 3 — UI/UX Integration & Kyoto Dusk Production Interface

Status: **complete & live on BNB Smart Chain Mainnet** (`https://pongo-hinkal.vercel.app`).

The initial Stage 3 functional integration wired all 4 blueprint routes to the Stage 2 API; following the Stage 4 security audit (`P-01`–`P-06`, `X-01`–`X-06`), the interface was elevated to the final **Kyoto Dusk** institutional design system and verified live against production BSC Mainnet (`chainId: 56`).

## Routes

| Route | Capabilities |
| --- | --- |
| `/` | Landing & Explore: Kyoto Dusk hero, labelled Settlement Preview console, 4-step workflow, live active bounty programs grid (`GET /api/programs`), **Privacy Model & Honest Limits** matrix, and **+ Create Program** modal (`POST /api/programs`). |
| `/programs/[id]` | Program detail: allocated/committed/remaining USDT pool bar (2-decimal precision), scope chips, severity reward tiers, **Submit Report** form (`PUBLIC_ROUTING` with fresh BNB address guidance), and default-deny public report table (never exposes `recipientInfoRaw` or unpublished titles/severities). |
| `/dashboard` | Protocol Console: live KPI cards (Allocated Pool, Settled Privately, Active Queue, Mainnet SDK Health), **Triage & Embargo Queue** with detail drawer (PoC, Finder/Triager EIP-191 split configuration, SHA-256 approval trail, role-gated transitions), **Payout Executor** (Mode A `PRIVATE_SEND_BATCH` live; Mode B disabled fail-closed in production), receipt polling (`POLL / VERIFY RECEIPT`), and recent payouts with BscScan links. |
| `/audit` | Selective Disclosure Verifier: validates `0x` + 64-hex viewing key via `POST /api/audit`, displays `READ-ONLY · CANNOT SPEND` status and strict RPC verification badge (`BALANCES_VERIFIED` for live `4.50 USDT` shielded treasury), plus public payout ledger. |

## Security & Truthful UI Guarantees (Closed in Stage 4)

- **EIP-191 wallet sessions only in production:** `POST /api/auth/nonce` + `POST /api/auth/verify` with `HttpOnly` signed cookies (`PongoProvider.tsx`). Demo role shortcuts exist only when `PONGO_DEMO_MODE=1` is explicitly set in local/CI test environments.
- **No fabricated financial data (`P-05`):** Removed all placeholder leaderboards, hardcoded balances, and mock top-up stubs. All program pools, settled totals (`COMPLETED` payouts only), and health badges come exclusively from live API and verified RPC responses.
- **Default-deny confidentiality (`P-04`, `X-05`):** Anonymous viewers see masked confidential rows (`HIDDEN`, `-`) for `SUBMITTED`, `TRIAGING`, `EMBARGOED`, and `READY` reports; only `PAID` reports disclose title and severity.
- **Strict mainnet badge predicate (`P-03`):** `Footer.tsx`, `dashboard/page.tsx`, and `audit/page.tsx` display mainnet live badges only when `/api/health` (or `/api/audit`) confirms `production`, `sdk`, `chainId === 56`, and `chainVerified === true`.

## Verification Evidence

- `npm test` → **55/55** Vitest unit, security, and dispatch-race tests pass (`web/test/domain.test.ts` + `web/test/dispatch-race.test.ts`).
- `npm run build` → clean `next build --webpack` with 0 TypeScript errors.
- `bash scripts/run-e2e.sh` → **150/150** API E2E assertions pass.
- `node scripts/ui-smoke.mjs` → automated Chrome CDP end-to-end UI flow (sign-in, Mode A payout + receipt verification, RBAC role gate, report submission, read-only viewing-key audit).
- Live production verification on `https://pongo-hinkal.vercel.app` across `/`, `/programs/[id]`, `/dashboard`, and `/audit` with 0 console errors and 0 HTTP errors.

## How to Run Locally

```bash
cd web && npm ci
cp .env.example .env
npx prisma generate && npx prisma db push
npm test
npm run build && npm start
```
