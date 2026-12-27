# Neon PostgreSQL rollout (round 3)

The Vercel build only runs `prisma generate`; it does NOT migrate the production database. Apply the SQL below deliberately, after a snapshot.

1. Create a Neon branch/snapshot of production (or export a backup). Do not skip this.
2. Run BOTH migrations in order, each transactionally:
   `psql "$DATABASE_URL_PROD" -1 -f web/prisma/sql/20261227_round3.sql`
   `psql "$DATABASE_URL_PROD" -1 -f web/prisma/sql/20261228_round4.sql` (backfills settlementChainId, dedupes legacy claims, aborts if any COMPLETED claim lacks identity)
3. Run the post-checks listed at the bottom of the SQL file. Expected: zero programs ACTIVE without a funding hash, zero non-FAILED payout items without activeKey, zero items without legIndex.
4. Smoke-test production read endpoints (`/api/health`, `/api/programs`, `/api/reports`) and one Vercel preview against a staging copy of the migrated DB before merging to main.
5. Rollback: restore the Neon branch/snapshot. There are no destructive drops in this migration except the old unique index on `Report.payoutId`.

Notes:
- The unique index on `Program.fundingTxHash` may fail if duplicate hashes exist; the script first nulls duplicates and resets those programs to PENDING_FUNDING for manual review.
- Legacy PayoutItem rows get `activeKey = allocationId` unless FAILED and `legIndex` from creation order, so old PENDING/SENT/UNKNOWN items cannot be re-paid by mistake.
- `Payout.dispatchState` is backfilled to DISPATCHED for payouts that already have a hash or scheduleId.
