import { PrismaClient } from "@prisma/client";
import { isProductionMode } from "./env";

/**
 * Production (Vercel/serverless) MUST use a durable external database (PostgreSQL).
 * There is no /tmp SQLite fallback anymore: a missing or file: DATABASE_URL fails fast
 * instead of silently running on per-instance ephemeral storage.
 */
function resolveDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required (see .env.example)");
  const isVercel = !!process.env.VERCEL;
  if (isVercel && url.startsWith("file:")) {
    throw new Error("Vercel deployments require a durable external DATABASE_URL (PostgreSQL); file: SQLite is not supported");
  }
  if (isProductionMode() && url.startsWith("file:")) {
    throw new Error("Production requires a durable external DATABASE_URL (PostgreSQL); file: SQLite is refused");
  }
  return url;
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ datasources: { db: { url: resolveDatabaseUrl() } } });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
