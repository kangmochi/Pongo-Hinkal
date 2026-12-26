import { conflict } from "./errors";
import type { ReportStatus } from "./constants";

export type EmbargoState = {
  status: ReportStatus;
  releaseAt: string | null;
  /** true only when the report is READY (released) */
  payable: boolean;
  msRemaining: number;
};

/**
 * Embargo = app-layer queue. Rules:
 *  - the embargo gate is enforced on status transitions (triage.ts): RELEASE only
 *    after releaseAt has passed; EARLY_RELEASE only FINANCE + reason (and clears releaseAt).
 *  - so READY = released = payable. EMBARGOED is never payable.
 *  - msRemaining is used by the UI countdown.
 */
export function embargoState(report: { status: string; releaseAt: Date | null }, now = new Date()): EmbargoState {
  const msRemaining = report.releaseAt ? Math.max(0, report.releaseAt.getTime() - now.getTime()) : 0;
  return {
    status: report.status as ReportStatus,
    releaseAt: report.releaseAt ? report.releaseAt.toISOString() : null,
    payable: report.status === "READY",
    msRemaining,
  };
}

export function assertPayable(report: { id: string; status: string; releaseAt: Date | null }, now = new Date()): void {
  const s = embargoState(report, now);
  if (s.status !== "READY") {
    throw conflict("REPORT_NOT_READY", `report ${report.id} is ${s.status}, requires READY`);
  }
  if (!s.payable) {
    throw conflict("EMBARGO_ACTIVE", `report ${report.id} status ${s.status}`);
  }
}
