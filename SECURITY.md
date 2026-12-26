# Security Policy

## Supported versions

The `main` branch receives security fixes. Pongo is currently a hackathon MVP undergoing pre-mainnet
security audit (Stage 4); do not deploy with an unfunded or unreviewed production treasury key.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting for this repository. Do not open a public issue for
an undisclosed vulnerability, and never include private keys, `TREASURY_PRIVATE_KEY`, Hinkal
viewing keys, or user funds in a report.

## Scope

Security reports are most relevant to:

- role-based triage, embargo (`releaseAt`), and payout authorization in `web/src/lib/` and `web/src/app/api/`;
- Hinkal SDK integration (`web/src/lib/hinkal/sdk.ts`) and raw `recipientInfo` handling;
- budget accounting, double-payout prevention, and wei string arithmetic;
- secret/key hygiene (`.env`, `.hinkal-cache*.json`, viewing key exposure).

Dependency updates and test-only changes are welcome through normal pull requests.
