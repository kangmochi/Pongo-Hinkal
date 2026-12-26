import { conflict, forbidden } from "./errors";
import type { ReportStatus, Role } from "./constants";

export type TriageAction = "START_TRIAGE" | "EMBARGO" | "RELEASE" | "REJECT" | "EARLY_RELEASE";

/** Allowed actions from the current status and which role may run them. */
const RULES: Record<TriageAction, { from: ReportStatus[]; to: ReportStatus; roles: Role[] }> = {
  START_TRIAGE: { from: ["SUBMITTED"], to: "TRIAGING", roles: ["SECURITY_LEAD"] },
  EMBARGO: { from: ["TRIAGING"], to: "EMBARGOED", roles: ["SECURITY_LEAD"] },
  // normal RELEASE: only after releaseAt has passed (time is checked by caller)
  RELEASE: { from: ["EMBARGOED"], to: "READY", roles: ["SECURITY_LEAD", "FINANCE"] },
  // EARLY_RELEASE: lift embargo before releaseAt — FINANCE only + mandatory reason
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
  if (!rule) throw forbidden("UNKNOWN_ACTION", `unknown action: ${action}`);
  if (!rule.roles.includes(actorRole as Role)) {
    throw forbidden("ROLE_NOT_ALLOWED", `role ${actorRole} is not allowed to ${action}`);
  }
  if (!rule.from.includes(report.status as ReportStatus)) {
    throw conflict("INVALID_TRANSITION", `cannot ${action} from status ${report.status}`);
  }
  const now = opts.now ?? new Date();

  if (action === "EMBARGO") {
    if (!opts.releaseAt) throw conflict("RELEASE_AT_REQUIRED", "EMBARGO requires releaseAt");
    if (opts.releaseAt.getTime() <= now.getTime()) throw conflict("RELEASE_AT_PAST", "releaseAt must be in the future");
  }
  if (action === "RELEASE") {
    if (report.releaseAt && report.releaseAt.getTime() > now.getTime()) {
      throw conflict("EMBARGO_NOT_OVER", `embargo still active until ${report.releaseAt.toISOString()} — use EARLY_RELEASE (FINANCE + reason)`);
    }
  }
  if (action === "EARLY_RELEASE" && (!opts.reason || opts.reason.trim().length < 5)) {
    throw conflict("REASON_REQUIRED", "EARLY_RELEASE requires a reason");
  }
  return { from: report.status as ReportStatus, to: rule.to };
}
