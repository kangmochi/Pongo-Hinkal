import "dotenv/config";
import { PrismaClient } from "@prisma/client";

/** Data demo (showcase reports + 1 payout selesai) supaya UI terlihat hidup. Idempotent: skip kalau report program sudah ada. */
const prisma = new PrismaClient();
const U = 10n ** 18n;
const INFO = "0x" + "ab".repeat(32) + ",14847369783492892467297983767730553951791464737637759207378058580115432820957,13132125066896414938316284181053821534187897586305174797637313629970650026612,20146238087643491460632078134466494409649274206235892056339027903884813138818,0x" + "cd".repeat(32);

const addr = (n: number) => "0x" + String(n).padStart(40, "0");

async function main() {
  const kopi = await prisma.program.findUniqueOrThrow({ where: { slug: "kopiswap-dex" } });
  const aurora = await prisma.program.findUniqueOrThrow({ where: { slug: "aurora-lending" } });

  for (const p of [kopi, aurora]) {
    const existing = await prisma.report.count({ where: { programId: p.id } });
    if (existing > 0) {
      console.log("skip", p.slug, "sudah punya", existing, "report");
      continue;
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
      programId: kopi.id,
      title: "Reentrancy in withdraw() drains vault",
      severity: "CRITICAL",
      pocSummary: "1. Attacker deploy contract dengan fallback yang memanggil withdraw() lagi.\n2. Deposit 1 USDT, panggil withdraw().\n3. Vault update state setelah transfer → saldo ter-drain 2x dalam 1 tx.",
      payoutMode: "SHIELDED_BALANCE",
      recipientAddress: addr(501),
      recipientInfoRaw: INFO,
      status: "READY",
      releaseAt: new Date(now - 3600_000),
    },
    {
      programId: kopi.id,
      title: "Price manipulation in getAmountOut()",
      severity: "HIGH",
      pocSummary: "Flash-swap reserve imbalance membuat getAmountOut() mengembalikan harga 0 sebelum update reserve.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: addr(502),
      status: "EMBARGOED",
      releaseAt: new Date(now + 36 * 3600_000),
    },
    {
      programId: kopi.id,
      title: "Missing slippage check on swapExactETHForTokens",
      severity: "MEDIUM",
      pocSummary: "amountOutMin tidak divalidasi ketika path length > 2 sehingga sandwich attack feasible.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: addr(503),
      status: "PAID",
      releaseAt: new Date(now - 72 * 3600_000),
    },
    {
      programId: kopi.id,
      title: "Front-running pada router multicall",
      severity: "HIGH",
      pocSummary: "Tidak ada deadline default; tx bisa ditahan dan dieksekusi setelah harga berubah.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: addr(504),
      status: "SUBMITTED",
    },
    {
      programId: aurora.id,
      title: "Oracle stale-price check missing",
      severity: "CRITICAL",
      pocSummary: "Chainlink heartbeat tidak dicek; harga basi dipakai untuk liquidation sehingga posisi sehat bisa dilikuidasi.",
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
      pocSummary: "Pembulatan ke bawah berulang membuat borrower membayar bunga 0 untuk pinjaman kecil berulang.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: addr(506),
      status: "TRIAGING",
    },
    {
      programId: aurora.id,
      title: "Reentrancy on liquidation callbacks",
      severity: "HIGH",
      pocSummary: "Liquidation memanggil receiver hook sebelum menghapus collateral dari storage.",
      payoutMode: "PUBLIC_ROUTING",
      recipientAddress: addr(507),
      status: "READY",
      releaseAt: new Date(now - 1800_000),
    },
    {
      programId: aurora.id,
      title: "Griefing via donation to empty reserve",
      severity: "LOW",
      pocSummary: "Donasi 1 wei ke reserve kosong membuat share price rounding revert untuk depositor pertama.",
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

  // Payout selesai untuk report PAID (Mode A batch 1 penerima)
  const paidId = created["Missing slippage check on swapExactETHForTokens"];
  const payout = await prisma.payout.create({
    data: {
      programId: kopi.id,
      reportIdsJson: JSON.stringify([paidId]),
      recipientsJson: JSON.stringify([{ reportId: paidId, address: addr(503), amount: (500n * U).toString() }]),
      totalAmount: (500n * U).toString(),
      tokenAddress: kopi.tokenAddress,
      chainId: 56,
      mode: "PRIVATE_SEND_BATCH",
      depositTxHash: "0x" + "11".repeat(32),
      scheduleId: "demo-schedule-" + Date.now(),
      txHash: "0x" + "22".repeat(32),
      status: "COMPLETED",
    },
  });
  await prisma.report.update({ where: { id: paidId }, data: { payoutId: payout.id } });

  // Approval log contoh untuk report EMBARGOED pertama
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
