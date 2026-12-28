-- Pongo round 8 migration (PostgreSQL/Neon): dispatch attempt lease fencing (P-02).
-- Idempotent; run inside one transaction.
BEGIN;
ALTER TABLE "Payout" ADD COLUMN IF NOT EXISTS "dispatchAttemptId" TEXT;
ALTER TABLE "Payout" ADD COLUMN IF NOT EXISTS "dispatchLeaseUntil" TIMESTAMP(3);
COMMIT;
