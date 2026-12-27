import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

type Entry = { entityId: string; actorRole: string; actorAddress: string | null; action: string };

function hashEntry(prevHash: string | null, e: Entry, timestampIso: string): string {
  return createHash("sha256")
    .update([prevHash ?? "GENESIS", e.entityId, e.actorRole, e.actorAddress ?? "", e.action, timestampIso].join("|"))
    .digest("hex");
}

function isPostgres(): boolean {
  const url = process.env.DATABASE_URL ?? "";
  return url.startsWith("postgres://") || url.startsWith("postgresql://");
}

/**
 * Append-only, hash-chained approval log entry (audit F-11 retest).
 * - On PostgreSQL a transaction-scoped advisory lock serializes appends so two concurrent
 *   transactions cannot both read the same prevHash (fork).
 * - ApprovalLog.prevHash is UNIQUE, so a fork is rejected at the DB level; the caller's
 *   transaction fails instead of silently corrupting the chain.
 */
export async function appendApproval(tx: Prisma.TransactionClient, entry: Entry) {
  if (isPostgres()) await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(424242)");
  const prev = await tx.approvalLog.findFirst({ orderBy: [{ timestamp: "desc" }, { id: "desc" }] });
  const timestamp = new Date();
  const prevHash = prev?.hash ?? null;
  return tx.approvalLog.create({
    data: { ...entry, timestamp, prevHash, hash: hashEntry(prevHash, entry, timestamp.toISOString()) },
  });
}

type ChainLog = { entityId: string; actorRole: string; actorAddress: string | null; action: string; timestamp: Date; prevHash: string | null; hash: string };

export function verifyApprovalChain(logsAsc: ChainLog[]): boolean {
  let prevHash: string | null = null;
  for (const l of logsAsc) {
    const expected = hashEntry(prevHash, l, l.timestamp.toISOString());
    if (l.prevHash !== prevHash || l.hash !== expected) return false;
    prevHash = l.hash;
  }
  return true;
}

/** External anchor: set APPROVAL_ANCHOR_HASH to the last known head hash; the chain is "anchored" while it matches. */
export function verifyAnchor(logsAsc: ChainLog[], anchor: string | undefined): { anchored: boolean | null; headHash: string | null } {
  const headHash = logsAsc.length ? logsAsc[logsAsc.length - 1].hash : null;
  if (!anchor) return { anchored: null, headHash };
  return { anchored: headHash === anchor, headHash };
}
