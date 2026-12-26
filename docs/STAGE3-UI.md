# Stage 3 — Logic-to-UI Integration (results)

Status: **done** — the 4 blueprint pages run on the Stage 2 API in a *Retro Hacker Zine x Hand-Drawn Ink* style with the Pongo gorilla logo. Verification: clean `next build`, 15 unit tests, 30 E2E API assertions, **11/11 UI smoke** via Chrome CDP (real browser clicks/typing), desktop 1440px + mobile 390px screenshots in `docs/shots/`.

## Pages (blueprint §6)

| Route | Contents |
| --- | --- |
| `/` | Landing + Explore: "Break Things. Get Paid. Leak Nothing." hero + CRT/bug illustration, honest marquee, 4-step How It Works, **Featured bounty programs** grid from the DB, **Privacy Model & Limits** panel, **+ Create Program** modal (`POST /api/programs`). |
| `/programs/[id]` | Program detail: budget pool (allocated/committed/remaining + bar), Scope, Reward Tiers table (4 severities), **Submit Report** form (severity, PoC, payout Mode A fresh public address / Mode B Hinkal shielded + raw `recipientInfoRaw`), public report table (never shows `recipientInfoRaw`). |
| `/dashboard` | Protocol Console: KPI (Private Balance redaction+reveal, Bounty Pool, Queue, BUG FOUND comic card), **Triage & Embargo Queue** (search + severity pills, status pills + embargo countdown, checkbox on READY reports), **detail drawer** (PoC, recipient, approval_logs, role actions: Start Triage / Embargo + releaseAt / Release / Early Release + reason / Reject), sidebar **Leaderboard (temporary dummy)**, **Payout Executor** (mode A/B, `txCompletionTime`, execute -> `scheduleId` + **Poll Status** live tracker), Recent Payouts, Programs Status. Demo role switch (`SECURITY_LEAD` / `FINANCE`) sent via the `x-actor-role` header. |
| `/audit` | Viewing key verifier: validate 0x+64 hex -> `GET /api/audit`, `READ-ONLY · CANNOT SPEND` stamp, private balances table + public payout ledger. |

Global: sticky zine nav (Home, Programs, Dashboard, Audit, Privacy Model + Connect Wallet + Create Program + mobile hamburger), 4-column footer (brand + stamps, Platform, Resources, **Network status** from `/api/health`), zine toasts, create-program modal.

## Visual system (from the HUNTBOOK mockup + prompt, adapted)

- Cream paper `#F6F2E9` + 24px grid, `2.5px` ink borders, `4px 4px 0 #111` hard shadows, press-down buttons, 8–12px radii. Light mode only.
- Palette: lime `#B8FF57` (CTA, READY/PAID), butter `#FFD93D` (money highlight, TRIAGING/EMBARGOED), coral `#FF5E5B` (CRITICAL, errors), sky `#5CA4FF` (MEDIUM), ink `#111`.
- Fonts via `next/font/google` (self-hosted at build): **Archivo Black** display, **Space Grotesk** body, **JetBrains Mono** for data/IDs/addresses/hashes.
- Logo asset: `web/public/pongo-logo.png` (top-hat gorilla from Nes) + favicon `web/src/app/icon.png`. Inline SVG doodles (CRT+bug+magnifier+starburst, bug, shield, coin, trophy, crown, curved arrow, stars) in `src/components/Doodles.tsx`.
- Private amounts render as redaction bars (reveal toggle) — never fake numbers; an honest `MOCK ADAPTER` pill shows in mock mode.

## Adaptations from the default HUNTBOOK prompt

| Default prompt | In Pongo |
| --- | --- |
| HUNTBOOK brand | PONGO + gorilla logo |
| Nav Home/Dashboard/Targets/Reports/Leaderboard | Home, Programs, Dashboard, Audit, Privacy Model |
| $18,900 / 94% success metrics | Real API data; no invented metrics |
| Leaderboard | **Dummy, per Nes' instruction** (labelled "dummy data"), replaced when an indexer exists |
| + NEW REPORT modal | Report submit lives on `/programs/[id]` (per blueprint); modal is **+ Create Program** |
| Newsletter footer | **Network status** box (adapter mock/sdk + chain 56 from `/api/health`) |
| Separate Targets/Reports pages | Not built — the blueprint has only 4 routes |

## Verification evidence

- `npx next build` -> 4 pages + 12 API routes, clean TS.
- `npx vitest run` -> 15/15 pass.
- E2E API (`scripts/e2e-api.ts`) -> 30/30 assertions (log `docs/evidence/stage2-api-e2e.log`).
- **UI smoke** (`scripts/ui-smoke.mjs`, Chrome CDP, real clicks/typing):
  1. dashboard loads, READY checkboxes render, select report, click EXECUTE PAYOUT -> Mode A `PENDING` + `scheduleId`, POLL STATUS -> `COMPLETED`;
  2. click row -> detail drawer, FINANCE rejected on START_TRIAGE (error toast), switch role SECURITY_LEAD -> START_TRIAGE succeeds;
  3. landing -> click program card -> fill form -> SUBMIT REPORT -> "Report saved";
  4. `/audit` enter viewing key -> `KEY ACCEPTED` + ledger.
  Log: `docs/evidence/stage3-ui-smoke.log` (11/11 PASS).
- Screenshots: `docs/shots/{home,dashboard,program,audit}-desktop.png` & `{home,dashboard,program}-mobile.png` (manually reviewed with vision: no clipping/overlap; tables scroll horizontally at 390px).

## How to run

```bash
cd web && npm install
cp .env.example .env && npx prisma db push
npx tsx prisma/seed.ts        # 2 showcase programs
npx tsx prisma/demo-data.ts   # optional: 8 demo reports + 1 completed payout
npm run build && npm start -- -p 3000
# UI smoke (needs a fresh demo DB + Chrome CDP on :9223):
node scripts/ui-smoke.mjs
```

## Honest limitations

1. Connect Wallet uses `window.ethereum` (EIP-1193) when present; without a wallet it falls back to a demo address (`...DEMO`) so the console stays usable. No wallet-signed session/signature verification yet, and the console role is a demo switch (Stage 4 audit).
2. In mock mode the Private Balance card shows `0.00 USDT` + MOCK stamp; real numbers appear only with `HINKAL_ADAPTER=sdk`.
3. Leaderboard is dummy; Recent Payouts uses real data.
4. The footer `GitHub Repo` link is still `https://github.com` (update once the public repo exists).
5. Queue and ledger tables scroll horizontally on mobile (by design).
