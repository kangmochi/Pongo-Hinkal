# Pongo — UI/UX Design Brief (Kyoto Dusk)

Status: **deployed live on BNB Smart Chain Mainnet** (`https://pongo-hinkal.vercel.app`) — evolved from the Stage 3 functional prototype into the final **Kyoto Dusk** institutional editorial interface.

## 1. Identity & Visual System

- Name: **PONGO** — *Confidential Web3 Bug Bounty & Private Security Payout Infrastructure on BNB Smart Chain Mainnet (`chainId: 56`), powered by Hinkal Protocol*.
- Aesthetic: **Kyoto Dusk** — quiet twilight luxury for high-stakes institutional security operations. Deep twilight indigo canvas (`#0A1633` → `#1E3D6E`), slate blue-grey typography accents (`#8294A8`), warm peach dusk highlights (`#EBAE7E`), persimmon CTA accents (`#E66C27`), and subtle 16px generative digit-field textures.
- Typography (`next/font/google`): **Instrument Serif** (editorial display & italic emphasis), **Inter** (clean UI body), and **JetBrains Mono** (report IDs, wallet addresses, BscScan tx hashes, chain telemetry, and USDT amounts).
- Brand mark: Pongo mascot (`web/public/pongo-logo.png`, favicon `web/src/app/icon.png`) and Kyoto Dusk GitHub banner (`assets/brand/banner-github.jpg`).
- Privacy-by-design presentation:
  - Unpublished reports (`SUBMITTED`, `TRIAGING`, `EMBARGOED`, `READY`) render as masked confidential rows (`HIDDEN`, `-` reward) for anonymous viewers.
  - No fake metrics, no hardcoded balances, and no dummy leaderboards — every figure comes live from PostgreSQL or verified on-chain Hinkal RPC reads.

## 2. Global Navigation & Footer

- **Header (`Nav.tsx`):** `PONGO` mark + links (`Home`, `Programs`, `Dashboard`, `Audit`, `Privacy Model`) + EIP-191 **Sign In** (MetaMask / injected EVM wallet; demo quick-sign-in is strictly hidden unless `PONGO_DEMO_MODE=1`) + **+ Create Program** button.
- **Footer (`Footer.tsx`):** Brand statement, Platform & Resources links (pointing to `https://github.com/kangmochi/Pongo-Hinkal`), and live **Network Status** telemetry backed by `GET /api/health` (`MAINNET LIVE` only when `ok === true`, `pongoMode === "production"`, `hinkalAdapter === "sdk"`, and `chainVerified === true` on BSC `56`).

## 3. Core Routes

### A. Landing `/`
1. **Hero & Settlement Console Preview (`UmbraLandingSections.tsx`):** Headline *"Break Things. Get Paid. Leak Nothing"*, live operational status pill, primary CTAs (`Explore Programs`, `Open Console`), and a labelled **Settlement Preview** card (Hinkal Mode A flow + payout receipt & embargo card).
2. **How It Works & Live Programs:** 4-stage lifecycle (`Pick a Program → Submit PoC → Triaged & Embargoed → Paid Privately`) + live active bounty programs grid from `GET /api/programs` (`Hyperion Vaults`, `Aegis Yield Finance`, `Kestrel Bridge`, `Veloce Protocol`) with fractional 2-decimal USDT tiers and budgets.
3. **Privacy Model & Honest Limits (`PrivacyModel.tsx`):** Clear side-by-side matrix separating cryptographic guarantees (*What is hidden*) from explicit operational boundaries (*Honest limits*).

### B. Program Detail `/programs/[id]`
- Program header (title, owner wallet, allocated / committed / remaining USDT pool bar, status, `ActivateProgramButton` for `PENDING_FUNDING` programs).
- Scope chips, 4-tier severity matrix (`CRITICAL` → `LOW`), **Submit Report** form (`PUBLIC_ROUTING` fresh BNB address; Mode B fail-closed in production), and public disclosure table (default-deny masked for unpublished reports; `PAID` reports disclosed with title and severity).

### C. Protocol Console `/dashboard`
- **KPI row:** Live **Total Allocated Pool**, **Settled Privately** (`COMPLETED` payouts only), **Active Queue** (`triaging + embargoed + ready`), and live **Network / SDK Health** indicator.
- **Triage & Embargo Queue:** Search, severity filter pills, embargo countdowns, report detail drawer (PoC, Finder/Triager EIP-191 split editor, approval trail, dual-control role actions: `START_TRIAGE`, `EMBARGO`, `RELEASE`, `EARLY_RELEASE`, `REJECT`).
- **Payout Executor:** Select `READY` reports, inspect Mode A (`PRIVATE_SEND_BATCH`) settlement quote, execute via Hinkal Core (`depositAndWithdraw`), poll & cryptographically verify canonical on-chain `Transfer` receipts (`POLL / VERIFY RECEIPT`), and review recent payouts with direct BscScan links.

### D. Selective Disclosure Audit `/audit`
- Accepts a Hinkal read-only viewing key (`0x` + 64 hex chars, submitted via `POST /api/audit` body — never in URL query strings).
- Enforces strict verification states (`FORMAT_VALID` / `INITIALIZED` / `BALANCES_VERIFIED` / `RPC UNVERIFIED · READ FAILED`) and renders verified shielded balances (currently **`4.50 USDT` `BALANCES_VERIFIED`** on BSC Mainnet) alongside the public payout ledger without ever granting spend capability.

## 4. Tech Stack

- Next.js 16 App Router (`next build --webpack` for native CJS external loading of `@hinkal/common`), React 19, TypeScript (strict), Tailwind CSS v4.
- Prisma 6 + Neon PostgreSQL (`Serializable` transactions + PostgreSQL advisory locks) in production; SQLite for local unit/E2E runs.
- Verified with `55/55` Vitest unit/security/race tests, `150/150` E2E API assertions, and live headless Chrome verification across desktop and mobile viewports.
