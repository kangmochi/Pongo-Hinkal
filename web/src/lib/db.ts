import { PrismaClient } from "@prisma/client";
import { assertDurableDatabaseUrl, isProductionMode } from "./env";

/**
 * Production (Vercel/serverless) or SDK mode MUST use a durable external database (PostgreSQL).
 * There is no /tmp SQLite fallback anymore: a missing or file: DATABASE_URL fails fast
 * instead of silently running on per-instance ephemeral storage.
 */
function resolveDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required (see .env.example)");
  const isVercel = !!process.env.VERCEL;
  const isSdk = process.env.HINKAL_ADAPTER === "sdk";
  if (isVercel || isProductionMode() || isSdk) {
    return assertDurableDatabaseUrl(url);
  }
  return url;
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: { db: { url: resolveDatabaseUrl() } },
    transactionOptions: { maxWait: 10_000, timeout: 25_000 },
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
