import "dotenv/config";
import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";

/** Showcase reports (with Finder/Triager split example) + 1 completed payout. Idempotent. */
const prisma = new PrismaClient();
const U = 10n ** 18n;
const INFO =
  "0x" +
  "ab".repeat(32) +
  ",14847369783492892467297983767730553951791464737637759207378058580115432820957,13132125066896414938316284181053821534187897586305174797637313629970650026612,20146238087643491460632078134466494409649274206235892056339027903884813138818,0x" +
  "cd".repeat(32);

const addr = (n: number) => "0x" + String(n).padStart(40, "0");

function chainHash(prevHash: string | null, e: { entityId: string; actorRole: string; actorAddress: string | null; action: string }, iso: string): string {
  return createHash("sha256").update([prevHash ?? "GENESIS", e.entityId, e.actorRole, e.actorAddress ?? "", e.action, iso].join("|")).digest("hex");
}

async function main() {
  // Never run the demo seeder against production data (it activates showcase programs with a demo hash).
  if ((process.env.PONGO_MODE === "production" || process.env.VERCEL) && process.env.ALLOW_DEMO_SEED !== "1") {
    throw new Error("demo-data.ts refuses to run in production/Vercel; set ALLOW_DEMO_SEED=1 only for an intentional showcase deployment");
  }
  const coin = await prisma.program.findUniqueOrThrow({ where: { slug: "coinswap-dex" } });
  const aurora = await prisma.program.findUniqueOrThrow({ where: { slug: "aurora-lending" } });

  for (const p of [coin, aurora]) {
    // Local demo only: mark showcase programs ACTIVE with a clearly-labelled demo funding hash so the seeded
    // UI has listings. Production activation must go through POST /api/programs/[id]/activate with a verified tx.
    if (p.status !== "ACTIVE") {
      // unique demo funding hash per program (Program.fundingTxHash is unique)
      const demoHash = "0x" + createHash("sha256").update(`demo-funding:${p.slug}`).digest("hex");
      await prisma.program.update({
        where: { id: p.id },
        data: { status: "ACTIVE", activatedAt: new Date(), fundingTxHash: demoHash },
      });
    }
    const existing = await prisma.report.count({ where: { programId: p.id } });
    if (existing > 0) {
      console.log("skip: reports already exist");
      return;
    }
  }

  const coinTiers = JSON.parse(coin.rewardTiersJson) as Record<string, string>;
  const auroraTiers = JSON.parse(aurora.rewardTiersJson) as Record<string, string>;
  const now = Date.now();

  type DemoReport = {
    programId: string;
    reporterAddress: string;
    title: string;
    severity: string;
    pocSummary: string;
    payoutMode: "PUBLIC_ROUTING" | "SHIELDED_BALANCE";
    recipientAddress?: string;
    recipientInfoRaw?: string;
    status: string;
    releaseAt?: Date;
    tiers: Record<string, string>;
    split?: { triagerAddress: string; triagerBps: number };
  };

  const reports: DemoReport[] = [
    {
      programId: coin.id, reporterAddress: addr(601), tiers: coinTiers, severity: "CRITICAL", status: "READY", releaseAt: new Date(now - 3600_000),
      title: "Reentrancy in withdraw() drains vault", payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO,
      pocSummary: "1. Attacker deploys a contract whose fallback calls withdraw() again.\n2. Deposit 1 USDT, call withdraw().\n3. Vault updates state after the transfer -> balance drained 2x in a single tx.",
    },
    {
      programId: coin.id, reporterAddress: addr(602), tiers: coinTiers, severity: "HIGH", status: "EMBARGOED", releaseAt: new Date(now + 36 * 3600_000),
      title: "Price manipulation in getAmountOut()", payoutMode: "PUBLIC_ROUTING", recipientAddress: addr(502),
      pocSummary: "A flash-swap reserve imbalance makes getAmountOut() return a zero price before reserves are updated.",
    },
    {
      programId: coin.id, reporterAddress: addr(603), tiers: coinTiers, severity: "MEDIUM", status: "PAID", releaseAt: new Date(now - 72 * 3600_000),
      title: "Missing slippage check on swapExactETHForTokens", payoutMode: "PUBLIC_ROUTING", recipientAddress: addr(503),
      pocSummary: "amountOutMin is not validated when path length > 2, so a sandwich attack is feasible.",
    },
    {
      programId: coin.id, reporterAddress: addr(604), tiers: coinTiers, severity: "HIGH", status: "SUBMITTED",
      title: "Front-running on the router multicall", payoutMode: "PUBLIC_ROUTING", recipientAddress: addr(504),
      pocSummary: "No default deadline; a transaction can be held and executed after the price moves.",
    },
    {
      programId: aurora.id, reporterAddress: addr(605), tiers: auroraTiers, severity: "CRITICAL", status: "EMBARGOED", releaseAt: new Date(now + 18 * 3600_000),
      title: "Oracle stale-price check missing", payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO,
      pocSummary: "The Chainlink heartbeat is not checked; a stale price is used for liquidation so healthy positions can be liquidated.",
    },
    {
      programId: aurora.id, reporterAddress: addr(606), tiers: auroraTiers, severity: "MEDIUM", status: "TRIAGING",
      title: "Rounding error in interest accrual", payoutMode: "PUBLIC_ROUTING", recipientAddress: addr(506),
      pocSummary: "Repeated round-downs let a borrower pay zero interest on a small recurring loan.",
    },
    {
      programId: aurora.id, reporterAddress: addr(607), tiers: auroraTiers, severity: "HIGH", status: "READY", releaseAt: new Date(now - 1800_000),
      title: "Reentrancy on liquidation callbacks", payoutMode: "PUBLIC_ROUTING", recipientAddress: addr(507),
      pocSummary: "Liquidation calls the receiver hook before removing collateral from storage.",
      split: { triagerAddress: addr(707), triagerBps: 2000 },
    },
    {
      programId: aurora.id, reporterAddress: addr(608), tiers: auroraTiers, severity: "LOW", status: "SUBMITTED",
      title: "Griefing via donation to an empty reserve", payoutMode: "PUBLIC_ROUTING", recipientAddress: addr(508),
      pocSummary: "Donating 1 wei to an empty reserve makes share-price rounding revert for the first depositor.",
    },
  ];

  const created: Record<string, { id: string; tier: bigint }> = {};
  for (const r of reports) {
    const tier = BigInt(r.tiers[r.severity]);
    const rec = await prisma.report.create({
      data: {
        programId: r.programId,
        reporterAddress: r.reporterAddress,
        title: r.title,
        severity: r.severity,
        pocSummary: r.pocSummary,
        payoutMode: r.payoutMode,
        recipientAddress: r.recipientAddress ?? null,
        recipientInfoRaw: r.recipientInfoRaw ?? null,
        status: r.status,
        releaseAt: r.releaseAt ?? null,
      },
    });
    if (r.split) {
      const tri = (tier * BigInt(r.split.triagerBps)) / 10000n;
      await prisma.rewardAllocation.createMany({
        data: [
          { reportId: rec.id, role: "FINDER", amount: (tier - tri).toString(), recipientAddress: r.recipientAddress ?? null },
          { reportId: rec.id, role: "TRIAGER", amount: tri.toString(), recipientAddress: r.split.triagerAddress },
        ],
      });
    } else {
      await prisma.rewardAllocation.create({
        data: {
          reportId: rec.id,
          role: "FINDER",
          amount: tier.toString(),
          recipientAddress: r.recipientAddress ?? null,
          recipientInfoRaw: r.recipientInfoRaw ?? null,
        },
      });
    }
    created[r.title] = { id: rec.id, tier };
  }

  // Completed payout for the PAID report (Mode A, 1 allocation completed)
  const paid = created["Missing slippage check on swapExactETHForTokens"];
  const alloc = await prisma.rewardAllocation.findFirstOrThrow({ where: { reportId: paid.id } });
  const payout = await prisma.payout.create({
    data: {
      programId: coin.id,
      reportIdsJson: JSON.stringify([paid.id]),
      totalAmount: alloc.amount,
      tokenAddress: coin.tokenAddress,
      chainId: 56,
      mode: "PRIVATE_SEND_BATCH",
      depositTxHash: "0x" + "11".repeat(32),
      scheduleId: "demo-schedule-" + Date.now(),
      txHash: "0x" + "22".repeat(32),
      status: "COMPLETED",
      items: {
        create: [{ allocationId: alloc.id, activeKey: alloc.id, legIndex: 0, recipientAddress: alloc.recipientAddress, amount: alloc.amount, status: "COMPLETED", txHash: "0x" + "22".repeat(32) }],
      },
    },
  });
  await prisma.report.update({ where: { id: paid.id }, data: { payoutId: payout.id } });

  // Hash-chained approval log for the first EMBARGOED report
  const embId = created["Price manipulation in getAmountOut()"].id;
  let prevHash: string | null = null;
  for (const action of ["REPORT_SUBMITTED", "START_TRIAGE", "EMBARGO"]) {
    const timestamp = new Date(now - 3600_000);
    const entry = { entityId: embId, actorRole: action === "REPORT_SUBMITTED" ? "USER" : "SECURITY_LEAD", actorAddress: action === "REPORT_SUBMITTED" ? addr(602) : addr(9001), action };
    const hash = chainHash(prevHash, entry, timestamp.toISOString());
    await prisma.approvalLog.create({ data: { ...entry, timestamp, prevHash, hash } });
    prevHash = hash;
  }
  console.log("demo data created:", Object.keys(created).length, "reports + 1 completed payout");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
