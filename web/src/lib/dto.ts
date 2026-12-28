/**
 * Public/private DTOs. Prisma entities are NEVER returned directly from routes.
 * Public DTOs omit PoC text, recipient fields, per-recipient amounts, scheduleId,
 * and any metadata of embargoed reports.
 */
type ProgramLike = {
  id: string;
  name: string;
  slug: string;
  ownerWallet: string;
  scopeJson: string;
  rewardTiersJson: string;
  allocatedBudget: string;
  tokenAddress: string;
  chainId: number;
  status: string;
  fundingTxHash?: string | null;
  createdAt: Date;
  reports?: unknown;
  _count?: { reports: number };
};

export function publicProgram(p: ProgramLike) {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    ownerWallet: p.ownerWallet,
    scope: JSON.parse(p.scopeJson),
    rewardTiers: JSON.parse(p.rewardTiersJson),
    allocatedBudget: p.allocatedBudget,
    tokenAddress: p.tokenAddress,
    chainId: p.chainId,
    status: p.status,
    createdAt: p.createdAt,
    reportCount: p._count?.reports ?? (Array.isArray(p.reports) ? p.reports.length : 0),
  };
}

type ReportLike = {
  id: string;
  programId: string;
  title: string;
  severity: string;
  status: string;
  payoutMode: string;
  pocSummary?: string;
  reporterAddress?: string;
  recipientAddress?: string | null;
  recipientInfoRaw?: string | null;
  releaseAt?: Date | null;
  payoutId?: string | null;
  createdAt: Date;
};

/** Only explicitly settled/published reports expose title & severity publicly (P-04 default-deny). */
export function isPublicReportPublished(status: string): boolean {
  return status === "PAID";
}

/** Minimal public view (default-deny). Pre-settlement reports reveal nothing beyond id + status. */
export function publicReport(r: ReportLike) {
  if (!isPublicReportPublished(r.status)) {
    return {
      id: r.id,
      programId: r.programId,
      status: r.status,
      confidential: true,
      ...(r.status === "EMBARGOED" ? { embargoed: true } : {}),
    };
  }
  return {
    id: r.id,
    programId: r.programId,
    title: r.title,
    severity: r.severity,
    status: r.status,
    payoutMode: r.payoutMode,
    payoutId: r.payoutId ?? null,
    createdAt: r.createdAt,
  };
}

export function privateReport(r: ReportLike & { embargo?: unknown; allocations?: unknown; approvalLogs?: unknown }) {
  return {
    id: r.id,
    programId: r.programId,
    reporterAddress: r.reporterAddress,
    title: r.title,
    severity: r.severity,
    status: r.status,
    payoutMode: r.payoutMode,
    pocSummary: r.pocSummary,
    recipientAddress: r.recipientAddress ?? null,
    recipientInfoRaw: r.recipientInfoRaw ?? null,
    releaseAt: r.releaseAt ?? null,
    payoutId: r.payoutId ?? null,
    createdAt: r.createdAt,
    ...(r.embargo ? { embargo: r.embargo } : {}),
    ...(r.allocations ? { allocations: r.allocations } : {}),
    ...(r.approvalLogs ? { approvalLogs: r.approvalLogs } : {}),
  };
}

type PayoutLike = {
  id: string;
  programId: string;
  mode: string;
  status: string;
  totalAmount: string;
  tokenAddress: string;
  chainId: number;
  depositTxHash?: string | null;
  txHash?: string | null;
  createdAt: Date;
};

/** No recipientsJson, no scheduleId, no per-recipient amounts. */
export function publicPayout(p: PayoutLike) {
  return {
    id: p.id,
    programId: p.programId,
    mode: p.mode,
    status: p.status,
    totalAmount: p.totalAmount,
    tokenAddress: p.tokenAddress,
    chainId: p.chainId,
    depositTxHash: p.depositTxHash ?? null,
    txHash: p.txHash ?? null,
    createdAt: p.createdAt,
  };
}

export function privatePayout(p: any) {
  return {
    ...publicPayout(p),
    scheduleId: p.scheduleId ?? null,
    dispatchState: p.dispatchState ?? "PENDING",
    txCompletionTime: p.txCompletionTime ?? null,
    items: (p.items ?? []).map((i: any) => ({
      id: i.id,
      allocationId: i.allocationId,
      recipientAddress: i.recipientAddress ?? null,
      recipientInfoRaw: i.recipientInfoRaw ?? null,
      amount: i.amount,
      status: i.status,
      txHash: i.txHash ?? null,
    })),
  };
}
