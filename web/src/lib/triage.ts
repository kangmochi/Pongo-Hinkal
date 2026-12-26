import { conflict, forbidden } from "./errors";
import type { ReportStatus, Role } from "./constants";

export type TriageAction = "START_TRIAGE" | "EMBARGO" | "RELEASE" | "REJECT" | "EARLY_RELEASE";

/** Dari status sekarang, action apa yang boleh dan role siapa yang boleh. */
const RULES: Record<TriageAction, { from: ReportStatus[]; to: ReportStatus; roles: Role[] }> = {
  START_TRIAGE: { from: ["SUBMITTED"], to: "TRIAGING", roles: ["SECURITY_LEAD"] },
  EMBARGO: { from: ["TRIAGING"], to: "EMBARGOED", roles: ["SECURITY_LEAD"] },
  // RELEASE normal: hanya setelah releaseAt lewat (dicek pemanggil karena butuh waktu)
  RELEASE: { from: ["EMBARGOED"], to: "READY", roles: ["SECURITY_LEAD", "FINANCE"] },
  // EARLY_RELEASE: buka embargo sebelum releaseAt — hanya FINANCE + wajib alasan
  EARLY_RELEASE: { from: ["EMBARGOED"], to: "READY", roles: ["FINANCE"] },
  REJECT: { from: ["SUBMITTED", "TRIAGING", "EMBARGOED", "READY"], to: "REJECTED", roles: ["SECURITY_LEAD"] },
};

export type TransitionResult = { from: ReportStatus; to: ReportStatus };

export function applyTriageAction(
  report: { status: string; releaseAt: Date | null },
  action: TriageAction,
  actorRole: string,
  opts: { now?: Date; releaseAt?: Date | null; reason?: string } = {},
): TransitionResult {
  const rule = RULES[action];
  if (!rule) throw forbidden("UNKNOWN_ACTION", `action tidak dikenal: ${action}`);
  if (!rule.roles.includes(actorRole as Role)) {
    throw forbidden("ROLE_NOT_ALLOWED", `role ${actorRole} tidak boleh ${action}`);
  }
  if (!rule.from.includes(report.status as ReportStatus)) {
    throw conflict("INVALID_TRANSITION", `tidak bisa ${action} dari status ${report.status}`);
  }
  const now = opts.now ?? new Date();

  if (action === "EMBARGO") {
    if (!opts.releaseAt) throw conflict("RELEASE_AT_REQUIRED", "EMBARGO butuh releaseAt");
    if (opts.releaseAt.getTime() <= now.getTime()) throw conflict("RELEASE_AT_PAST", "releaseAt harus di masa depan");
  }
  if (action === "RELEASE") {
    if (report.releaseAt && report.releaseAt.getTime() > now.getTime()) {
      throw conflict("EMBARGO_NOT_OVER", `embargo belum lewat sampai ${report.releaseAt.toISOString()} — pakai EARLY_RELEASE (FINANCE + alasan)`);
    }
  }
  if (action === "EARLY_RELEASE" && (!opts.reason || opts.reason.trim().length < 5)) {
    throw conflict("REASON_REQUIRED", "EARLY_RELEASE wajib alasan");
  }
  return { from: report.status as ReportStatus, to: rule.to };
}
