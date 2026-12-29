// UI smoke test via raw CDP (chrome-headless-shell + Node WebSocket).
// Requires: server on :3100 with PONGO_DEMO_MODE=1 and a fresh seeded demo DB.
const PORT = process.env.CDP_PORT || 9223;
const APP = process.env.APP_URL || "http://127.0.0.1:3100";
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const list = await (await fetch(`${base}/json`)).json();
const page = list.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
});
const send = (method, params = {}) =>
  new Promise((res) => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
const evalJs = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
  return r.result?.result?.value;
};
const results = [];
const check = (cond, label) => {
  results.push([cond, label]);
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
};
const clickButton = (text, exact = false) =>
  evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x => ${exact ? `x.textContent.trim() === ${JSON.stringify(text)}` : `x.textContent.includes(${JSON.stringify(text)})`}); if(!b) return false; b.click(); return true; })()`);

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });

// ---------- 1. Dashboard: sign in as FINANCE (demo mode) ----------
await send("Page.navigate", { url: `${APP}/dashboard` });
await sleep(3000);
check(await evalJs("document.body.innerText.includes('Triage & embargo queue')"), "dashboard loads (public view)");
check(await evalJs("document.body.innerText.includes('STAFF SIGN-IN REQUIRED')"), "anonymous dashboard says staff sign-in required");
await clickButton("SIGN IN");
await sleep(600);
check(await evalJs("document.body.innerText.includes('SIGN IN TO PONGO')"), "sign-in modal opens");
await clickButton("DEMO: FINANCE");
await sleep(1800);
check(await evalJs("document.body.innerText.includes('FINANCE ·')"), "demo FINANCE session active");

// ---------- 2. Mode A payout from UI ----------
const cbCount = await evalJs("document.querySelectorAll('input[type=checkbox][aria-label^=\"Select report\"]').length");
check(cbCount >= 1, `READY report checkboxes rendered (${cbCount})`);
await evalJs("document.querySelector('input[type=checkbox][aria-label^=\"Select report\"]').click()");
await sleep(400);
check(await evalJs("document.body.innerText.includes('1 selected')"), "checkbox selects report (1 selected)");
await clickButton("EXECUTE PAYOUT");
await sleep(2500);
const afterPay = await evalJs("document.body.innerText");
check(afterPay.includes("scheduleId:") && afterPay.includes("PENDING"), "Mode A payout executed from UI → PENDING + scheduleId");
for (let i = 0; i < 4; i++) {
  await clickButton("POLL / VERIFY RECEIPT");
  await sleep(1600);
}
check(await evalJs("document.body.innerText.includes('COMPLETED')"), "POLL / VERIFY → payout COMPLETED");

// ---------- 3. Role gate in UI: FINANCE cannot START TRIAGE ----------
await send("Page.reload");
await sleep(3000);
await evalJs(`(() => { const row=[...document.querySelectorAll('tbody tr')].find(tr=>tr.innerText.includes('SUBMITTED')); if(row) row.click(); })()`);
await sleep(1500);
check(await evalJs("document.body.innerText.includes('REPORT DETAIL')"), "row click opens report drawer");
const finDisabled = await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('START TRIAGE')); return b ? b.disabled : null; })()`);
check(finDisabled === true, "FINANCE session sees START TRIAGE disabled (server also enforces 403)");

// ---------- 4. Sign out, sign in as SECURITY_LEAD, run triage ----------
await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x => (x.getAttribute('title')||'').includes('open wallet menu')); if(b) b.click(); })()`);
await sleep(300);
await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x => (x.getAttribute('title')||'').includes('click to sign out')); b.click(); })()`);
await sleep(1200);
check(await evalJs("document.body.innerText.includes('STAFF SIGN-IN REQUIRED')"), "sign out returns to anonymous view");
await clickButton("SIGN IN", true);
await sleep(600);
await clickButton("DEMO: SECURITY LEAD");
await sleep(1800);
check(await evalJs("document.body.innerText.includes('SECURITY_LEAD ·')"), "demo SECURITY_LEAD session active");
await send("Page.reload");
await sleep(3000);
await evalJs(`(() => { const row=[...document.querySelectorAll('tbody tr')].find(tr=>tr.innerText.includes('SUBMITTED')); row.click(); })()`);
await sleep(1500);
const leadEnabled = await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('START TRIAGE')); return b ? !b.disabled : null; })()`);
check(leadEnabled === true, "SECURITY_LEAD session enables START TRIAGE");
await clickButton("START TRIAGE");
await sleep(2000);
check(await evalJs("document.body.innerText.includes('Triage START_TRIAGE succeeded') || document.body.innerText.includes('TRIAGING')"), "SECURITY_LEAD START_TRIAGE succeeds");

// ---------- 5. Program page: submit report (signed session) ----------
await send("Page.navigate", { url: `${APP}/` });
await sleep(2500);
await evalJs(`(() => { const a=[...document.querySelectorAll('a')].find(x=>x.textContent.includes('CoinSwap DEX')); a.click(); })()`);
await sleep(3000);
check(await evalJs("document.body.innerText.includes('Submit a report')"), "program page opens from landing");
await evalJs(`(() => {
  const set=(el,v)=>{const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value'); d.set.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true}));};
  set(document.querySelector('input[placeholder^="Reentrancy in withdraw"]'), 'UI smoke test — missing access control');
  set(document.querySelector('textarea[placeholder^="1. Deploy attacker"]'), 'Reproduction steps: call setOwner() without a msg.sender check from an attacker contract.');
})()`);
await sleep(300);
await clickButton("SUBMIT REPORT");
await sleep(2500);
check(await evalJs("document.body.innerText.includes('Report saved')"), "submit report via UI succeeds (status SUBMITTED)");

// ---------- 6. Audit page: viewing key via POST body ----------
await send("Page.navigate", { url: `${APP}/audit` });
await sleep(2500);
await evalJs(`(() => {
  const el=document.querySelector('input[placeholder="0x…"]');
  const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value'); d.set.call(el,'0x'+'ab'.repeat(32)); el.dispatchEvent(new Event('input',{bubbles:true}));
})()`);
await sleep(300);
await clickButton("VERIFY READ-ONLY");
await sleep(2000);
const auditText = await evalJs("document.body.innerText");
check(auditText.includes("FORMAT VALID") && auditText.includes("Public payout ledger") && !auditText.includes("KEY ACCEPTED"), "audit shows FORMAT VALID (not accepted) + ledger");

const fails = results.filter(([c]) => !c).length;
console.log(`\nUI SMOKE: ${results.length - fails}/${results.length} passed`);
ws.close();
process.exit(fails ? 1 : 0);
