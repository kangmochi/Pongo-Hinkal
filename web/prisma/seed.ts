import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const U = 10n ** 18n;
const USDT = "0x55d398326f99059fF775485246999027B3197955";
const addr = (n: number) => "0x" + String(n).padStart(40, "0");

// 2 showcase listings so the directory feels alive (blueprint Goal 2)
const programs = [
  {
    name: "CoinSwap DEX",
    slug: "coinswap-dex",
    ownerWallet: addr(1001),
    scopeJson: JSON.stringify([
      { name: "CoinSwap Router", address: addr(2001) },
      { name: "CoinSwap Vault", address: addr(2002) },
    ]),
    rewardTiersJson: JSON.stringify({ CRITICAL: (5000n * U).toString(), HIGH: (2000n * U).toString(), MEDIUM: (500n * U).toString(), LOW: (100n * U).toString() }),
    allocatedBudget: (25000n * U).toString(),
    tokenAddress: USDT,
    // Seeded programs start PENDING_FUNDING: no funding tx has been verified yet (audit F-07 retest).
    // Local demos activate them explicitly in prisma/demo-data.ts; production requires a real activation.
    status: "PENDING_FUNDING",
    fundingTxHash: null as string | null,
  },
  {
    name: "Aurora Lending",
    slug: "aurora-lending",
    ownerWallet: addr(1002),
    scopeJson: JSON.stringify([{ name: "Aurora Pool", address: addr(2003) }]),
    rewardTiersJson: JSON.stringify({ CRITICAL: (10000n * U).toString(), HIGH: (4000n * U).toString(), MEDIUM: (1000n * U).toString(), LOW: (250n * U).toString() }),
    allocatedBudget: (40000n * U).toString(),
    tokenAddress: USDT,
    status: "PENDING_FUNDING",
    fundingTxHash: null as string | null,
  },
];

async function main() {
  for (const p of programs) {
    await prisma.program.upsert({ where: { slug: p.slug }, create: p, update: {} });
    console.log("seeded program", p.slug);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
