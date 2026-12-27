import { z } from "zod";
import { SEVERITIES, REPORT_PAYOUT_MODES, PAYOUT_MODES } from "./constants";

const address = z.string().regex(/^0x[a-fA-F0-9]{40}$/, "invalid EVM address");
const tokenAddress = z.string().regex(/^0x[a-fA-F0-9]{40}$/, "invalid token address").refine((v) => !/^0x0{40}$/.test(v), "native zero address is not a supported payout token");
const amount = z
  .string()
  .regex(/^[1-9][0-9]{0,77}$/, "amount must be a positive integer string (wei/base unit)")
  .refine((v) => v.length <= 78 && BigInt(v) <= (1n << 256n) - 1n, "amount exceeds uint256 range");
const txHash = z.string().regex(/^0x[a-fA-F0-9]{64}$/, "txHash must be 0x + 64 hex chars");

/**
 * Hinkal recipientInfo: opaque comma-separated string, stored byte-for-byte.
 * Observed 6 components on SDK 0.4.2 (docs mention 5): stealthAddress(0x hex) + 3-4 numeric
 * coordinates + encryptionKey(0x hex). Whitespace anywhere is rejected (never trim it).
 */
export const recipientInfoSchema = z
  .string()
  .min(20)
  .max(1024)
  .superRefine((s, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (/\s/.test(s)) return fail("recipientInfoRaw must not contain whitespace (never trim it)");
    const parts = s.split(",");
    if (parts.length !== 5 && parts.length !== 6) return fail("recipientInfoRaw must have 5 or 6 comma-separated components");
    if (!/^0x[0-9a-fA-F]{64}([0-9a-fA-F]{2})?$/.test(parts[0])) return fail("recipientInfoRaw component 1 must be a 0x hex stealth address");
    if (!/^0x[0-9a-fA-F]{64}$/.test(parts[parts.length - 1])) return fail("recipientInfoRaw last component must be a 0x 32-byte encryption key");
    for (const mid of parts.slice(1, -1)) {
      if (!/^[0-9]{1,78}$/.test(mid)) return fail("recipientInfoRaw numeric coordinates are invalid");
    }
  });

export const viewingKeySchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{64}$/, "viewing key must be 32-byte hex (0x + 64 hex chars)")
  .refine((k) => !/^0x0{64}$/.test(k), "all-zero viewing key is not a valid key");

export const createProgramSchema = z.object({
  name: z.string().min(3).max(80),
  slug: z.string().regex(/^[a-z0-9-]{3,50}$/, "slug: lowercase letters, numbers, dashes"),
  scope: z.array(z.object({ name: z.string().min(1), address: address.optional(), url: z.string().url().optional() })).min(1),
  rewardTiers: z.object({ CRITICAL: amount, HIGH: amount, MEDIUM: amount, LOW: amount }).strict(),
  allocatedBudget: amount,
  tokenAddress: tokenAddress.optional(),
});

export const activateProgramSchema = z.object({ fundingTxHash: txHash.optional() });

export const createReportSchema = z
  .object({
    title: z.string().min(5).max(140),
    severity: z.enum(SEVERITIES),
    pocSummary: z.string().min(20).max(20000),
    payoutMode: z.enum(REPORT_PAYOUT_MODES),
    recipientAddress: address.optional(),
    recipientInfoRaw: recipientInfoSchema.optional(),
    /** Signature by recipientAddress (EIP-191) when it differs from the signed-in reporter wallet */
    recipientSignature: z.string().regex(/^0x[a-fA-F0-9]{130}$/, "recipientSignature must be a 65-byte hex signature").optional(),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (v.payoutMode === "PUBLIC_ROUTING") {
      if (!v.recipientAddress) issue("recipientAddress", "PUBLIC_ROUTING requires recipientAddress");
      if (v.recipientInfoRaw) issue("recipientInfoRaw", "PUBLIC_ROUTING must not send recipientInfoRaw");
    } else {
      if (!v.recipientInfoRaw) issue("recipientInfoRaw", "SHIELDED_BALANCE requires recipientInfoRaw");
      if (v.recipientAddress) issue("recipientAddress", "SHIELDED_BALANCE must not collect a public recipient address");
    }
  });

export const triageActionSchema = z
  .object({
    action: z.enum(["START_TRIAGE", "EMBARGO", "RELEASE", "REJECT", "EARLY_RELEASE"]),
    releaseAt: z.string().datetime().optional(),
    reason: z.string().max(500).optional(),
    /** final severity set by SECURITY_LEAD on EMBARGO */
    severity: z.enum(SEVERITIES).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.action === "EMBARGO" && !v.releaseAt) ctx.addIssue({ code: "custom", path: ["releaseAt"], message: "EMBARGO requires releaseAt (ISO datetime)" });
    if (v.action === "EMBARGO" && !v.severity) ctx.addIssue({ code: "custom", path: ["severity"], message: "EMBARGO requires the final severity chosen by SECURITY_LEAD" });
    if (v.action === "EARLY_RELEASE" && (!v.reason || v.reason.trim().length < 5)) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "EARLY_RELEASE requires a reason (>= 5 chars)" });
    }
    if (v.severity && v.action !== "EMBARGO") ctx.addIssue({ code: "custom", path: ["severity"], message: "severity can only be set on EMBARGO" });
  });

const allocationInput = z
  .object({
    role: z.enum(["FINDER", "TRIAGER"]),
    amount,
    recipientAddress: address.optional(),
    recipientInfoRaw: recipientInfoSchema.optional(),
    /** EIP-191 signature by recipientAddress when it is neither the reporter nor the acting SECURITY_LEAD */
    recipientSignature: z.string().regex(/^0x[a-fA-F0-9]{130}$/, "recipientSignature must be a 65-byte hex signature").optional(),
  })
  .strict();

export const setAllocationsSchema = z.object({
  allocations: z.array(allocationInput).min(1).max(2),
});

export const createPayoutSchema = z.object({
  programId: z.string().min(1),
  reportIds: z.array(z.string().min(1)).min(1).max(100),
  mode: z.enum(PAYOUT_MODES),
  txCompletionTime: z.string().datetime().optional(),
});

export const auditSchema = z.object({ viewingKey: viewingKeySchema });

export const resolveItemSchema = z.object({
  itemId: z.string().min(1),
  outcome: z.enum(["FAILED", "COMPLETED"]),
  txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/, "txHash must be 0x + 64 hex").optional(),
  reason: z.string().min(5).max(500),
});
