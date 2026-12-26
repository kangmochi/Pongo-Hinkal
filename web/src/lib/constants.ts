export const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const REPORT_STATUSES = ["SUBMITTED", "TRIAGING", "EMBARGOED", "READY", "PAID", "REJECTED"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** Payout preference chosen by the researcher on submit. */
export const REPORT_PAYOUT_MODES = ["PUBLIC_ROUTING", "SHIELDED_BALANCE"] as const;
export type ReportPayoutMode = (typeof REPORT_PAYOUT_MODES)[number];

/** Payout execution mode on Hinkal. */
export const PAYOUT_MODES = ["PRIVATE_SEND_BATCH", "PRIVATE_TRANSFER", "DEPOSIT_FOR_OTHER"] as const;
export type PayoutMode = (typeof PAYOUT_MODES)[number];

export const PAYOUT_STATUSES = ["CREATED", "PENDING", "COMPLETED", "FAILED"] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export const PROGRAM_STATUSES = ["ACTIVE", "PAUSED", "CLOSED"] as const;
export type ProgramStatus = (typeof PROGRAM_STATUSES)[number];

export const ROLES = ["SECURITY_LEAD", "FINANCE"] as const;
export type Role = (typeof ROLES)[number];

export const BNB_CHAIN_ID = 56;
export const DEFAULT_TOKEN = "0x55d398326f99059fF775485246999027B3197955"; // USDT on BSC (18 decimals)
export const NATIVE_TOKEN = "0x0000000000000000000000000000000000000000";

export function isSeverity(v: string): v is Severity {
  return (SEVERITIES as readonly string[]).includes(v);
}
export function isRole(v: string): v is Role {
  return (ROLES as readonly string[]).includes(v);
}
