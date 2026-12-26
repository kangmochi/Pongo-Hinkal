# Pongo — UI/UX Design Brief (HUNTBOOK prompt adaptation)

Status: **built in Stage 3** (see `docs/STAGE3-UI.md` for the result; final adjustments: dummy Leaderboard, no Researcher toggle, footer Network status).

## 1. Identity

- Name: **PONGO** — *Confidential Bug Bounty & Security Payouts on BNB Chain, powered by Hinkal*.
- Style: **Retro Hacker Zine x Hand-Drawn Ink** (same as the mockup): cream paper `#F6F2E9` + 24px graph grid, `2.5px` ink borders, `4px 4px 0 #111` hard shadows, 8–12px radii, press-down `translate(3px,3px)`. Light mode only — no dark gradients, glassmorphism or blur.
- Palette: Ink `#111111`, Paper `#F6F2E9`, Paper-2 `#EDE7DA`, Acid Lime `#B8FF57` (primary CTA, READY/PAID), Butter Yellow `#FFD93D` (money highlight, TRIAGING/EMBARGOED), Coral Red `#FF5E5B` (CRITICAL, errors, active embargo), Electric Blue `#5CA4FF` (MEDIUM, links), ink-outline for LOW.
- Type (`next/font/google`): **Archivo Black** display, **Space Grotesk** body, **JetBrains Mono** for report IDs, wallet addresses, hashes and token amounts. Logo: top-hat gorilla from Nes (`web/public/pongo-logo.png`).
- Doodles: hand-made ink-line SVGs — bug, magnifying glass, key, shield, "PAID PRIVATELY!" starburst, stars & curved arrows. Doodles only in header/cards/empty states/badges; data tables stay clean.
- Privacy signature: private amounts render as black **redaction bars** (reveal toggle) — never invented numbers.

## 2. Navigation (sticky, inside the zine browser frame)

- PONGO logo + ink bug icon; links: `Home`, `Programs`, `Dashboard`, `Audit`, `Privacy Model`.
- Right: **Connect Wallet** (lime, chunky) + secondary `+ Create Program` (outline). Without an EVM wallet the connect button falls back to a demo address.
- Mobile: hamburger -> cream paper drawer with ink borders.

## 3. Pages mapped to Stage 2 API

### A. Landing `/`
1. Split hero: headline **"Break Things. Get Paid. Leak Nothing."** + subcopy + CTAs `EXPLORE PROGRAMS` (lime) and `OPEN CONSOLE` (outline); right: SVG CRT monitor + magnifying glass over a bug + halftone + `BUG FOUND!` sticker.
2. Marquee strip with honest claims: `PRIVATE PAYOUTS VIA HINKAL • BNB SMART CHAIN (CHAIN 56) • MODE A PRIVATE SEND BATCH • MODE B SHIELDED BALANCE • VIEWING KEY SELECTIVE DISCLOSURE • APP-LAYER EMBARGO`.
3. How It Works — 4 cards: `01 Pick a Program` -> `02 Submit PoC` -> `03 Triaged & Embargoed` -> `04 Paid Privately`.
4. Featured Programs from `GET /api/programs`: name, scope chips, max bounty (`rewardTiers.CRITICAL`, mono), open detail.
5. **Privacy Model & Limits** panel (yellow sticky-note style): "What's hidden" vs "Honest limits" from the blueprint §5.

### B. Programs `/programs/[id]`
- Program header (name, owner wallet mono, budget pool bar, status), Scope cards, Reward Tiers table with colored pills, **Submit Report** form (title, severity, PoC summary, payout choice `Fresh public BNB address` = PUBLIC_ROUTING / `Hinkal shielded balance` = SHIELDED_BALANCE, recipient address or raw recipientInfoRaw with a never-trim warning), inline validation, success card with mono report ID.
- Public report list on the page never shows `recipientInfoRaw`.

### C. Dashboard `/dashboard` — Protocol Console
1. KPI row: **Private Balance** (redaction bar + Reveal, shield icon, honest `MOCK ADAPTER` pill when mock), **Bounty Pool allocated**, **Queue** (triaging / embargoed / ready), **BUG FOUND! comic card**.
2. 68/32 layout: left = **Triage & Embargo Queue** (search + severity pills, status pills with embargo countdown, checkbox on READY reports; click row -> detail drawer with PoC, recipient, approval_logs, role actions Start Triage / Embargo + releaseAt / Release / Early Release + reason / Reject); right = **Leaderboard (dummy for now, per Nes)**, **Payout Executor** (select ready reports, mode A/B, optional `txCompletionTime`, `EXECUTE PAYOUT` -> scheduleId card + `POLL STATUS` live tracker + `PAID!` starburst), Programs Status card, Recent Payouts.
3. Demo role switch (`SECURITY_LEAD` / `FINANCE`) sent as `x-actor-role`, clearly labelled demo auth.

### D. Audit `/audit`
- Viewing key input (`0x` + 64 hex, validated), `VERIFY READ-ONLY`, `READ-ONLY · CANNOT SPEND` stamp, private balances table + public payout ledger from `GET /api/audit?viewingKey=`; honest MOCK note in mock mode.

### E. Global footer
- 3px ink top border, `#EDE7DA` background, 4 columns: brand + `POWERED BY HINKAL` / `BNB CHAIN · 56` stamps; Platform links; Resources links; **Network status** box (adapter mock/sdk from `/api/health`, chain 56). Bottom bar: `© 2026 PONGO // BUILT ON BNB CHAIN × HINKAL` + `● API OPERATIONAL` pill.

## 4. Consistency & accessibility

- One token set (colors, radii, shadows, spacing); consistent severity/status pills across pages.
- Buttons: lime = primary, outline = secondary, coral = destructive. All have press-down + visible focus ring.
- Tables: mono uppercase headers, 2px ink row borders, horizontal scroll on mobile.
- Zine toasts for API success/errors; motion respects `prefers-reduced-motion`; text contrast >= 4.5:1; touch targets >= 44px; modals close on Esc.
- All numbers come from the API (no invented metrics); empty states get a doodle + honest copy.

## 5. Tech

- Next.js 16 App Router + Tailwind CSS v4 (`@theme` tokens in `globals.css`), fonts via `next/font/google`.
- Data from the Stage 2 API routes (`/api/programs`, `/api/reports`, `/api/payouts`, `/api/audit`, `/api/health`); client components for interactions.
- No heavy UI dependencies; inline SVG doodles. Checked at 390px and 1440px in a real browser.
