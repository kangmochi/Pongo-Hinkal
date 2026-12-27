# Stage 2 - Backend & Web Logic (results)

Status: **done & verified** - 15 unit tests + 30 E2E API assertions pass against `next build && next start` (Hinkal adapter in `mock` mode).

## Stack

- Next.js 16.5.3 (App Router, route handlers under `src/app/api/**`), TypeScript strict, Zod 4 (validation), Prisma 6.19.3 + SQLite (switch `provider` to `postgresql` for deploy).
- Pure domain logic in `src/lib/**` (no Next/DB, easy to test), thin route handlers over `src/lib/services.ts`.

## Database schema (`web/prisma/schema.prisma`)

| Table | Key columns |
| --- | --- |
| `Program` | `id, name, slug(unique), ownerWallet, scopeJson, rewardTiersJson, allocatedBudget, tokenAddress, chainId=56, status` |
| `Report` | `id, programId, title, severity, pocSummary, payoutMode(PUBLIC_ROUTING\|SHIELDED_BALANCE), recipientAddress, recipientInfoRaw, status, releaseAt, payoutId` |
| `Payout` | `id, programId, reportIdsJson, recipientsJson, totalAmount, tokenAddress, chainId, mode(PRIVATE_SEND_BATCH\|PRIVATE_TRANSFER\|DEPOSIT_FOR_OTHER), txCompletionTime, depositTxHash, scheduleId, txHash, status` |
| `ApprovalLog` | `id, entityId, actorRole, actorAddress, action, timestamp` |

All token amounts are stored as **decimal strings (wei)** - never floats.

## Business rules

### Triage & roles (`src/lib/triage.ts`)

| Action | From | To | Role | Requirement |
| --- | --- | --- | --- | --- |
| `START_TRIAGE` | SUBMITTED | TRIAGING | SECURITY_LEAD | - |
| `EMBARGO` | TRIAGING | EMBARGOED | SECURITY_LEAD | `releaseAt` required, must be in the future |
| `RELEASE` | EMBARGOED | READY | SECURITY_LEAD \| FINANCE | only when `now >= releaseAt` |
| `EARLY_RELEASE` | EMBARGOED | READY | FINANCE | `reason` >= 5 chars required; `releaseAt` set to `now` |
| `REJECT` | SUBMITTED..READY | REJECTED | SECURITY_LEAD | rejected (409 `REPORT_IN_PAYOUT`) if the report is already in a payout |

- Every successful transition is written to `approval_logs` (role + address).
- Role header: `x-actor-role: SECURITY_LEAD|FINANCE` (+ optional `x-actor-address`). Missing header -> 403.
- `shortcut: no wallet-signature verification (wallet-signed session) yet - handled in the Stage 4 audit`.

### Embargo (`src/lib/embargo.ts`)

- The embargo gate is enforced at the **transition** (RELEASE/EARLY_RELEASE), so `READY` = released = payable; `EMBARGOED` is never payable.
- `embargoState()` returns `{status, releaseAt, payable, msRemaining}` for the UI countdown.
- `txCompletionTime` (optional on payout) = Unix seconds for the Hinkal relayer - **not** an embargo.

### Payout planner (`src/lib/payout.ts`)

- Every report must be `READY`, have no `payoutId`, belong to the same program, and be unique.
- Amount per report = `rewardTiers[severity]` (bigint).
- `PRIVATE_SEND_BATCH` (Mode A): 1..n public-address recipients.
- `PRIVATE_TRANSFER` (Mode B1) / `DEPOSIT_FOR_OTHER` (Mode B2): **exactly 1 report**, which must be `SHIELDED_BALANCE` + have `recipientInfoRaw` (passed through raw).
- Total payout + prior `committed` <= `allocatedBudget` (otherwise 409 `BUDGET_EXCEEDED`).

### Hinkal adapter (`src/lib/hinkal/`)

