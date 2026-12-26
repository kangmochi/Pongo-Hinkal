// UI smoke test via raw CDP (chrome-headless-shell + Node WebSocket)
const PORT = 9223;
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

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });

// ---------- 1. Dashboard: payout Mode A via UI ----------
await send("Page.navigate", { url: "http://127.0.0.1:3100/dashboard" });
await sleep(2500);
// the browser profile may keep a role from a previous run → reset to default FINANCE
await evalJs("localStorage.removeItem('pongo_role'); localStorage.removeItem('pongo_address'); location.reload();");
await sleep(3000);
check((await evalJs("document.body.innerText.includes('Triage & embargo queue')")), "dashboard loads");
const cbCount = await evalJs("document.querySelectorAll('input[type=checkbox][aria-label^=\"Select report\"]').length");
check(cbCount >= 1, `READY report checkboxes rendered (${cbCount})`);
await evalJs("document.querySelector('input[type=checkbox][aria-label^=\"Select report\"]').click()");
await sleep(400);
check((await evalJs("document.body.innerText.includes('1 selected')")), "checkbox selects report (1 selected)");
await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('EXECUTE PAYOUT')); b.click(); })()`);
await sleep(2500);
const afterPay = await evalJs("document.body.innerText");
check(afterPay.includes("scheduleId:") && afterPay.includes("PENDING"), "Mode A payout executed from UI → PENDING + scheduleId");
// poll twice
for (let i = 0; i < 2; i++) {
  await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('POLL STATUS')); if(b) b.click(); })()`);
  await sleep(1800);
}
check((await evalJs("document.body.innerText.includes('COMPLETED')")), "POLL STATUS updates payout to COMPLETED");

// ---------- 2. Dashboard: triage role gate ----------
await send("Page.reload");
await sleep(3000);
await evalJs(`(() => { const row=[...document.querySelectorAll('tbody tr')].find(tr=>tr.innerText.includes('SUBMITTED')); row.click(); })()`);
await sleep(1500);
check((await evalJs("document.body.innerText.includes('REPORT DETAIL')")), "row click opens report drawer");
// default role FINANCE → START_TRIAGE must be rejected
await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('START TRIAGE')); b.click(); })()`);
await sleep(1500);
check((await evalJs("document.body.innerText.includes('not allowed') || document.body.innerText.includes('ROLE_NOT_ALLOWED')")), "FINANCE START_TRIAGE rejected (error toast)");
// switch role → SECURITY_LEAD, retry
await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='SECURITY_LEAD'); b.click(); })()`);
await sleep(400);
await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('START TRIAGE')); b.click(); })()`);
await sleep(2000);
check((await evalJs("document.body.innerText.includes('Triage START_TRIAGE succeeded') || document.body.innerText.includes('TRIAGING')")), "SECURITY_LEAD START_TRIAGE succeeded");

// ---------- 3. Program page: submit report form ----------
await send("Page.navigate", { url: "http://127.0.0.1:3100/" });
await sleep(2500);
await evalJs(`(() => { const a=[...document.querySelectorAll('a')].find(x=>x.textContent.includes('CoinSwap DEX')); a.click(); })()`);
await sleep(3000);
check((await evalJs("document.body.innerText.includes('Submit a report')")), "program page opens from landing");
await evalJs(`(() => {
  const set=(el,v)=>{const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value'); d.set.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true}));};
  set(document.querySelector('input[placeholder^="Reentrancy in withdraw"]'), 'UI smoke test — missing access control');
  set(document.querySelector('textarea[placeholder^="1. Deploy attacker"]'), 'Reproduction steps: call setOwner() without a msg.sender check from an attacker contract.');
  set(document.querySelector('input[placeholder="0x…"]'), '0x0000000000000000000000000000000000000777');
})()`);
await sleep(300);
await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('SUBMIT REPORT')); b.click(); })()`);
await sleep(2500);
check((await evalJs("document.body.innerText.includes('Report saved')")), "submit report via UI succeeds (status SUBMITTED)");

// ---------- 4. Audit page: viewing key ----------
await send("Page.navigate", { url: "http://127.0.0.1:3100/audit" });
await sleep(2500);
await evalJs(`(() => {
  const el=document.querySelector('input[placeholder="0x…"]');
  const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value'); d.set.call(el,'0x'+'ab'.repeat(32)); el.dispatchEvent(new Event('input',{bubbles:true}));
})()`);
await sleep(300);
await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('VERIFY READ-ONLY')); b.click(); })()`);
await sleep(2000);
const auditText = await evalJs("document.body.innerText");
check(auditText.includes("KEY ACCEPTED") && auditText.includes("Public payout ledger"), "audit verify viewing key → KEY ACCEPTED + ledger");

const fails = results.filter(([c]) => !c).length;
console.log(`\nUI SMOKE: ${results.length - fails}/${results.length} passed`);
ws.close();
process.exit(fails ? 1 : 0);
