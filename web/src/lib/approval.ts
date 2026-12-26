import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

type Entry = { entityId: string; actorRole: string; actorAddress: string | null; action: string };

function hashEntry(prevHash: string | null, e: Entry, timestampIso: string): string {
  return createHash("sha256")
    .update([prevHash ?? "GENESIS", e.entityId, e.actorRole, e.actorAddress ?? "", e.action, timestampIso].join("|"))
    .digest("hex");
}

/**
 * Append-only, hash-chained approval log entry.
 * Must be called inside the same transaction as the state change it records.
 */
export async function appendApproval(tx: Prisma.TransactionClient, entry: Entry) {
  const prev = await tx.approvalLog.findFirst({ orderBy: [{ timestamp: "desc" }, { id: "desc" }] });
  const timestamp = new Date();
  const prevHash = prev?.hash ?? null;
  return tx.approvalLog.create({
    data: { ...entry, timestamp, prevHash, hash: hashEntry(prevHash, entry, timestamp.toISOString()) },
  });
}

export function verifyApprovalChain(logsAsc: { entityId: string; actorRole: string; actorAddress: string | null; action: string; timestamp: Date; prevHash: string | null; hash: string }[]) {
  let prevHash: string | null = null;
  for (const l of logsAsc) {
    const expected = hashEntry(prevHash, l, l.timestamp.toISOString());
    if (l.prevHash !== prevHash || l.hash !== expected) return false;
    prevHash = l.hash;
  }
  return true;
}
