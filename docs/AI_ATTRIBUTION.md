# AI Attribution

Tools used during development, auditing, and production launch of Pongo.

| Tool | Role & Contributions |
|---|---|
| **Antigravity (Google DeepMind)** | Product blueprint & BNB Privacy Hackathon track architecture, Kyoto Dusk UI/UX redesign (`web/src/app/`, `web/src/components/`), Stage 4 multi-round security remediation (`P-01`–`P-06`, `X-01`–`X-06`), Vercel serverless + Neon PostgreSQL deployment, Stage 5 live BSC Mainnet execution & verification, GitHub branding (`assets/brand/banner-github.jpg`), and demo video production |
| **Hermes Agent** | Initial Stage 1 Hinkal SDK research & BNB Mainnet POC scaffolding (`poc/`), initial Stage 2 backend/Prisma/API foundation (`web/src/lib/`, `web/src/app/api/`, `web/prisma/`), and initial Stage 3 functional UI integration |
| **Mistral** | Independent external security auditing across pre-mainnet (`P-01`–`P-06`), cross-patch regression (`X-01`–`X-06`, issuing `FULL REGRESSION PASS (0 CODE CONFLICTS)` at commit `0e3e9f8`), and post-mainnet deployment delta review |

## What AI Tools Produced

- `poc/` — read-only, dry-run, and guarded live BNB Smart Chain Mainnet (`chainId: 56`) Mode A verification scripts using `@hinkal/common@0.4.2`.
- `web/` — Next.js 16 App Router application, Prisma schemas (PostgreSQL + SQLite), EIP-191 auth & dual-control RBAC, Mode A cryptographic receipt verification, SHA-256 hash-chained approval log, `55` Vitest unit/security/concurrency tests, `150` E2E API assertions, Chrome CDP UI smoke tests, and Kyoto Dusk UI.
- `docs/`, `README.md`, `SECURITY.md`, and `.github/workflows/ci.yml` — architecture, live BscScan mainnet proofs, honest privacy limits, audit remediation records, and CI automation.

## Security & Custody Boundaries

- No private keys, seed phrases, or live viewing keys were committed or logged. `.env`, `.hinkal-cache*.json`, `poc-live-result-*.json`, and `poc-mode-a-result-*.json` are strictly gitignored and verified by `gitleaks` in CI.
- Canonical Hinkal Protocol smart contracts on BNB Smart Chain Mainnet (`0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4`) are used completely unmodified via `@hinkal/common@0.4.2`.
- All repository pushes, Vercel secret configuration, and live mainnet fund movements were performed under explicit human maintainer approval.

## Human Maintainer Oversight

Every test and mainnet claim in `README.md` and `docs/` maps to reproducible local/CI commands and verifiable on-chain BscScan transaction hashes on BNB Smart Chain Mainnet (`chainId: 56`). The human maintainer configured production keys directly, funded mainnet test wallets, reviewed each audit round, and owns the final HackQuest submission.
