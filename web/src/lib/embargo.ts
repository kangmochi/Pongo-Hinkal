import { conflict } from "./errors";
import type { ReportStatus } from "./constants";

export type EmbargoState = {
  status: ReportStatus;
  releaseAt: string | null;
  /** true hanya kalau report READY atau sudah lewat embargo dan sudah di-release */
  payable: boolean;
  msRemaining: number;
};

/**
 * Embargo = app-layer queue. Aturan:
 *  - gate embargo ditegakkan di transisi status (triage.ts): RELEASE hanya boleh
 *    setelah releaseAt lewat, EARLY_RELEASE hanya FINANCE + alasan (dan melucuti releaseAt).
 *  - jadi status READY = sudah dirilis = payable. EMBARGOED tidak pernah payable.
 *  - msRemaining dipakai UI untuk countdown.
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
    throw conflict("REPORT_NOT_READY", `report ${report.id} status ${s.status}, butuh READY`);
  }
  if (!s.payable) {
    throw conflict("EMBARGO_ACTIVE", `report ${report.id} status ${s.status}`);
  }
}
