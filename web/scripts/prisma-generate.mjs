import { execFileSync } from "node:child_process";

const url = process.env.DATABASE_URL ?? "";
const usePostgres =
  url.startsWith("postgres://") ||
  url.startsWith("postgresql://") ||
  Boolean(process.env.VERCEL);

const schema = usePostgres
  ? "prisma/schema.postgres.prisma"
  : "prisma/schema.prisma";

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
execFileSync(npx, ["prisma", "generate", "--schema", schema], {
  stdio: "inherit",
});
