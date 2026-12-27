#!/usr/bin/env bash
# Starts a throwaway Pongo server (mock adapter, demo auth on) on :3100, runs the API E2E
# suite, then optionally the UI smoke test (needs chrome-headless-shell CDP on :9223).
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${PORT:-3100}"
LEAD_PK="0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
FIN_PK="0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"
LEAD_ADDR=$(node -e "const {Wallet}=require('ethers'); console.log(new Wallet(process.argv[1]).address.toLowerCase())" "$LEAD_PK")
FIN_ADDR=$(node -e "const {Wallet}=require('ethers'); console.log(new Wallet(process.argv[1]).address.toLowerCase())" "$FIN_PK")

export DATABASE_URL="file:./dev.db" HINKAL_ADAPTER=mock PONGO_DEMO_MODE=1 RATE_LIMIT_PER_MIN=5000 RATE_LIMIT_DISABLED=1
export SECURITY_LEAD_ADDRESSES="$LEAD_ADDR" FINANCE_ADDRESSES="$FIN_ADDR" SESSION_SECRET="local-e2e-session-secret-0123456789"

fuser -k ${PORT}/tcp 2>/dev/null || true
sleep 1
rm -f prisma/dev.db
npx prisma db push --skip-generate >/dev/null
npx tsx prisma/seed.ts >/dev/null
npx tsx prisma/demo-data.ts >/dev/null

npx next start -p "$PORT" > /tmp/pongo-e2e-server.log 2>&1 &
SERVER_PID=$!
trap "kill $SERVER_PID 2>/dev/null || true" EXIT
for i in $(seq 1 30); do curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null && break; sleep 1; done

BASE_URL="http://127.0.0.1:$PORT" npx tsx scripts/e2e-api.ts
echo "API E2E passed on port $PORT"
