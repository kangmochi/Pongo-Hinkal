// Dependency audit gate.
// Fails on any critical advisory, and on any high advisory that is NOT in the explicit,
// documented allowlist below. Allowlisted items are Prisma CLI/config build-time tooling
// advisory (effect ReDoS / deepmerge stack exhaustion) with no runtime request path; they
// stay tracked in docs/STAGE4-RETEST-FIXES.md until Prisma 8 (major) is adopted.
import { execFileSync } from "node:child_process";

const ALLOWED_HIGH = new Set(["prisma", "@prisma/config", "effect", "deepmerge-ts"]);
let raw = "";
try {
  raw = execFileSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
} catch (e) {
  raw = e.stdout?.toString?.() ?? "";
}
let data;
try {
  data = JSON.parse(raw);
} catch {
  console.error("audit-gate: could not parse npm audit output");
  process.exit(1);
}
const vulns = data.vulnerabilities ?? {};
const critical = [];
const blockedHigh = [];
const allowedHigh = [];
for (const [name, v] of Object.entries(vulns)) {
  if (v.severity === "critical") critical.push(name);
  else if (v.severity === "high") (ALLOWED_HIGH.has(name) ? allowedHigh : blockedHigh).push(name);
}
console.log(`audit-gate: critical=${critical.length} blockedHigh=${blockedHigh.length} allowedHigh=${allowedHigh.length} (${allowedHigh.join(", ") || "none"})`);
if (critical.length || blockedHigh.length) {
  console.error("audit-gate FAILED", { critical, blockedHigh });
  process.exit(1);
}
console.log("audit-gate OK");
