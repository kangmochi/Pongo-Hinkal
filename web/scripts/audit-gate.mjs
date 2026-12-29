// Dependency audit gate (fail-closed).
// Fails on: unparseable output, npm audit error, any critical advisory, or any high advisory
// whose package AND advisory set is not explicitly allowlisted below. Allowlisted advisories are:
// 1. Prisma CLI/config build-time tooling only (effect ReDoS, deepmerge-ts stack exhaustion) with no
//    runtime request path; tracked in docs/STAGE4-RETEST-FIXES.md for the Prisma 8 upgrade.
// 2. node-forge X.509 certificate / forge.http advisories pulled transitively by @hinkal/common@0.4.2
//    (upgrading requires downgrading @hinkal/common to 0.3.6); Pongo never invokes node-forge X.509 or
//    forge.http verification paths.
import { execFileSync } from "node:child_process";

const ALLOWED_HIGH_PACKAGES = new Set([
  "prisma",
  "@prisma/config",
  "effect",
  "deepmerge-ts",
  "node-forge",
  "@hinkal/common",
]);
// Advisory IDs explicitly accepted (package -> allowed advisory URLs). A NEW high advisory on an allowlisted package still fails.
const ALLOWED_ADVISORIES = {
  prisma: new Set(),
  "@prisma/config": new Set(),
  effect: new Set(["https://github.com/advisories/GHSA-7589-6fvf-x4pw"]),
  "deepmerge-ts": new Set(["https://github.com/advisories/GHSA-m2x4-4p6v-9x3v"]),
  "node-forge": new Set([
    "https://github.com/advisories/GHSA-4f24-j528-49r3",
    "https://github.com/advisories/GHSA-8vcw-c7rf-mfwq",
    "https://github.com/advisories/GHSA-j9p8-jr9h-jf4f",
    "https://github.com/advisories/GHSA-9qhm-wq3j-j774",
  ]),
  "@hinkal/common": new Set(),
};
let raw = "";
try {
  raw = execFileSync(
    process.platform === "win32" ? "npm.cmd" : "npm",
    ["audit", "--omit=dev", "--json"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, shell: process.platform === "win32" },
  );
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
if (data.error || typeof data.vulnerabilities !== "object" || data.vulnerabilities === null) {
  console.error("audit-gate: npm audit returned an error or no vulnerabilities map", data.error ?? "");
  process.exit(1);
}
const vulns = data.vulnerabilities;
const critical = [];
const blockedHigh = [];
const allowedHigh = [];
for (const [name, v] of Object.entries(vulns)) {
  if (v.severity === "critical") {
    critical.push(name);
    continue;
  }
  if (v.severity !== "high") continue;
  // high is allowed only when the package is allowlisted AND every high/critical advisory source in its `via` list is also allowlisted by package
  const viaAdvisories = (v.via ?? []).filter((x) => typeof x === "object");
  const viaPackages = (v.via ?? []).filter((x) => typeof x === "string");
  const highViaPackages = viaPackages.filter((p) => {
    const sev = vulns[p]?.severity;
    return sev === "high" || sev === "critical" || !sev;
  });
  const allViaAllowlisted = highViaPackages.every((p) => ALLOWED_HIGH_PACKAGES.has(p));
  const allowedForPkg = ALLOWED_ADVISORIES[name];
  // Every direct advisory URL must be explicitly listed; an empty allowlist means no new advisory is accepted.
  const onlyHighAdvisories = !!allowedForPkg && viaAdvisories.every((a) => allowedForPkg.has(a.url));
  if (ALLOWED_HIGH_PACKAGES.has(name) && allViaAllowlisted && onlyHighAdvisories) allowedHigh.push(name);
  else blockedHigh.push(name);
}
console.log(`audit-gate: critical=${critical.length} blockedHigh=${blockedHigh.length} allowedHigh=${allowedHigh.length} (${allowedHigh.join(", ") || "none"})`);
if (critical.length || blockedHigh.length) {
  console.error("audit-gate FAILED", { critical, blockedHigh });
  process.exit(1);
}
console.log("audit-gate OK");
