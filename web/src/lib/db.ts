import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

function resolveDatabaseUrl(): string | undefined {
  const configured = process.env.DATABASE_URL;
  if (!process.env.VERCEL) return configured;
  if (configured && !configured.startsWith("file:")) return configured;

  const targetPath = "/tmp/pongo.db";
  if (!fs.existsSync(targetPath)) {
    const seedPath = path.join(process.cwd(), "prisma", "demo-seed.db");
    if (fs.existsSync(seedPath)) {
      fs.copyFileSync(seedPath, targetPath);
    }
  }
  return `file:${targetPath}`;
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const databaseUrl = resolveDatabaseUrl();
export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient(
    databaseUrl ? { datasources: { db: { url: databaseUrl } } } : undefined,
  );

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
