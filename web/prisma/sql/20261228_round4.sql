-- Pongo round 4 migration (PostgreSQL/Neon). Run AFTER 20261227_round3.sql inside one transaction. Snapshot first.
BEGIN;
ALTER TABLE "PayoutItem" ADD COLUMN IF NOT EXISTS "settlementChainId" INTEGER;
-- Duplicate claims must be cleared before the composite unique index; keep the earliest COMPLETED item, reopen later ones.
WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY "settlementChainId", "txHash", "settlementLogIndex" ORDER BY "updatedAt", id) AS rn
  FROM "PayoutItem" WHERE "settlementChainId" IS NOT NULL AND "txHash" IS NOT NULL AND "settlementLogIndex" IS NOT NULL
)
UPDATE "PayoutItem" i SET status = 'UNKNOWN', "settlementLogIndex" = NULL, "settlementChainId" = NULL, "activeKey" = i."allocationId"
FROM ranked r WHERE i.id = r.id AND r.rn > 1;
CREATE UNIQUE INDEX IF NOT EXISTS "PayoutItem_settlementChainId_txHash_settlementLogIndex_key"
  ON "PayoutItem"("settlementChainId", "txHash", "settlementLogIndex");
COMMIT;
-- Post-check:
-- SELECT count(*) FROM "PayoutItem" WHERE status = 'COMPLETED' AND ("settlementChainId" IS NULL OR "txHash" IS NULL OR "settlementLogIndex" IS NULL);
-- Rollback: restore snapshot; or DROP INDEX "PayoutItem_settlementChainId_txHash_settlementLogIndex_key" and drop column.
