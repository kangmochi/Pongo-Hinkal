import { z } from "zod";
import { SEVERITIES, REPORT_PAYOUT_MODES, PAYOUT_MODES } from "./constants";

const address = z.string().regex(/^0x[a-fA-F0-9]{40}$/, "invalid EVM address");
const tokenAddress = z.string().regex(/^0x[a-fA-F0-9]{40}$/, "invalid tokenAddress");
const amount = z.string().regex(/^[1-9][0-9]{0,77}$/, "amount must be a positive integer string (wei/base unit)");

/** Hinkal recipientInfo: opaque string, comma-separated (5-6 components in SDK 0.4.2), max 1024 chars. */
const recipientInfo = z
  .string()
  .min(20)
  .max(1024)
  .refine((s) => s.split(",").length >= 5 && !/\s/.test(s), "recipientInfoRaw must be raw, no whitespace/trim");

export const createProgramSchema = z.object({
  name: z.string().min(3).max(80),
  slug: z.string().regex(/^[a-z0-9-]{3,50}$/, "slug: lowercase letters, numbers, dashes"),
  ownerWallet: address,
  scope: z.array(z.object({ name: z.string().min(1), address: address.optional(), url: z.string().url().optional() })).min(1),
  rewardTiers: z
    .object({ CRITICAL: amount, HIGH: amount, MEDIUM: amount, LOW: amount })
    .strict(),
  allocatedBudget: amount,
  tokenAddress: tokenAddress.optional(),
});

export const createReportSchema = z
  .object({
    title: z.string().min(5).max(140),
    severity: z.enum(SEVERITIES),
    pocSummary: z.string().min(20).max(20000),
    payoutMode: z.enum(REPORT_PAYOUT_MODES),
    recipientAddress: address,
    recipientInfoRaw: recipientInfo.optional(),
  })
  .superRefine((v, ctx) => {
    // Mode B requires recipientInfoRaw; Mode A does not (kept if provided)
    if (v.payoutMode === "SHIELDED_BALANCE" && !v.recipientInfoRaw) {
      ctx.addIssue({ code: "custom", path: ["recipientInfoRaw"], message: "SHIELDED_BALANCE requires recipientInfoRaw" });
    }
  });

export const triageActionSchema = z
  .object({
    action: z.enum(["START_TRIAGE", "EMBARGO", "RELEASE", "REJECT", "EARLY_RELEASE"]),
    releaseAt: z.string().datetime().optional(),
    reason: z.string().max(500).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.action === "EMBARGO" && !v.releaseAt) {
      ctx.addIssue({ code: "custom", path: ["releaseAt"], message: "EMBARGO requires releaseAt (ISO datetime)" });
    }
    if (v.action === "EARLY_RELEASE" && (!v.reason || v.reason.trim().length < 5)) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "EARLY_RELEASE requires a reason (>= 5 chars)" });
    }
  });

export const createPayoutSchema = z.object({
  programId: z.string().min(1),
  reportIds: z.array(z.string().min(1)).min(1).max(100),
  mode: z.enum(PAYOUT_MODES),
  /** optional, ISO datetime — converted to Unix seconds (txCompletionTime, relayer deadline) */
  txCompletionTime: z.string().datetime().optional(),
});

export const viewingKeySchema = z.string().regex(/^0x[a-fA-F0-9]{64}$/, "viewing key must be 32-byte hex (0x + 64 hex chars)");
