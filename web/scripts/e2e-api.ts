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
const pPayId = (r: Res) => r.json.payout.id as string;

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
  ok((await api("POST", `/api/programs/${programId}/activate`, {}, userS.token)).json.code === "FUNDING_TX_REQUIRED", "activation without fundingTxHash → 400 FUNDING_TX_REQUIRED");
  ok((await api("POST", `/api/programs/${programId}/activate`, { fundingTxHash: "0x1234" }, userS.token)).status === 400, "activation with malformed fundingTxHash → 400");
  const act = await api("POST", `/api/programs/${programId}/activate`, { fundingTxHash: "0x" + "11".repeat(32) }, userS.token);
  ok(act.status === 200 && act.json.program.status === "ACTIVE" && act.json.program.fundingTxHash === "0x" + "11".repeat(32), "owner activates program with verified funding hash (mock)", act.json);

  ok((await submit(otherS.token, { severity: "HIGH", payoutMode: "PUBLIC_ROUTING", recipientAddress: other.address })).status === 201, "PUBLIC_ROUTING with own address → 201");
  const noProof = await submit(userS.token, { severity: "HIGH", payoutMode: "PUBLIC_ROUTING", recipientAddress: ADDR(4242) });
  ok(noProof.status === 403 && noProof.json.code === "RECIPIENT_PROOF_REQUIRED", "recipient != session without signature → 403 RECIPIENT_PROOF_REQUIRED", noProof.json);
  const title = "Reentrancy in withdraw()";
  const msg = ["Pongo payout recipient", `Entity: ${programId}`, `Recipient: ${recipient.address.toLowerCase()}`, `Label: ${title}`].join("\n");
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
  const pubSubmitted = await api("GET", `/api/reports/${rB.id}`);
  ok(pubSubmitted.json.report.confidential === true && pubSubmitted.json.report.title === undefined && pubSubmitted.json.report.severity === undefined, "P-04: anonymous GET of SUBMITTED report hides title and severity", pubSubmitted.json);
  const progPub = await api("GET", `/api/programs/${programId}`);
  const embRow = progPub.json.program.reports.find((r: any) => r.id === rHigh.id);
  ok(embRow && embRow.title === undefined && embRow.pocSummary === undefined, "public program page data hides embargoed report metadata", embRow);
  ok(progPub.json.program.payouts.every((p: any) => p.recipientsJson === undefined && p.scheduleId === undefined), "public program payouts omit recipientsJson/scheduleId");
  ok(embRow && embRow.embargo === undefined && embRow.releaseAt === undefined && embRow.createdAt === undefined, "embargoed report in public program payload has no releaseAt/embargo metadata", embRow);
  const visReports = progPub.json.program.reports.filter((r: any) => r.status === "PAID").length;
  ok(progPub.json.program.reportCount === visReports, "P-04: public reportCount counts only settled/published (PAID) reports", { count: progPub.json.program.reportCount, visReports });
  ok((await api("PATCH", `/api/reports/${rHigh.id}/triage`, { action: "RELEASE" }, leadS.token)).json.code === "EMBARGO_NOT_OVER", "RELEASE before releaseAt → 409");
  await sleep(1700);
  ok((await api("PATCH", `/api/reports/${rHigh.id}/triage`, { action: "RELEASE" }, leadS.token)).json.report.status === "READY", "RELEASE after releaseAt → READY");

  // ---------- F-06/F-14: split allocations + mode compatibility ----------
  const rHighFull = (await api("GET", `/api/reports/${rHigh.id}`, undefined, leadS.token)).json.report;
  ok((await api("PUT", `/api/reports/${rHigh.id}/allocations`, { allocations: [{ role: "FINDER", amount: (190n * U).toString(), recipientAddress: rHighFull.recipientAddress }] }, leadS.token)).json.code === "ALLOCATION_SUM_MISMATCH", "split sum != tier → 409 ALLOCATION_SUM_MISMATCH");
  ok((await api("PUT", `/api/reports/${rHigh.id}/allocations`, { allocations: [{ role: "FINDER", amount: (100n * U).toString(), recipientAddress: rHighFull.recipientAddress }, { role: "FINDER", amount: (100n * U).toString(), recipientAddress: rHighFull.recipientAddress }] }, leadS.token)).json.code === "DUPLICATE_ROLE", "duplicate split role → 409");
  ok((await api("PUT", `/api/reports/${rHigh.id}/allocations`, { allocations: [{ role: "FINDER", amount: (160n * U).toString(), recipientAddress: rHighFull.recipientAddress }, { role: "TRIAGER", amount: (40n * U).toString(), recipientAddress: ADDR(9001) }] }, leadS.token)).json.code === "ALLOCATION_PROOF_REQUIRED", "random triager address without signature → 403 ALLOCATION_PROOF_REQUIRED");
  ok((await api("PUT", `/api/reports/${rHigh.id}/allocations`, { allocations: [{ role: "FINDER", amount: (160n * U).toString(), recipientAddress: rHighFull.recipientAddress }, { role: "TRIAGER", amount: (40n * U).toString(), recipientAddress: lead.address }] }, leadS.token)).json.code === "ALLOCATION_PROOF_REQUIRED", "acting lead address without signature → 403 (no self-approved split)");
  const splitMsg = ["Pongo payout recipient", `Entity: ${programId}`, `Recipient: ${lead.address.toLowerCase()}`, `Label: allocation:${rHigh.id}:TRIAGER:${(40n * U).toString()}`].join("\n");
  const splitSig = await lead.signMessage(splitMsg);
  const tampered = await api("PUT", `/api/reports/${rHigh.id}/allocations`, { allocations: [{ role: "FINDER", amount: (161n * U).toString(), recipientAddress: rHighFull.recipientAddress }, { role: "TRIAGER", amount: (39n * U).toString(), recipientAddress: lead.address, recipientSignature: splitSig }] }, leadS.token);
  ok(tampered.status === 403 && tampered.json.code === "ALLOCATION_PROOF_INVALID", "signature signed for 40 but amount changed to 39 → 403 (amount is bound to signature)", tampered.json);
  const split = await api("PUT", `/api/reports/${rHigh.id}/allocations`, { allocations: [{ role: "FINDER", amount: (160n * U).toString(), recipientAddress: rHighFull.recipientAddress }, { role: "TRIAGER", amount: (40n * U).toString(), recipientAddress: lead.address, recipientSignature: splitSig }] }, leadS.token);
  ok(split.status === 200 && split.json.allocations.length === 2, "80/20 Finder + Triager split saved with signed recipient proof", split.json);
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
  ok(["NOTHING_TO_PAY", "ALREADY_PAID"].includes((await api("POST", "/api/payouts", { programId, reportIds: [rHigh.id], mode: "PRIVATE_SEND_BATCH" }, finS.token)).json.code), "second payout while items are ACTIVE → 409 (idempotent guard)");
  let poll: any;
  for (let i = 0; i < 2; i++) poll = await api("POST", `/api/payouts/${payA.json.payout.id}/poll`, undefined, finS.token);
  ok(poll.json.payout.status === "PENDING", "after 2 polls relayer legs still processing → PENDING, not final", poll.json);
  poll = await api("POST", `/api/payouts/${payA.json.payout.id}/poll`, undefined, finS.token);
  ok(poll.json.payout.status === "COMPLETED" && poll.json.payout.items.every((x: any) => x.status === "COMPLETED"), "poll 3x → P-02 receipt matching + confirmations → COMPLETED", poll.json);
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


  // ---------- F-04: concurrent payouts cannot overspend the budget ----------
  const mkProgram = async (suffix: string, tiers: Record<string, string>, budget: string) => {
    const c = await api("POST", "/api/programs", { name: `E2E ${suffix}`, slug: `e2e-${suffix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`, scope: [{ name: "Pool", address: ADDR(2) }], rewardTiers: { CRITICAL: "1", HIGH: "1", MEDIUM: "1", LOW: "1", ...tiers }, allocatedBudget: budget }, userS.token);
    ok(c.status === 201, `program ${suffix} created`, c.json);
    const a = await api("POST", `/api/programs/${c.json.program.id}/activate`, { fundingTxHash: ethers.id(`funding:${c.json.program.id}:${Date.now()}`) }, userS.token);
    ok(a.status === 200, `program ${suffix} activated`, a.json);
    return c.json.program.id as string;
  };
  const mkReady = async (prog: string, token: string, payload: Record<string, unknown>) => {
    const r = await api("POST", `/api/programs/${prog}/reports`, { title: "Reentrancy in withdraw()", pocSummary: "Full reproduction steps are written here, at least 20 characters long.", ...payload }, token);
    ok(r.status === 201, "report created", r.json);
    const id = r.json.report.id as string;
    await api("PATCH", `/api/reports/${id}/triage`, { action: "START_TRIAGE" }, leadS.token);
    const e = await api("PATCH", `/api/reports/${id}/triage`, { action: "EMBARGO", releaseAt: new Date(Date.now() + 500).toISOString(), severity: payload.severity }, leadS.token);
    ok(e.status === 200, "report embargoed", e.json);
    await sleep(650);
    const rel = await api("PATCH", `/api/reports/${id}/triage`, { action: "RELEASE" }, leadS.token);
    ok(rel.status === 200 && rel.json.report.status === "READY", "report READY", rel.json);
    return id;
  };

  const progC = await mkProgram("concurrency", { HIGH: (200n * U).toString() }, (200n * U).toString());
  const c1 = await mkReady(progC, otherS.token, { severity: "HIGH", payoutMode: "PUBLIC_ROUTING", recipientAddress: other.address });
  const c2 = await mkReady(progC, otherS.token, { severity: "HIGH", payoutMode: "PUBLIC_ROUTING", recipientAddress: other.address });
  const [ra, rb] = await Promise.all([
    api("POST", "/api/payouts", { programId: progC, reportIds: [c1], mode: "PRIVATE_SEND_BATCH" }, finS.token),
    api("POST", "/api/payouts", { programId: progC, reportIds: [c2], mode: "PRIVATE_SEND_BATCH" }, finS.token),
  ]);
  ok([ra.status, rb.status].sort().join(",") === "201,409", "two parallel payouts vs 1x budget → exactly one accepted, one 409", { a: ra.status, b: rb.status, ac: ra.json.code, bc: rb.json.code });
  const progCDetail = await api("GET", `/api/programs/${progC}`, undefined, finS.token);
  ok(BigInt(progCDetail.json.program.budget.committed) === 200n * U, "staff sees committed budget never exceeds allocation after race", progCDetail.json.program.budget);
  const progCPub = await api("GET", `/api/programs/${progC}`);
  ok(BigInt(progCPub.json.program.budget.committed) === 0n && progCPub.json.program.payouts.length === 0, "X-05: anonymous program view hides pending/unpublished payouts and commitments", progCPub.json.program);

  // ---------- F-05/F-07: all-failed batch frees the report and retry succeeds ----------
  const progF = await mkProgram("allfail", { LOW: "888" }, "888");
  const f1 = await mkReady(progF, otherS.token, { severity: "LOW", payoutMode: "PUBLIC_ROUTING", recipientAddress: other.address });
  const payF = await api("POST", "/api/payouts", { programId: progF, reportIds: [f1], mode: "PRIVATE_SEND_BATCH" }, finS.token);
  ok(payF.status === 201, "all-failed test payout created", payF.json);
  let fPoll: any;
  for (let i = 0; i < 4; i++) fPoll = await api("POST", `/api/payouts/${pPayId(payF)}/poll`, undefined, finS.token);
  ok(fPoll.json.payout.status === "RECONCILING" && fPoll.json.payout.items[0].status === "UNKNOWN" && !!fPoll.json.payout.items[0].txHash, "relayer failure never auto-releases activeKey: item UNKNOWN with bound tx hash", fPoll.json);
  const fItem = fPoll.json.payout.items[0].id;
  const fPropose = await api("POST", `/api/payouts/${pPayId(payF)}/resolve`, { itemId: fItem, outcome: "FAILED", reason: "relayer confirms leg failed" }, finS.token);
  ok(fPropose.status === 200 && fPropose.json.payout.status === "RECONCILING", "FINANCE proposal accepted, item stays UNKNOWN", fPropose.json);
  ok((await api("POST", `/api/payouts/${pPayId(payF)}/resolve`, { itemId: fItem, outcome: "FAILED", reason: "confirm" }, finS.token)).json.code === "DUAL_CONTROL_REQUIRED", "same staff role cannot self-confirm → 403 DUAL_CONTROL_REQUIRED");
  const fConfirm = await api("POST", `/api/payouts/${pPayId(payF)}/resolve`, { itemId: fItem, outcome: "FAILED", reason: "lead confirms final reverted tx" }, leadS.token);
  ok(fConfirm.status === 200 && fConfirm.json.payout.status === "FAILED", "second role confirms once the reverted tx is final → FAILED", fConfirm.json);
  const fReport = await api("GET", `/api/reports/${f1}`, undefined, leadS.token);
  ok(fReport.json.report.status === "READY" && fReport.json.report.payoutId === null, "proven-failed payout releases report (READY, payoutId cleared)", fReport.json.report);
  const payF2 = await api("POST", "/api/payouts", { programId: progF, reportIds: [f1], mode: "PRIVATE_SEND_BATCH" }, finS.token);
  ok(payF2.status === 201 && payF2.json.payout.items.length === 1, "retry after proven failure creates a fresh payout item", payF2.json);
  let fPoll2: any;
  for (let i = 0; i < 4; i++) fPoll2 = await api("POST", `/api/payouts/${pPayId(payF2)}/poll`, undefined, finS.token);
  ok(fPoll2.json.payout.status === "COMPLETED" && (await api("GET", `/api/reports/${f1}`, undefined, leadS.token)).json.report.status === "PAID", "retry completes and report becomes PAID", fPoll2.json);

  // ---------- F-05/F-14: partial batch keeps completed leg counted, retry pays only the failed leg ----------
  const progP = await mkProgram("partial", { HIGH: "888" }, "1000");
  const p1 = await mkReady(progP, otherS.token, { severity: "HIGH", payoutMode: "PUBLIC_ROUTING", recipientAddress: other.address });
  const pMsg = ["Pongo payout recipient", `Entity: ${progP}`, `Recipient: ${lead.address.toLowerCase()}`, `Label: allocation:${p1}:TRIAGER:288`].join("\n");
  const pSig = await lead.signMessage(pMsg);
  const pSplit = await api("PUT", `/api/reports/${p1}/allocations`, { allocations: [{ role: "FINDER", amount: "600", recipientAddress: other.address }, { role: "TRIAGER", amount: "288", recipientAddress: lead.address, recipientSignature: pSig }] }, leadS.token);
  ok(pSplit.status === 200, "partial test split saved (reporter + signed triager)", pSplit.json);
  const payP = await api("POST", "/api/payouts", { programId: progP, reportIds: [p1], mode: "PRIVATE_SEND_BATCH" }, finS.token);
  ok(payP.status === 201 && payP.json.payout.items.length === 2, "partial test payout created with 2 items", payP.json);
  let pPoll: any;
  for (let i = 0; i < 4; i++) pPoll = await api("POST", `/api/payouts/${pPayId(payP)}/poll`, undefined, finS.token);
  const pItems = pPoll.json.payout.items as any[];
  ok(pPoll.json.payout.status === "RECONCILING" && pItems.find((x) => x.amount === "600").status === "COMPLETED" && pItems.find((x) => x.amount === "288").status === "UNKNOWN", "completed leg settles, failed leg holds as UNKNOWN/RECONCILING", pPoll.json);
  const pFailItem = pItems.find((x) => x.amount === "288").id;
  await api("POST", `/api/payouts/${pPayId(payP)}/resolve`, { itemId: pFailItem, outcome: "FAILED", reason: "relayer confirms leg failed" }, finS.token);
  const pConfirm = await api("POST", `/api/payouts/${pPayId(payP)}/resolve`, { itemId: pFailItem, outcome: "FAILED", reason: "lead confirms final revert" }, leadS.token);
  ok(pConfirm.status === 200 && pConfirm.json.payout.status === "PARTIAL", "dual-confirmed final revert → payout PARTIAL", pConfirm.json);
  const pReport = await api("GET", `/api/reports/${p1}`, undefined, leadS.token);
  ok(pReport.json.report.status === "READY" && pReport.json.report.payoutId === null, "PARTIAL report stays READY and payable for remaining leg", pReport.json.report);
  const payP2 = await api("POST", "/api/payouts", { programId: progP, reportIds: [p1], mode: "PRIVATE_SEND_BATCH" }, finS.token);
  ok(payP2.status === 201 && payP2.json.payout.items.length === 1 && payP2.json.payout.items[0].amount === "288", "retry plans only the FAILED allocation (288)", payP2.json);
  let pPoll2: any;
  for (let i = 0; i < 4; i++) pPoll2 = await api("POST", `/api/payouts/${pPayId(payP2)}/poll`, undefined, finS.token);
  ok(pPoll2.json.payout.status === "COMPLETED" && (await api("GET", `/api/reports/${p1}`, undefined, leadS.token)).json.report.status === "PAID", "split fully paid after retry → report PAID", pPoll2.json);
  const progPDetail = await api("GET", `/api/programs/${progP}`, undefined, finS.token);
  ok(BigInt(progPDetail.json.program.budget.committed) === 888n, "staff sees budget committed = 600 + 288 (reverted attempt excluded)", progPDetail.json.program.budget);
  const progPPub = await api("GET", `/api/programs/${progP}`);
  ok(BigInt(progPPub.json.program.budget.committed) === 288n, "X-05: anonymous view counts only COMPLETED payouts (excludes PARTIAL payout)", progPPub.json.program.budget);

  // ---------- F-04/F-05: ambiguous Mode B broadcast → UNKNOWN/RECONCILING → staff resolve → retry ----------
  const progU = await mkProgram("unknown", { LOW: "777" }, "777");
  const u1 = await mkReady(progU, otherS.token, { severity: "LOW", payoutMode: "SHIELDED_BALANCE", recipientInfoRaw: INFO });
  const payU = await api("POST", "/api/payouts", { programId: progU, reportIds: [u1], mode: "DEPOSIT_FOR_OTHER" }, finS.token);
  ok(payU.status === 201 && payU.json.payout.status === "RECONCILING" && payU.json.payout.items[0].status === "UNKNOWN", "ambiguous Mode B broadcast → item UNKNOWN, payout RECONCILING", payU.json);
  const uItem = payU.json.payout.items[0].id;
  ok((await api("POST", `/api/payouts/${payU.json.payout.id}/resolve`, { itemId: uItem, outcome: "FAILED", reason: "user confirmed no broadcast" })).status === 401, "resolve requires staff session");
  const resNoProof = await api("POST", `/api/payouts/${payU.json.payout.id}/resolve`, { itemId: uItem, outcome: "FAILED", reason: "no broadcast happened" }, finS.token);
  ok(resNoProof.status === 409 && resNoProof.json.code === "HASH_NOT_BOUND", "hashless UNKNOWN has no leg-bound proof → 409 HASH_NOT_BOUND, permanently quarantined", resNoProof.json);
  const resOtherHash = await api("POST", `/api/payouts/${payU.json.payout.id}/resolve`, { itemId: uItem, outcome: "FAILED", txHash: "0x" + "ee".repeat(32), reason: "other reverted tx" }, finS.token);
  ok(resOtherHash.status === 409 && resOtherHash.json.code === "HASH_NOT_BOUND", "substituting another tx hash is rejected; item remains UNKNOWN", resOtherHash.json);
  const uRetry = await api("POST", "/api/payouts", { programId: progU, reportIds: [u1], mode: "DEPOSIT_FOR_OTHER" }, finS.token);
  ok(uRetry.status === 409 && uRetry.json.code === "NOTHING_TO_PAY", "hashless UNKNOWN keeps allocation locked; retry → 409 NOTHING_TO_PAY", uRetry.json);

  // ---------- round 4: reorg reopens COMPLETED, late success reopens FAILED, manual FAILED needs final reverted receipt on the bound tx ----------
  const progR = await mkProgram("reorg", { LOW: "999" }, "999");
  const r1 = await mkReady(progR, otherS.token, { severity: "LOW", payoutMode: "PUBLIC_ROUTING", recipientAddress: other.address });
  const payR = await api("POST", "/api/payouts", { programId: progR, reportIds: [r1], mode: "PRIVATE_SEND_BATCH" }, finS.token);
  let rPoll: any;
  for (let i = 0; i < 3; i++) rPoll = await api("POST", `/api/payouts/${pPayId(payR)}/poll`, undefined, finS.token);
  ok(rPoll.json.payout.status === "COMPLETED", "reorg test payout completes first (2 confirmations)", rPoll.json);
  const rReportPaid = await api("GET", `/api/reports/${r1}`, undefined, leadS.token);
  ok(rReportPaid.json.report.status === "PAID", "report PAID before reorg", rReportPaid.json.report);
  rPoll = await api("POST", `/api/payouts/${pPayId(payR)}/poll`, undefined, finS.token);
  ok(rPoll.json.payout.status === "RECONCILING" && (await api("GET", `/api/reports/${r1}`, undefined, leadS.token)).json.report.status === "READY", "receipt disappears (reorg) → COMPLETED reopens to UNKNOWN/RECONCILING, report back to READY", rPoll.json);
  const rItem = rPoll.json.payout.items[0];
  ok(rItem.status === "UNKNOWN" && !!rItem.txHash, "reopened item keeps its bound txHash", rItem);
  const rOther = await api("POST", `/api/payouts/${pPayId(payR)}/resolve`, { itemId: rItem.id, outcome: "FAILED", txHash: "0x" + "dd".repeat(32), reason: "other tx" }, finS.token);
  ok(rOther.status === 409 && rOther.json.code === "HASH_MISMATCH", "resolution with a different tx hash than the bound leg hash → 409 HASH_MISMATCH", rOther.json);
  const rPropose = await api("POST", `/api/payouts/${pPayId(payR)}/resolve`, { itemId: rItem.id, outcome: "FAILED", reason: "missing receipt after reorg" }, finS.token);
  ok(rPropose.status === 200 && rPropose.json.payout.status === "RECONCILING", "proposal on bound hash is only a proposal", rPropose.json);
  const rConfirm = await api("POST", `/api/payouts/${pPayId(payR)}/resolve`, { itemId: rItem.id, outcome: "FAILED", reason: "lead cannot confirm without proof" }, leadS.token);
  ok(rConfirm.status === 409 && rConfirm.json.code === "UNPROVEN_NON_SETTLEMENT", "missing receipt is NOT proof of non-settlement → FAILED rejected", rConfirm.json);
  ok((await api("POST", "/api/payouts", { programId: progR, reportIds: [r1], mode: "PRIVATE_SEND_BATCH" }, finS.token)).json.code === "NOTHING_TO_PAY", "reorg-opened leg keeps retry locked");

  const progL = await mkProgram("latesuccess", { LOW: "666" }, "666");
  const l1 = await mkReady(progL, otherS.token, { severity: "LOW", payoutMode: "PUBLIC_ROUTING", recipientAddress: other.address });
  const payL = await api("POST", "/api/payouts", { programId: progL, reportIds: [l1], mode: "PRIVATE_SEND_BATCH" }, finS.token);
  let lPoll: any;
  for (let i = 0; i < 4; i++) lPoll = await api("POST", `/api/payouts/${pPayId(payL)}/poll`, undefined, finS.token);
  ok(lPoll.json.payout.status === "COMPLETED" && lPoll.json.payout.items[0].status === "COMPLETED", "failed leg later settles: verified receipt on bound hash reconciles it to COMPLETED (single settlement)", lPoll.json);
  ok((await api("GET", `/api/reports/${l1}`, undefined, leadS.token)).json.report.status === "PAID", "late-success report is PAID once settled");
  const lRetry = await api("POST", "/api/payouts", { programId: progL, reportIds: [l1], mode: "PRIVATE_SEND_BATCH" }, finS.token);
  ok(lRetry.status === 409, "retry after late-success settlement is blocked (nothing unpaid)", lRetry.json);

  // ---------- round 3: one batch payout links many reports (Report.payoutId not unique) + duplicate funding hash ----------
  const progM = await mkProgram("multibatch", { HIGH: (200n * U).toString() }, (400n * U).toString());
  const m1 = await mkReady(progM, otherS.token, { severity: "HIGH", payoutMode: "PUBLIC_ROUTING", recipientAddress: other.address });
  const m2 = await mkReady(progM, userS.token, { severity: "HIGH", payoutMode: "PUBLIC_ROUTING", recipientAddress: user.address });
  const payM = await api("POST", "/api/payouts", { programId: progM, reportIds: [m1, m2], mode: "PRIVATE_SEND_BATCH" }, finS.token);
  ok(payM.status === 201 && payM.json.payout.items.length === 2, "single Mode A payout links two reports (multi-report batch)", payM.json);
  let mPoll: any;
  for (let i = 0; i < 5; i++) mPoll = await api("POST", `/api/payouts/${payM.json.payout.id}/poll`, undefined, finS.token);
  const mRep = await api("GET", `/api/reports/${m2}`, undefined, leadS.token);
  ok(mPoll.json?.payout?.status === "COMPLETED" && mRep.json?.report?.status === "PAID", "both reports in the batch settle to PAID", { mPoll: mPoll.json, mRep: mRep.json, st: mRep.status });
  const dupAct = await api("POST", "/api/programs", { name: "Dup funding", slug: `e2e-dupfund-${Date.now()}`, scope: [{ name: "Pool", address: ADDR(2) }], rewardTiers: { CRITICAL: "1", HIGH: "1", MEDIUM: "1", LOW: "1" }, allocatedBudget: "100" }, userS.token);
  ok((await api("POST", `/api/programs/${dupAct.json.program.id}/activate`, { fundingTxHash: "0x" + "11".repeat(32) }, userS.token)).json.code === "FUNDING_TX_ALREADY_USED", "reusing a fundingTxHash for another program → 409");

  // ---------- F-10: pagination + F-11: approval chain endpoint ----------
  const pg1 = await api("GET", "/api/reports?limit=1");
  ok(pg1.json.reports.length === 1 && typeof pg1.json.nextCursor === "string", "reports list supports limit + nextCursor", pg1.json.nextCursor);
  const pg2 = await api("GET", `/api/reports?limit=1&cursor=${pg1.json.nextCursor}`);
  ok(pg2.json.reports.length === 1 && pg2.json.reports[0].id !== pg1.json.reports[0].id, "cursor returns the next page without overlap", pg2.json);
  ok((await api("GET", "/api/approval")).status === 401, "approval trail requires staff session");
  const appr = await api("GET", "/api/approval?limit=5", undefined, leadS.token);
  ok(appr.status === 200 && appr.json.trail.chainValid === true && appr.json.trail.count > 0 && /^[0-9a-f]{64}$/.test(appr.json.trail.headHash), "approval hash chain verifies + head hash exposed for anchoring", appr.json.trail.headHash);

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
