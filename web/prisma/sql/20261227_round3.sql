-- Pongo round 3 schema rollout for PostgreSQL (Neon). Idempotent; review before running.
-- Backup/snapshot the Neon branch first. Run inside one transaction (psql -1 -f).
BEGIN;

-- 1) Program.fundingTxHash must be unique (one funding tx funds one program).
--    Null out duplicate hashes first and send those programs back to PENDING_FUNDING for manual review.
WITH dup AS (
  SELECT id, "fundingTxHash", row_number() OVER (PARTITION BY "fundingTxHash" ORDER BY "createdAt", id) AS rn
  FROM "Program" WHERE "fundingTxHash" IS NOT NULL
)
UPDATE "Program" p SET "fundingTxHash" = NULL, status = 'PENDING_FUNDING', "activatedAt" = NULL
FROM dup WHERE p.id = dup.id AND dup.rn > 1;
CREATE UNIQUE INDEX IF NOT EXISTS "Program_fundingTxHash_key" ON "Program"("fundingTxHash");

-- 2) Report.payoutId: drop the unique constraint (batches link many reports), keep an index.
DROP INDEX IF EXISTS "Report_payoutId_key";
CREATE INDEX IF NOT EXISTS "Report_payoutId_idx" ON "Report"("payoutId");

-- 3) Payout.dispatchState with backfill.
ALTER TABLE "Payout" ADD COLUMN IF NOT EXISTS "dispatchState" TEXT NOT NULL DEFAULT 'PENDING';
UPDATE "Payout" SET "dispatchState" = 'DISPATCHED'
WHERE "dispatchState" = 'PENDING' AND ("scheduleId" IS NOT NULL OR "txHash" IS NOT NULL OR "depositTxHash" IS NOT NULL);
-- Legacy rows with no hash at all: crash window, outcome ambiguous. QUARANTINE them (never auto-dispatch on poll).
UPDATE "Payout" SET "dispatchState" = 'QUARANTINED', status = 'RECONCILING'
WHERE "dispatchState" = 'PENDING' AND "scheduleId" IS NULL AND "txHash" IS NULL AND "depositTxHash" IS NULL;
UPDATE "PayoutItem" SET status = 'UNKNOWN'
WHERE "payoutId" IN (SELECT id FROM "Payout" WHERE "dispatchState" = 'QUARANTINED') AND status = 'CREATED';

-- 4) PayoutItem.activeKey / legIndex with backfill from legacy rows.
ALTER TABLE "PayoutItem" ADD COLUMN IF NOT EXISTS "activeKey" TEXT;
ALTER TABLE "PayoutItem" ADD COLUMN IF NOT EXISTS "legIndex" INTEGER;
ALTER TABLE "PayoutItem" ADD COLUMN IF NOT EXISTS "settlementLogIndex" INTEGER;
UPDATE "PayoutItem" SET "activeKey" = "allocationId" WHERE "activeKey" IS NULL AND status <> 'FAILED';
UPDATE "PayoutItem" t SET "legIndex" = s.rn - 1
FROM (SELECT id, row_number() OVER (PARTITION BY "payoutId" ORDER BY "createdAt", id) AS rn FROM "PayoutItem") s
WHERE t.id = s.id AND t."legIndex" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "PayoutItem_activeKey_key" ON "PayoutItem"("activeKey");
DROP INDEX IF EXISTS "PayoutItem_allocationId_key";
CREATE INDEX IF NOT EXISTS "PayoutItem_allocationId_idx" ON "PayoutItem"("allocationId");
CREATE INDEX IF NOT EXISTS "PayoutItem_payoutId_idx" ON "PayoutItem"("payoutId");

-- 5) ApprovalLog.prevHash unique (old chain has a single NULL genesis and unique hashes).
CREATE UNIQUE INDEX IF NOT EXISTS "ApprovalLog_prevHash_key" ON "ApprovalLog"("prevHash");

-- 6) PayoutResolution table.
CREATE TABLE IF NOT EXISTS "PayoutResolution" (
  "id" TEXT NOT NULL,
  "payoutItemId" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "txHash" TEXT,
  "reason" TEXT NOT NULL,
  "proposedByAddress" TEXT NOT NULL,
  "proposedByRole" TEXT NOT NULL,
  "confirmedByAddress" TEXT,
  "confirmedByRole" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PayoutResolution_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PayoutResolution_payoutItemId_fkey" FOREIGN KEY ("payoutItemId") REFERENCES "PayoutItem"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "PayoutResolution_payoutItemId_key" ON "PayoutResolution"("payoutItemId");

COMMIT;

-- Post-check (run after commit; expect 0 rows / all true):
-- SELECT count(*) FROM "Program" WHERE status = 'ACTIVE' AND "fundingTxHash" IS NULL;
-- SELECT count(*) FROM "PayoutItem" WHERE status <> 'FAILED' AND "activeKey" IS NULL;
-- SELECT count(*) FROM "PayoutItem" WHERE "legIndex" IS NULL;
-- Rollback: restore from the Neon snapshot/branch created before this script.
