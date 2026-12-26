# AI attribution

Tools used, and for what.

| Tool | Used for |
|---|---|
| Hermes Agent | Stage 1 Hinkal SDK research & BNB mainnet POC (`poc/`), Stage 2 backend/domain logic/Prisma/API/tests (`web/src/lib/`, `web/src/app/api/`, `web/prisma/`), Stage 3 zine-style UI/UX & smoke verification (`web/src/app/`, `web/src/components/`) |
| Mistral | Stage 4 security review & web/privacy audit (scheduled against this repository and Vercel preview) |
| Antigravity (Google DeepMind) | Product blueprint & track research, GitHub repository bundling (Hokora-style docs, CI, Vercel deployment configuration), and submission demo video production |

## What the AI produced

- `poc/` — read-only, dry-run, and live BNB Chain mainnet (`chainId: 56`) POC scripts using `@hinkal/common@0.4.2`.
- `web/` — Next.js 16 App Router application, Prisma schema, triage/embargo/payout domain logic, Hinkal adapter (`mock` + `sdk`), 15 domain unit tests, 30 E2E API assertions, and zine-style UI.
- `docs/`, `README.md`, `SECURITY.md`, and `.github/workflows/ci.yml` — architecture, privacy design & limits, verification evidence, and CI automation.

## What it did not do

- No private keys, seed phrases, or live viewing keys were committed or printed. `.env`, `.hinkal-cache*.json`, and `poc-live-result-*.json` are strictly gitignored.
- Hinkal Protocol smart contracts on BNB Chain mainnet are used unmodified via `@hinkal/common`.
- All repository pushes and deployments are performed under explicit human maintainer direction.

## Human verification

Every test claim in `README.md`, `docs/STAGE1-POC.md`, `docs/STAGE2-BACKEND.md`, and `docs/STAGE3-UI.md` maps to a reproducible local command and captured logs in `docs/evidence/`. The human maintainer reviews each stage and remains responsible for live mainnet funding, audit sign-off, and HackQuest submission.
