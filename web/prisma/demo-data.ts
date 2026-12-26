import "dotenv/config";
import { PrismaClient } from "@prisma/client";

/** Showcase reports + 1 completed payout so the UI looks alive. Idempotent: returns early once reports exist. */
const prisma = new PrismaClient();
const U = 10n ** 18n;
const INFO =
  "0x" +
  "ab".repeat(32) +
  ",14847369783492892467297983767730553951791464737637759207378058580115432820957,13132125066896414938316284181053821534187897586305174797637313629970650026612,20146238087643491460632078134466494409649274206235892056339027903884813138818,0x" +
  "cd".repeat(32);

const addr = (n: number) => "0x" + String(n).padStart(40, "0");

async function main() {
  const coin = await prisma.program.findUniqueOrThrow({ where: { slug: "coinswap-dex" } });
  const aurora = await prisma.program.findUniqueOrThrow({ where: { slug: "aurora-lending" } });

  for (const p of [coin, aurora]) {
    const existing = await prisma.report.count({ where: { programId: p.id } });
    if (existing > 0) {
      console.log("skip: reports already exist");
      return;
    }
  }

  const now = Date.now();
  const reports: {
    programId: string;
    title: string;
    severity: string;
    pocSummary: string;
    payoutMode: string;
    recipientAddress: string;
    recipientInfoRaw?: string | null;
    status: string;
    releaseAt?: Date | null;
  }[] = [
    {
      programId: coin.id,
      title: "Reentrancy in withdraw() drains vault",
      severity: "CRITICAL",
      pocSummary:
        "1. Attacker deploys a contract whose fallback calls withdraw() again.\n2. Deposit 1 USDT, call withdraw().\n3. Vault updates state after the transfer -> balance drained 2x in a single tx.",
      payoutMode: "SHIELDED_BALANCE",
      recipientAddress: addr(501),
      recipientInfoRaw: INFO,
      status: "READY",
      releaseAt: new Date(now - 3600_000),
    },
    {
      programId: coin.id,
      title: "Price manipulation in getAmountOut()",
      severity: "HIGH",
      pocSummary: "A flash-swap reserve imbalance makes getAmountOut() return a zero price before reserves are updated.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: addr(502),
      status: "EMBARGOED",
      releaseAt: new Date(now + 36 * 3600_000),
    },
    {
      programId: coin.id,
      title: "Missing slippage check on swapExactETHForTokens",
      severity: "MEDIUM",
      pocSummary: "amountOutMin is not validated when path length > 2, so a sandwich attack is feasible.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: addr(503),
      status: "PAID",
      releaseAt: new Date(now - 72 * 3600_000),
    },
    {
      programId: coin.id,
      title: "Front-running on the router multicall",
      severity: "HIGH",
      pocSummary: "No default deadline; a transaction can be held and executed after the price moves.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: addr(504),
      status: "SUBMITTED",
    },
    {
      programId: aurora.id,
      title: "Oracle stale-price check missing",
      severity: "CRITICAL",
      pocSummary: "The Chainlink heartbeat is not checked; a stale price is used for liquidation so healthy positions can be liquidated.",
      payoutMode: "SHIELDED_BALANCE",
      recipientAddress: addr(505),
      recipientInfoRaw: INFO,
      status: "EMBARGOED",
      releaseAt: new Date(now + 18 * 3600_000),
    },
    {
      programId: aurora.id,
      title: "Rounding error in interest accrual",
      severity: "MEDIUM",
      pocSummary: "Repeated round-downs let a borrower pay zero interest on a small recurring loan.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: addr(506),
      status: "TRIAGING",
    },
    {
      programId: aurora.id,
      title: "Reentrancy on liquidation callbacks",
      severity: "HIGH",
      pocSummary: "Liquidation calls the receiver hook before removing collateral from storage.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: addr(507),
      status: "READY",
      releaseAt: new Date(now - 1800_000),
    },
    {
      programId: aurora.id,
      title: "Griefing via donation to an empty reserve",
      severity: "LOW",
      pocSummary: "Donating 1 wei to an empty reserve makes share-price rounding revert for the first depositor.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: addr(508),
      status: "SUBMITTED",
    },
  ];

  const created: Record<string, string> = {};
  for (const r of reports) {
    const rec = await prisma.report.create({ data: r });
    created[r.title] = rec.id;
  }

  // Completed payout for the PAID report (Mode A batch, 1 recipient)
  const paidId = created["Missing slippage check on swapExactETHForTokens"];
  const payout = await prisma.payout.create({
    data: {
      programId: coin.id,
      reportIdsJson: JSON.stringify([paidId]),
      recipientsJson: JSON.stringify([{ reportId: paidId, address: addr(503), amount: (500n * U).toString() }]),
      totalAmount: (500n * U).toString(),
      tokenAddress: coin.tokenAddress,
      chainId: 56,
      mode: "PRIVATE_SEND_BATCH",
      depositTxHash: "0x" + "11".repeat(32),
      scheduleId: "demo-schedule-" + Date.now(),
      txHash: "0x" + "22".repeat(32),
      status: "COMPLETED",
    },
  });
  await prisma.report.update({ where: { id: paidId }, data: { payoutId: payout.id } });

  // Sample approval log for the first EMBARGOED report
  const embId = created["Price manipulation in getAmountOut()"];
  for (const [i, action] of ["START_TRIAGE", "EMBARGO"].entries()) {
    await prisma.approvalLog.create({
      data: { entityId: embId, actorRole: "SECURITY_LEAD", actorAddress: addr(9001), action, timestamp: new Date(now - (2 - i) * 3600_000) },
    });
  }
  console.log("demo data created:", Object.keys(created).length, "reports + 1 completed payout");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
