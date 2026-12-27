/**
 * E2E API check against a live Pongo server (run scripts/run-e2e.sh or set env yourself):
 *   SECURITY_LEAD_ADDRESSES=<lead addr> FINANCE_ADDRESSES=<fin addr> SESSION_SECRET=... HINKAL_ADAPTER=mock
 * Usage: BASE_URL=http://127.0.0.1:3100 npx tsx scripts/e2e-api.ts
 */
import { ethers } from "ethers";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3100";
const U = 10n ** 18n;
const ADDR = (n: number) => "0x" + String(n).padStart(40, "0");
const INFO = "0x" + "ab".repeat(32) + ",14847369783492892467297983767730553951791464737637759207378058580115432820957,13132125066896414938316284181053821534187897586305174797637313629970650026612,20146238087643491460632078134466494409649274206235892056339027903884813138818,0x" + "cd".repeat(32);
const LEAD_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const FIN_PK = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a";

let pass = 0;
function ok(cond: boolean, label: string, extra?: unknown) {
  if (!cond) {
    console.error(`FAIL  ${label}`, extra ?? "");
    throw new Error(`assertion failed: ${label}`);
  }
  pass++;
  console.log(`PASS  ${label}`);
}

type Res = { status: number; json: any };
async function api(method: string, path: string, body?: unknown, token?: string): Promise<Res> {
  const res = await fetch(BASE + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function signIn(wallet: { address: string; signMessage(m: string): Promise<string> }): Promise<{ token: string; role: string; address: string }> {
  const address = wallet.address;
  const n = await api("POST", "/api/auth/nonce", { address });
  if (n.status !== 200) throw new Error(`nonce failed: ${JSON.stringify(n.json)}`);
  const signature = await wallet.signMessage(n.json.message);
  const v = await api("POST", "/api/auth/verify", { address, nonce: n.json.nonce, signature });
  if (v.status !== 200) throw new Error(`verify failed: ${JSON.stringify(v.json)}`);
  return { token: v.json.token, role: v.json.role, address: v.json.address };
}

async function main() {
  const lead = new ethers.Wallet(LEAD_PK);
  const fin = new ethers.Wallet(FIN_PK);
  const user = ethers.Wallet.createRandom();
  const other = ethers.Wallet.createRandom();
  const recipient = ethers.Wallet.createRandom();

  const h = await api("GET", "/api/health");
  ok(h.status === 200 && h.json.hinkalAdapter === "mock", "health: mock adapter", h.json);

  // ---------- F-01: auth ----------
  ok((await api("POST", "/api/programs", { name: "NoAuth", slug: "no-auth-" + Date.now() })).status === 401, "mutating route without session → 401");
  ok((await api("PATCH", "/api/reports/whatever/triage", { action: "START_TRIAGE" }, "forged-token")).status === 401, "forged bearer token rejected");
  const forged = await fetch(BASE + "/api/reports/whatever/triage", { method: "PATCH", headers: { "content-type": "application/json", "x-actor-role": "SECURITY_LEAD" }, body: JSON.stringify({ action: "START_TRIAGE" }) });
  ok(forged.status === 401, "forged x-actor-role header ignored → 401");

  const leadS = await signIn(lead);
  ok(leadS.role === "SECURITY_LEAD", "allowlisted lead wallet signs in as SECURITY_LEAD", leadS);
  const finS = await signIn(fin);
  ok(finS.role === "FINANCE", "allowlisted finance wallet signs in as FINANCE", finS);
  const userS = await signIn(user);
  ok(userS.role === "USER", "non-allowlisted wallet signs in as USER", userS);
  const otherS = await signIn(other);

  // replay + wrong signature
  const n2 = await api("POST", "/api/auth/nonce", { address: user.address });
  const sig2 = await other.signMessage(n2.json.message);
  const wrongSig = await api("POST", "/api/auth/verify", { address: user.address, nonce: n2.json.nonce, signature: sig2 });
  ok(wrongSig.status === 401 && wrongSig.json.code === "SIGNATURE_INVALID", "signature by wrong wallet rejected", wrongSig.json);
  const goodSig = await api("POST", "/api/auth/verify", { address: user.address, nonce: n2.json.nonce, signature: await user.signMessage(n2.json.message) });
  ok(goodSig.status === 200, "nonce + valid signature accepted");
  const replay = await api("POST", "/api/auth/verify", { address: user.address, nonce: n2.json.nonce, signature: await user.signMessage(n2.json.message) });
  ok(replay.status === 401 && replay.json.code === "NONCE_USED", "replayed nonce rejected", replay.json);

  const me = await api("GET", "/api/auth/session", undefined, leadS.token);
  ok(me.json.role === "SECURITY_LEAD" && me.json.address === lead.address.toLowerCase(), "session endpoint returns server-side role");

  // ---------- F-07: ownership + activation ----------
  const slug = `e2e-${Date.now()}`;
  const cp = await api("POST", "/api/programs", { name: "E2E Protocol", slug, scope: [{ name: "E2E Pool", address: ADDR(2) }], rewardTiers: { CRITICAL: (500n * U).toString(), HIGH: (200n * U).toString(), MEDIUM: (50n * U).toString(), LOW: (10n * U).toString() }, allocatedBudget: (400n * U).toString(), ownerWallet: ADDR(999) }, userS.token);
  ok(cp.status === 201 && cp.json.program.ownerWallet === user.address.toLowerCase(), "program owner = signed-in wallet (client-supplied ownerWallet ignored)", cp.json);
  ok(cp.json.program.status === "PENDING_FUNDING", "new program starts PENDING_FUNDING");
  const programId = cp.json.program.id;
  ok((await api("POST", "/api/programs", { name: "Dup", slug, scope: [{ name: "x" }], rewardTiers: { CRITICAL: "1", HIGH: "1", MEDIUM: "1", LOW: "1" }, allocatedBudget: "100" }, userS.token)).status === 409, "duplicate slug → 409");

  const submit = (token: string, payload: Record<string, unknown>) => api("POST", `/api/programs/${programId}/reports`, { title: "Reentrancy in withdraw()", pocSummary: "Full reproduction steps are written here, at least 20 characters long.", ...payload }, token);
  ok((await submit(userS.token, { severity: "HIGH", payoutMode: "PUBLIC_ROUTING", recipientAddress: user.address })).status === 409, "report on PENDING_FUNDING program → 409");
  ok((await api("POST", `/api/programs/${programId}/activate`, {}, otherS.token)).status === 403, "non-owner cannot activate program");
  const act = await api("POST", `/api/programs/${programId}/activate`, {}, userS.token);
  ok(act.status === 200 && act.json.program.status === "ACTIVE", "owner activates program (mock mode)");

  ok((await submit(otherS.token, { severity: "HIGH", payoutMode: "PUBLIC_ROUTING", recipientAddress: other.address })).status === 201, "PUBLIC_ROUTING with own address → 201");
  const noProof = await submit(userS.token, { severity: "HIGH", payoutMode: "PUBLIC_ROUTING", recipientAddress: ADDR(4242) });
  ok(noProof.status === 403 && noProof.json.code === "RECIPIENT_PROOF_REQUIRED", "recipient != session without signature → 403 RECIPIENT_PROOF_REQUIRED", noProof.json);
  const title = "Reentrancy in withdraw()";
  const msg = ["Pongo payout recipient", `Program: ${programId}`, `Recipient: ${recipient.address.toLowerCase()}`, `Title: ${title}`].join("\n");
  const recipientSig = await recipient.signMessage(msg);
  const withProof = await api("POST", `/api/programs/${programId}/reports`, { title, pocSummary: "Full reproduction steps are written here, at least 20 characters long.", severity: "HIGH", payoutMode: "PUBLIC_ROUTING", recipientAddress: recipient.address, recipientSignature: recipientSig }, userS.token);
  ok(withProof.status === 201, "recipient != session with valid recipientSignature → 201", withProof.json);
  ok((await submit(userS.token, { severity: "LOW", payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO, recipientAddress: user.address })).status === 400, "SHIELDED_BALANCE with a public address → 400");
  ok((await submit(userS.token, { severity: "LOW", payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO + " " })).status === 400, "recipientInfoRaw with whitespace → 400");
  const okShielded = await submit(userS.token, { severity: "LOW", payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO });
  ok(okShielded.status === 201 && okShielded.json.report.recipientAddress === null, "valid SHIELDED_BALANCE report stores info only (no public address)", okShielded.json);
  ok((await submit(userS.token, { severity: "LOW", payoutMode: "PUBLIC_ROUTING", recipientAddress: user.address })).status === 201, "public LOW report submitted");

  // ---------- F-02/F-15/F-16: DTO sanitisation ----------
  const pubList = await api("GET", "/api/reports");
  ok(pubList.status === 200 && pubList.json.reports.length > 0, "public report list reachable");
  ok(pubList.json.reports.every((r: any) => r.pocSummary === undefined && r.recipientInfoRaw === undefined && r.recipientAddress === undefined), "public report list omits pocSummary / recipient fields");
  const staffList = await api("GET", "/api/reports", undefined, leadS.token);
  ok(staffList.json.reports.some((r: any) => typeof r.pocSummary === "string"), "staff report list includes pocSummary");

  const reportsAll = staffList.json.reports.filter((r: any) => r.programId === programId);
  const rHigh = reportsAll.find((r: any) => r.title === "Reentrancy in withdraw()" && r.status === "SUBMITTED");
  const rB = reportsAll.find((r: any) => r.payoutMode === "SHIELDED_BALANCE");
  ok(!!rHigh && !!rB, "reports located");

  // ---------- triage ----------
  ok((await api("PATCH", `/api/reports/${rHigh.id}/triage`, { action: "START_TRIAGE" }, userS.token)).status === 403, "USER cannot triage");
  ok((await api("PATCH", `/api/reports/${rHigh.id}/triage`, { action: "START_TRIAGE" }, finS.token)).status === 403, "FINANCE cannot START_TRIAGE");
  ok((await api("PATCH", `/api/reports/${rHigh.id}/triage`, { action: "START_TRIAGE" }, leadS.token)).json.report.status === "TRIAGING", "SECURITY_LEAD START_TRIAGE");
  ok((await api("PATCH", `/api/reports/${rHigh.id}/triage`, { action: "EMBARGO" }, leadS.token)).json.code === "VALIDATION_ERROR", "EMBARGO without releaseAt → 400");
  const rel1 = new Date(Date.now() + 1500).toISOString();
  const emb = await api("PATCH", `/api/reports/${rHigh.id}/triage`, { action: "EMBARGO", releaseAt: rel1, severity: "HIGH" }, leadS.token);
  ok(emb.status === 200 && emb.json.report.status === "EMBARGOED", "SECURITY_LEAD sets final severity + EMBARGO", emb.json);
  const pubEmb = await api("GET", `/api/reports/${rHigh.id}`);
  ok(pubEmb.json.report.embargoed === true && pubEmb.json.report.title === undefined && pubEmb.json.report.pocSummary === undefined, "anonymous GET of embargoed report reveals only id/status", pubEmb.json);
  const progPub = await api("GET", `/api/programs/${programId}`);
  const embRow = progPub.json.program.reports.find((r: any) => r.id === rHigh.id);
  ok(embRow && embRow.title === undefined && embRow.pocSummary === undefined, "public program page data hides embargoed report metadata", embRow);
  ok(progPub.json.program.payouts.every((p: any) => p.recipientsJson === undefined && p.scheduleId === undefined), "public program payouts omit recipientsJson/scheduleId");
  ok((await api("PATCH", `/api/reports/${rHigh.id}/triage`, { action: "RELEASE" }, leadS.token)).json.code === "EMBARGO_NOT_OVER", "RELEASE before releaseAt → 409");
  await sleep(1700);
  ok((await api("PATCH", `/api/reports/${rHigh.id}/triage`, { action: "RELEASE" }, leadS.token)).json.report.status === "READY", "RELEASE after releaseAt → READY");

  // ---------- F-06/F-14: split allocations + mode compatibility ----------
  ok((await api("PUT", `/api/reports/${rHigh.id}/allocations`, { allocations: [{ role: "FINDER", amount: (190n * U).toString(), recipientAddress: ADDR(4242) }] }, leadS.token)).json.code === "ALLOCATION_SUM_MISMATCH", "split sum != tier → 409 ALLOCATION_SUM_MISMATCH");
  ok((await api("PUT", `/api/reports/${rHigh.id}/allocations`, { allocations: [{ role: "FINDER", amount: (100n * U).toString(), recipientAddress: ADDR(4242) }, { role: "FINDER", amount: (100n * U).toString(), recipientAddress: ADDR(4242) }] }, leadS.token)).json.code === "DUPLICATE_ROLE", "duplicate split role → 409");
  const split = await api("PUT", `/api/reports/${rHigh.id}/allocations`, { allocations: [{ role: "FINDER", amount: (160n * U).toString(), recipientAddress: ADDR(4242) }, { role: "TRIAGER", amount: (40n * U).toString(), recipientAddress: ADDR(9001) }] }, leadS.token);
  ok(split.status === 200 && split.json.allocations.length === 2, "80/20 Finder + Triager split saved", split.json);
  ok((await api("PUT", `/api/reports/${rHigh.id}/allocations`, { allocations: [{ role: "FINDER", amount: (200n * U).toString(), recipientAddress: ADDR(4242) }] }, finS.token)).status === 403, "FINANCE cannot set allocations");

  // triage the shielded report to READY
  await api("PATCH", `/api/reports/${rB.id}/triage`, { action: "START_TRIAGE" }, leadS.token);
  await api("PATCH", `/api/reports/${rB.id}/triage`, { action: "EMBARGO", releaseAt: new Date(Date.now() + 800).toISOString(), severity: "LOW" }, leadS.token);
  await sleep(1000);
  await api("PATCH", `/api/reports/${rB.id}/triage`, { action: "RELEASE" }, leadS.token);

  ok((await api("POST", "/api/payouts", { programId, reportIds: [rB.id], mode: "PRIVATE_SEND_BATCH" }, leadS.token)).status === 403, "SECURITY_LEAD cannot execute payout");
  ok((await api("POST", "/api/payouts", { programId, reportIds: [rB.id], mode: "PRIVATE_SEND_BATCH" }, finS.token)).json.code === "MODE_MISMATCH", "SHIELDED report via Mode A → 409 MODE_MISMATCH");
  ok((await api("POST", "/api/payouts", { programId, reportIds: [rHigh.id], mode: "PRIVATE_TRANSFER" }, finS.token)).json.code === "MODE_MISMATCH", "PUBLIC report via Mode B → 409 MODE_MISMATCH");

  // ---------- F-04/F-05: payout, idempotency, receipts ----------
  const payA = await api("POST", "/api/payouts", { programId, reportIds: [rHigh.id], mode: "PRIVATE_SEND_BATCH" }, finS.token);
  ok(payA.status === 201 && payA.json.payout.status === "PENDING" && payA.json.payout.items.length === 2, "Mode A payout: PENDING with 2 split items", payA.json);
  ok((await api("POST", "/api/payouts", { programId, reportIds: [rHigh.id], mode: "PRIVATE_SEND_BATCH" }, finS.token)).json.code === "ALREADY_PAID", "second payout for the same allocation → 409 (idempotent guard)");
  let poll: any;
  for (let i = 0; i < 4; i++) poll = await api("POST", `/api/payouts/${payA.json.payout.id}/poll`, undefined, finS.token);
  ok(poll.json.payout.status === "COMPLETED" && poll.json.payout.items.every((x: any) => x.status === "COMPLETED"), "poll 4x → all items COMPLETED + payout COMPLETED", poll.json);
  ok((await api("GET", `/api/reports/${rHigh.id}`, undefined, leadS.token)).json.report.status === "PAID", "report PAID only after all split items completed");

  const payB = await api("POST", "/api/payouts", { programId, reportIds: [rB.id], mode: "DEPOSIT_FOR_OTHER" }, finS.token);
  ok(payB.status === 201 && payB.json.payout.status === "PENDING" && payB.json.payout.items[0].status === "SENT", "Mode B payout: PENDING with item SENT (tx hash only)", payB.json);
  ok((await api("GET", `/api/reports/${rB.id}`, undefined, leadS.token)).json.report.status === "READY", "Mode B report NOT PAID from tx hash alone");
  const poll1 = await api("POST", `/api/payouts/${payB.json.payout.id}/poll`, undefined, finS.token);
  ok(poll1.json.payout.status === "PENDING", "Mode B poll 1: receipt confirmations < required → still PENDING", poll1.json);
  const poll2 = await api("POST", `/api/payouts/${payB.json.payout.id}/poll`, undefined, finS.token);
  ok(poll2.json.payout.status === "COMPLETED", "Mode B poll 2: receipt confirmed → COMPLETED", poll2.json);
  ok((await api("GET", `/api/reports/${rB.id}`, undefined, leadS.token)).json.report.status === "PAID", "Mode B report PAID after receipt verification");

  const pubPayout = await api("GET", `/api/payouts/${payA.json.payout.id}`);
  ok(pubPayout.json.payout.items === undefined && pubPayout.json.payout.scheduleId === undefined, "anonymous payout detail omits items and scheduleId");
  const staffPayout = await api("GET", `/api/payouts/${payA.json.payout.id}`, undefined, finS.token);
  ok(Array.isArray(staffPayout.json.payout.items) && !!staffPayout.json.payout.scheduleId, "staff payout detail includes items + scheduleId");

  // budget
  const detail = await api("GET", `/api/programs/${programId}`);
  const committed = BigInt(detail.json.program.budget.committed);
  ok(committed === 210n * U, "budget committed = 200 (split) + 10 (shielded)", detail.json.program.budget);

  // ---------- F-08/F-09: audit ----------
  ok((await api("GET", "/api/audit?viewingKey=0x" + "ab".repeat(32))).status === 405, "GET /api/audit?viewingKey=... no longer exists (405)");
  ok((await api("POST", "/api/audit", { viewingKey: "0x" + "0".repeat(64) })).status === 400, "all-zero viewing key rejected");
  const audit = await api("POST", "/api/audit", { viewingKey: "0x" + "ab".repeat(32) });
  ok(audit.status === 200 && audit.json.state === "FORMAT_VALID" && audit.json.balancesVerified === false && audit.json.initialized === false, "mock audit returns FORMAT_VALID (never 'accepted/verified')", audit.json);

  console.log(`\nE2E OK - ${pass} assertions passed`);
}
main().catch((e) => {
  console.error("E2E FAILED:", e.message);
  process.exit(1);
});
