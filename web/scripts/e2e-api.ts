/**
 * E2E API check - run against a live Pongo server.
 * Usage: BASE_URL=http://127.0.0.1:3100 npx tsx scripts/e2e-api.ts
 */
const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";
const U = 10n ** 18n;
const ADDR = (n: number) => "0x" + String(n).padStart(40, "0");
const INFO = "0x" + "ab".repeat(32) + ",1,2,3,4,0x" + "cd".repeat(32);

let pass = 0;
function ok(cond: boolean, label: string, extra?: unknown) {
  if (!cond) {
    console.error(`FAIL  ${label}`, extra ?? "");
    process.exitCode = 1;
    throw new Error(`assertion failed: ${label}`);
  }
  pass++;
  console.log(`PASS  ${label}`);
}

async function api(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

const LEAD = { "x-actor-role": "SECURITY_LEAD", "x-actor-address": ADDR(9001) };
const FIN = { "x-actor-role": "FINANCE", "x-actor-address": ADDR(9002) };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function triage(id: string, body: unknown, headers: Record<string, string>) {
  return api("PATCH", `/api/reports/${id}/triage`, body, headers);
}

async function main() {
  const slug = `e2e-${Date.now()}`;
  const h = await api("GET", "/api/health");
  ok(h.status === 200 && h.json.hinkalAdapter === "mock", "health: adapter mock", h.json);

  // ---- program ----
  const cp = await api("POST", "/api/programs", {
    name: "E2E Protocol",
    slug,
    ownerWallet: ADDR(1),
    scope: [{ name: "E2E Pool", address: ADDR(2) }],
    rewardTiers: { CRITICAL: (500n * U).toString(), HIGH: (200n * U).toString(), MEDIUM: (50n * U).toString(), LOW: (10n * U).toString() },
    allocatedBudget: (400n * U).toString(),
  });
  ok(cp.status === 201 && cp.json.program.id, "create program 201", cp.json);
  const programId = cp.json.program.id;
  const dup = await api("POST", "/api/programs", {
    name: "Dup", slug, ownerWallet: ADDR(1), scope: [{ name: "x" }],
    rewardTiers: { CRITICAL: "1", HIGH: "1", MEDIUM: "1", LOW: "1" }, allocatedBudget: "100",
  });
  ok(dup.status === 409 && dup.json.code === "SLUG_TAKEN", "duplicate slug → 409", dup.json);
  const lp = await api("GET", "/api/programs");
  ok(lp.status === 200 && lp.json.programs.some((p: any) => p.id === programId && p.reportCount === 0), "list programs includes new one");

  // ---- reports ----
  const submit = (payload: Record<string, unknown>) =>
    api("POST", `/api/programs/${programId}/reports`, {
      title: "Reentrancy in withdraw()",
      pocSummary: "Full reproduction steps are written here, at least 20 characters long.",
      recipientAddress: ADDR(50),
      ...payload,
    });

  const badReport = await api("POST", `/api/programs/${programId}/reports`, { title: "x", severity: "HIGH", pocSummary: "short", payoutMode: "PUBLIC_ROUTING", recipientAddress: "0x123" },);
  ok(badReport.status === 400 && badReport.json.code === "VALIDATION_ERROR", "bad report body → 400 VALIDATION_ERROR", badReport.json);

  const badModeB = await submit({ severity: "HIGH", payoutMode: "SHIELDED_BALANCE" });
  ok(badModeB.status === 400 && /recipientInfoRaw/.test(badModeB.json.error), "SHIELDED_BALANCE without recipientInfoRaw → 400", badModeB.json);

  const r1 = (await submit({ severity: "HIGH", payoutMode: "PUBLIC_ROUTING" })).json.report;
  const r2 = (await submit({ severity: "LOW", payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO })).json.report;
  const rPublicB = (await submit({ severity: "MEDIUM", payoutMode: "PUBLIC_ROUTING", recipientAddress: ADDR(51) })).json.report;
  ok(r1.status === "SUBMITTED" && r2.recipientInfoRaw === INFO, "submit reports (A + B raw recipientInfo kept as-is)");

  // ---- triage report 1: normal flow with embargo ----
  ok((await triage(r1.id, { action: "START_TRIAGE" }, {})).status === 403, "triage without role header → 403");
  ok((await triage(r1.id, { action: "START_TRIAGE" }, FIN)).status === 403, "FINANCE START_TRIAGE → 403");
  ok((await triage(r1.id, { action: "START_TRIAGE" }, LEAD)).json.report.status === "TRIAGING", "SECURITY_LEAD START_TRIAGE → TRIAGING");
  ok((await triage(r1.id, { action: "EMBARGO" }, LEAD)).json.code === "VALIDATION_ERROR", "EMBARGO without releaseAt → 400");
  const rel1 = new Date(Date.now() + 2000).toISOString();
  ok((await triage(r1.id, { action: "EMBARGO", releaseAt: rel1 }, LEAD)).json.report.status === "EMBARGOED", "EMBARGO with releaseAt → EMBARGOED");
  ok((await triage(r1.id, { action: "RELEASE" }, LEAD)).json.code === "EMBARGO_NOT_OVER", "RELEASE sebelum releaseAt → 409 EMBARGO_NOT_OVER");
  await sleep(2300);
  const rel1res = await triage(r1.id, { action: "RELEASE" }, LEAD);
  ok(rel1res.json.report.status === "READY" && rel1res.json.report.embargo.payable === true, "after releaseAt passes → READY & payable");

  // ---- triage report 2: early release requires FINANCE + reason ----
  await triage(r2.id, { action: "START_TRIAGE" }, LEAD);
  await triage(r2.id, { action: "EMBARGO", releaseAt: new Date(Date.now() + 3600_000).toISOString() }, LEAD);
  ok((await triage(r2.id, { action: "EARLY_RELEASE", reason: "patch is live on mainnet" }, LEAD)).status === 403, "EARLY_RELEASE SECURITY_LEAD → 403");
  ok((await triage(r2.id, { action: "EARLY_RELEASE", reason: "patch is live on mainnet" }, FIN)).json.report.status === "READY", "EARLY_RELEASE FINANCE + alasan → READY");

  // ---- payout guards ----
  ok((await api("POST", "/api/payouts", { programId, reportIds: [r1.id], mode: "PRIVATE_SEND_BATCH" }, LEAD)).status === 403, "payout oleh SECURITY_LEAD → 403");
  const payPartial = await api("POST", "/api/payouts", { programId, reportIds: [r1.id], mode: "PRIVATE_SEND_BATCH" }, FIN);
  ok(payPartial.status === 201 && payPartial.json.payout.status === "PENDING" && /^mock-/.test(payPartial.json.payout.scheduleId), "Mode A payout (1 report) → PENDING + scheduleId", payPartial.json);
  ok((await api("POST", "/api/payouts", { programId, reportIds: [r1.id], mode: "PRIVATE_SEND_BATCH" }, FIN)).json.code === "ALREADY_PAID", "double payout on same report → 409 ALREADY_PAID");
  const modeBMismatch = await api("POST", "/api/payouts", { programId, reportIds: [r2.id], mode: "PRIVATE_SEND_BATCH" }, FIN);
  ok(modeBMismatch.status === 201, "SHIELDED_BALANCE report can also use Mode A (public address)", modeBMismatch.json);

  // ---- poll Mode A to completion ----
  let poll: any;
  for (let i = 0; i < 4; i++) poll = await api("POST", `/api/payouts/${payPartial.json.payout.id}/poll`);
  ok(poll.json.payout.status === "COMPLETED" && /^0x[0-9a-f]{64}$/.test(poll.json.payout.txHash), "poll 4x → COMPLETED + txHash", poll.json);
  ok((await api("GET", `/api/reports/${r1.id}`)).json.report.status === "PAID", "report r1 → PAID after payout completed");

  // ---- Mode B1 (PRIVATE_TRANSFER) ----
  await triage(rPublicB.id, { action: "START_TRIAGE" }, LEAD);
  await triage(rPublicB.id, { action: "EMBARGO", releaseAt: new Date(Date.now() + 1000).toISOString() }, LEAD);
  await sleep(1200);
  await triage(rPublicB.id, { action: "RELEASE" }, LEAD);
  ok((await api("POST", "/api/payouts", { programId, reportIds: [rPublicB.id], mode: "PRIVATE_TRANSFER" }, FIN)).json.code === "RECIPIENT_INFO_REQUIRED", "Mode B on a PUBLIC_ROUTING report → 409 RECIPIENT_INFO_REQUIRED");

  const rb2 = (await submit({ severity: "LOW", payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO })).json.report;
  await triage(rb2.id, { action: "START_TRIAGE" }, LEAD);
  await triage(rb2.id, { action: "EMBARGO", releaseAt: new Date(Date.now() + 1000).toISOString() }, LEAD);
  await sleep(1200);
  await triage(rb2.id, { action: "RELEASE" }, LEAD);
  const payB1 = await api("POST", "/api/payouts", { programId, reportIds: [rb2.id], mode: "PRIVATE_TRANSFER" }, FIN);
  ok(payB1.status === 201 && payB1.json.payout.status === "COMPLETED" && /^0x/.test(payB1.json.payout.txHash), "Mode B1 PRIVATE_TRANSFER → COMPLETED + txHash", payB1.json);
  ok((await api("GET", `/api/reports/${rb2.id}`)).json.report.status === "PAID", "report B1 → PAID");

  // ---- Mode B2 (DEPOSIT_FOR_OTHER) ----
  const rb3 = (await submit({ severity: "MEDIUM", payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO })).json.report;
  await triage(rb3.id, { action: "START_TRIAGE" }, LEAD);
  await triage(rb3.id, { action: "EMBARGO", releaseAt: new Date(Date.now() + 1000).toISOString() }, LEAD);
  await sleep(1200);
  await triage(rb3.id, { action: "RELEASE" }, LEAD);
  const payB2 = await api("POST", "/api/payouts", { programId, reportIds: [rb3.id], mode: "DEPOSIT_FOR_OTHER", txCompletionTime: new Date(Date.now() + 3600_000).toISOString() }, FIN);
  ok(payB2.status === 201 && payB2.json.payout.status === "COMPLETED" && payB2.json.payout.txCompletionTime, "Mode B2 DEPOSIT_FOR_OTHER + txCompletionTime → COMPLETED", payB2.json);

  // ---- budget + approval logs ----
  const detail = await api("GET", `/api/programs/${programId}`);
  const b = detail.json.program.budget;
  // r1 HIGH=200, r2 LOW=10, rb2 LOW=10, rb3 MEDIUM=50 => 270; rPublicB cancelled (not counted)
  ok(b.committed === (270n * U).toString() && b.remaining === (130n * U).toString(), "budget accounting: committed 270, remaining 130", b);

  const rr = (await submit({ severity: "LOW", payoutMode: "PUBLIC_ROUTING" })).json.report;
  await triage(rr.id, { action: "START_TRIAGE" }, LEAD);
  await triage(rr.id, { action: "EMBARGO", releaseAt: new Date(Date.now() + 1000).toISOString() }, LEAD);
  await sleep(1200);
  await triage(rr.id, { action: "RELEASE" }, LEAD);
  const over = await api("POST", "/api/payouts", { programId, reportIds: [rr.id], mode: "PRIVATE_SEND_BATCH" }, FIN); // LOW=10, remaining 80 → OK
  ok(over.status === 201, "LOW payout (10) still fits the remaining budget of 80", over.json);
  const detail2 = await api("GET", `/api/reports/${r1.id}`);
  ok(detail2.json.report.approvalLogs.length === 3 && detail2.json.report.approvalLogs[0].actorRole === "SECURITY_LEAD", "approval_logs recorded (3 successful actions, role+address)", detail2.json.report.approvalLogs);
  const rej = await triage(rr.id, { action: "REJECT" }, LEAD);
  ok(rej.status === 409 && rej.json.code === "REPORT_IN_PAYOUT", "REJECT a report already in a payout → 409 REPORT_IN_PAYOUT", rej.json);
}
main()
  .then(() => console.log(`\nE2E OK — ${pass} assertions passed`))
  .catch((e) => {
    console.error("E2E FAILED:", e.message);
    process.exit(1);
  });
