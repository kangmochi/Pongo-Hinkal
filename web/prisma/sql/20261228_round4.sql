-- Pongo round 4 migration (PostgreSQL/Neon). Run AFTER 20261227_round3.sql inside one transaction. Snapshot first.
BEGIN;
ALTER TABLE "PayoutItem" ADD COLUMN IF NOT EXISTS "settlementChainId" INTEGER;
-- Backfill chain id from the parent payout for every existing settlement claim.
UPDATE "PayoutItem" i SET "settlementChainId" = p."chainId"
FROM "Payout" p WHERE i."payoutId" = p.id AND i."settlementChainId" IS NULL AND i."txHash" IS NOT NULL;
-- Dedupe ALL claims (now including legacy rows): keep the earliest COMPLETED claim, reopen later duplicates.
WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY "settlementChainId", "txHash", "settlementLogIndex" ORDER BY "updatedAt", id) AS rn
  FROM "PayoutItem" WHERE "txHash" IS NOT NULL AND "settlementLogIndex" IS NOT NULL
)
UPDATE "PayoutItem" i SET status = 'UNKNOWN', "settlementLogIndex" = NULL, "settlementChainId" = NULL, "activeKey" = i."allocationId"
FROM ranked r WHERE i.id = r.id AND r.rn > 1;
-- Fail-closed post-check BEFORE commit: any COMPLETED claim without full identity aborts the whole migration.
DO $$
DECLARE bad integer;
BEGIN
  SELECT count(*) INTO bad FROM "PayoutItem" WHERE status = 'COMPLETED' AND ("settlementChainId" IS NULL OR "txHash" IS NULL OR "settlementLogIndex" IS NULL);
  IF bad > 0 THEN RAISE EXCEPTION 'migration aborted: % COMPLETED items lack settlement identity', bad; END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "PayoutItem_settlementChainId_txHash_settlementLogIndex_key"
  ON "PayoutItem"("settlementChainId", "txHash", "settlementLogIndex");
COMMIT;
-- Rollback: restore snapshot; or DROP INDEX "PayoutItem_settlementChainId_txHash_settlementLogIndex_key" and drop column.