- Interface: `quote, shieldPrivate, privateSendBatch, getSendStatus, privateTransfer, depositForOther, readOnlyBalances`.
- `HINKAL_ADAPTER=mock` (default): deterministic mock; schedule status goes `pending -> processing -> sent_on_chain -> completed`.
- `HINKAL_ADAPTER=sdk`: `SdkHinkalAdapter` wraps `@hinkal/common@0.4.2` (BNB mainnet 56) - mapping matches Stage 1 research (`depositAndWithdraw` + `checkSendTransactionStatus` for Mode A). Not live-tested yet (needs a funded `TREASURY_PRIVATE_KEY`).
- Mode A: payout `PENDING` + `scheduleId` -> `POST /api/payouts/:id/poll` -> `COMPLETED` + `txHash`, reports become `PAID`.
- Mode B: treated as `COMPLETED` once the tx hash is returned (the SDK exposes no async tracker for transfer/depositForOther).

## API (`web/src/app/api/**`)

| Method & Path | Role | Purpose |
| --- | --- | --- |
| `GET /api/health` | - | service status + active adapter |
| `GET /api/programs?status=` | - | list programs (+ `reportCount`) |
| `POST /api/programs` | - | create program (unique slug -> 409 `SLUG_TAKEN`) |
| `GET /api/programs/:id` | - | detail + reports (+embargo) + payouts + `budget{allocated,committed,remaining}` |
| `GET /api/programs/:id/reports` | - | list reports of a program |
| `POST /api/programs/:id/reports` | - | submit report (validates raw `recipientInfoRaw` for `SHIELDED_BALANCE`) |
| `GET /api/reports?programId=&status=` | - | list reports |
| `GET /api/reports/:id` | - | detail + embargo + `approvalLogs` |
| `PATCH /api/reports/:id/triage` | SECURITY_LEAD / FINANCE | triage/embargo/release/reject action |
| `GET /api/payouts?programId=` | - | list payouts |
| `POST /api/payouts` | FINANCE | execute payout (Mode A/B) |
| `GET /api/payouts/:id` | - | payout detail |
| `POST /api/payouts/:id/poll` | - | poll `getSendStatus(scheduleId)` -> update status + PAID |
| `GET /api/audit?viewingKey=0x...` | - | read-only selective disclosure (key format check, private balances via adapter, public payout ledger) |

Uniform error shape: `{ "error": "...", "code": "..." }` + HTTP status (`400 VALIDATION_ERROR`, `403 ROLE_NOT_ALLOWED`, `404 ...`, `409 ...`, `502 ADAPTER_ERROR/STATUS_UNAVAILABLE`).

## How to run

```bash
cd web
npm install
cp .env.example .env        # default: SQLite + HINKAL_ADAPTER=mock
npx prisma db push          # creates prisma/dev.db
npx tsx prisma/seed.ts      # 2 showcase programs (CoinSwap DEX, Aurora Lending)
npm test                    # 15 domain unit tests
npx next build && npx next start -p 3100
# another terminal:
BASE_URL=http://127.0.0.1:3100 npx tsx scripts/e2e-api.ts
```

## Verification evidence

- Unit tests: `test/domain.test.ts` - 15/15 pass (embargo, state machine + role gate, payout planner + budget, zod validation, mock adapter).
- E2E API: `scripts/e2e-api.ts` - 30 assertions pass (log: `docs/evidence/stage2-api-e2e.log`): create/dup program, report validation, all triage transitions + role/embargo rejections, Mode A -> PENDING + 4 polls -> COMPLETED + report PAID, Mode B1 & B2, double payout 409, budget accounting (committed 270, remaining 130 of 400), approval_logs, reject in-payout 409.
- `npx next build` succeeds (12 API routes + pages).

## Honest limitations (intentionally deferred)

1. Auth is still role-header based (not wallet-signed) -> Stage 4 audit.
2. The `sdk` adapter has never run with real funds -> Stage 5 live test.
3. No pagination/rate-limit; single-file SQLite (fine for a hackathon demo).
4. `GET /api/audit` in mock mode shows no private balances (mock holds none); `viewingKey` is format-checked only.
