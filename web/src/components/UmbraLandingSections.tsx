"use client";

import { useEffect, useState } from "react";

const TERM_LINES = [
  { kind: "cmd", text: "$ pongo shield --chain 56 --token USDT --amount 5000" },
  { kind: "out", text: "  shielded into Hinkal core 0x7cb6…1Cfa4 · private balance updated" },
  { kind: "cmd", text: "$ pongo payout --report #PO-204 --mode batch --split 80/20" },
  { kind: "out", text: "  embargo cleared · scheduleId sch_9f2a…c04 · relayer processing" },
  { kind: "cmd", text: "$ pongo audit --viewing-key 0xab…cd --read-only" },
  { kind: "out", text: "  balances verified · spending rejected · 0 link to treasury" },
];

const MODE_SPECS = {
  modeA: {
    sdk: "depositAndWithdraw()",
    destination: "Fresh public BNB address",
    tracking: "checkSendTransactionStatus(scheduleId)",
    note: "Best for multi-recipient Finder + Triager splits where researchers do not need a Hinkal account.",
  },
  modeB: {
    sdk: "transfer() / depositForOther()",
    destination: "Hinkal private balance (raw recipientInfo)",
    tracking: "On-chain receipt confirmations (≥2 blocks)",
    note: "Funds remain fully inside the researcher's Hinkal shielded pool with no public address collected.",
  },
};

export function UmbraConsoleAndSpecs() {
  const [visibleLines, setVisibleLines] = useState(TERM_LINES.length);
  const [cfg, setCfg] = useState<"modeA" | "modeB">("modeA");

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    setVisibleLines(1);
    let step = 1;
    const lineTimer = setInterval(() => {
      step += 1;
      setVisibleLines(step);
      if (step >= TERM_LINES.length) clearInterval(lineTimer);
    }, 450);

    return () => {
      clearInterval(lineTimer);
    };
  }, []);

  const activeSpec = MODE_SPECS[cfg];

  return (
    <>
      {/* SECTION 01 — LIVE SETTLEMENT CONSOLE */}
      <section id="console" className="landing-sec">
        <div className="wrap relative">
          <span className="ghost-num" aria-hidden="true">01</span>
          <div className="rail reveal">
            <span className="ix">01</span>
            <span>CONSOLE — PRIVATE SETTLEMENT</span>
            <span className="hidden sm:inline">BNB MAINNET 56 · HINKAL SDK</span>
          </div>

          <div className="max-w-[660px] mb-10 reveal">
            <h2 className="font-editorial text-[36px] sm:text-[50px] leading-[1.1] tracking-[-0.02em]">
              A silent vault that settles <em className="font-editorial-italic text-[#ebae7e]">without a trace</em>
            </h2>
            <p className="mt-3 text-[15.5px] font-light text-[#8294a8]">
              Preview of Pongo&apos;s Hinkal settlement flow — shield, embargo, batch payout, and read-only audit.{" "}
              <span className="demo-tag ml-1">SETTLEMENT PREVIEW</span>
            </p>
          </div>

          <div className="glass glass-edge tilt-card p-6 sm:p-8 grid lg:grid-cols-[1.25fr_0.9fr] gap-7 reveal">
            {/* Left Terminal */}
            <div className="rounded-2xl border border-[#8294a8]/20 bg-[#060e24]/80 p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between border-b border-[#8294a8]/15 pb-3 mb-4 font-mono text-[11px] text-[#8294a8]">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#e66c27]/75" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#ebae7e]/65" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#8294a8]/50" />
                  <span className="ml-2">pongo-hinkal — bsc-56</span>
                </div>
                <span className="text-[#6ee7b7]">● RUNNING</span>
              </div>

              <div className="font-mono text-[12px] sm:text-[12.5px] leading-[1.95] space-y-1 min-h-[190px]">
                {TERM_LINES.slice(0, visibleLines).map((l, idx) => (
                  <p key={idx} className={l.kind === "cmd" ? "text-[#f8f1ea]" : "text-[#ebae7e]/85"}>
                    {l.text}
                  </p>
                ))}
                <span className="inline-block h-3.5 w-2 bg-[#e66c27] align-middle animate-pulse" aria-hidden="true" />
              </div>
            </div>

            {/* Right Payout Receipt & Embargo Card */}
            <div className="rounded-2xl border border-[#ebae7e]/22 bg-[#060e24]/70 p-5 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#8294a8]">
                    REPORT #PO-204 · <span className="text-[#ff9e66]">CRITICAL</span>
                  </span>
                  <span className="pill pill-ready">EMBARGO CLEARED</span>
                </div>

                <div className="mt-3.5 flex items-baseline justify-between gap-2">
                  <p className="font-editorial text-[36px] leading-none text-[#f8f1ea]">
                    5,000 <span className="font-mono text-xs text-[#ebae7e]">USDT</span>
                  </p>
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#8294a8]">
                    PRIVATE BATCH · MODE A
                  </span>
                </div>

                <div className="mt-5 space-y-3 font-mono text-[11px]">
                  <div>
                    <div className="flex items-center justify-between text-[#f8f1ea]/90 mb-1.5">
                      <span>FINDER SPLIT · 80%</span>
                      <span className="text-[#ebae7e]">4,000 USDT</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#0a1633] overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-[#ebae7e] to-[#e66c27] w-[80%]" />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[#f8f1ea]/80 mb-1.5">
                      <span>TRIAGER SPLIT · 20%</span>
                      <span className="text-[#8294a8]">1,000 USDT</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#0a1633] overflow-hidden">
                      <div className="h-full rounded-full bg-[#8294a8]/75 w-[20%]" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t border-[#8294a8]/18 pt-4 space-y-2.5 font-mono text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#8294a8]">TREASURY ↔ RECIPIENT</span>
                  <span className="text-[#6ee7b7]">0 ON-CHAIN LINK</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#8294a8]">HINKAL SCHEDULE</span>
                  <span className="text-[#ebae7e]">sch_9f2a…c04 · SETTLED</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#8294a8]">VIEWING KEY AUDIT</span>
                  <span className="text-[#6ee7b7]">READ-ONLY VERIFIED</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 02 — SPECS */}
      <section id="specs" className="landing-sec pt-0!">
        <div className="wrap relative">
          <div className="rail reveal">
            <span className="ix">02</span>
            <span>SPECS — ARCHITECTURE TARGETS</span>
            <span className="hidden sm:inline">HINKAL SDK 0.4.2</span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-[#8294a8]/22 reveal">
            {[
              { v: "Chain 56", u: "BSC MAINNET", l: "Canonical Hinkal contracts verified on-chain" },
              { v: "2 Modes", u: "A + B1/B2", l: "Batch private routing & direct shielded transfer" },
              { v: "EIP-191", u: "SIGNED RBAC", l: "Wallet-signed roles, splits & SHA-256 approval trail" },
              { v: "0 Custodial", u: "NON-CUSTODIAL", l: "No custom fund-holding smart contracts" },
            ].map((s, idx) => (
              <div
                key={s.v}
                className={`p-6 sm:p-7 ${idx % 2 === 0 ? "border-r border-[#8294a8]/18" : ""} ${idx < 2 ? "border-b lg:border-b-0" : ""} ${idx < 3 ? "lg:border-r border-[#8294a8]/18" : ""}`}
              >
                <p className="font-mono text-[10px] tracking-[0.14em] uppercase text-[#ebae7e]">{s.u}</p>
                <p className="font-editorial text-[34px] sm:text-[42px] leading-tight text-[#f8f1ea] mt-2">{s.v}</p>
                <p className="text-[13.5px] font-light text-[#8294a8] mt-2 leading-snug">{s.l}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 03 — PUBLIC VAULTS VS PONGO */}
      <section className="landing-sec pt-0!">
        <div className="wrap relative">
          <span className="ghost-num" aria-hidden="true">03</span>
          <div className="rail reveal">
            <span className="ix">03</span>
            <span>COMPARISON — PUBLIC VS CONFIDENTIAL</span>
            <span className="hidden sm:inline">ZERO ON-CHAIN LINK</span>
          </div>

          <div className="max-w-[660px] mb-10 reveal">
            <h2 className="font-editorial text-[36px] sm:text-[50px] leading-[1.1] tracking-[-0.02em]">
              Privacy isn&apos;t hiding — it&apos;s <em className="font-editorial-italic text-[#ebae7e]">protecting the defenders</em>
            </h2>
          </div>

          <div className="grid md:grid-cols-2 gap-6 reveal">
            {/* Ghost dashed card */}
            <div className="rounded-[20px] border border-dashed border-[#8294a8]/30 bg-transparent p-7 sm:p-8">
              <div className="flex items-center justify-between mb-6">
                <h3 className="font-editorial text-[26px] text-[#f8f1ea]/75">Conventional Platforms</h3>
                <span className="pill pill-low">STATUS QUO</span>
              </div>
              <ul className="space-y-3.5 text-[14.5px] font-light text-[#8294a8]">
                <li className="flex gap-3"><span className="font-mono text-[#e66c27]">×</span><span>Public multisig payouts directly link protocol treasuries to white-hat wallets on BscScan.</span></li>
                <li className="flex gap-3"><span className="font-mono text-[#e66c27]">×</span><span>Visible vault balances expose operational treasury size and patch timing.</span></li>
                <li className="flex gap-3"><span className="font-mono text-[#e66c27]">×</span><span>Multi-recipient splits leak exact per-finder and triager payout amounts.</span></li>
                <li className="flex gap-3"><span className="font-mono text-[#e66c27]">×</span><span>Tax compliance forces researchers to dox their entire public wallet history.</span></li>
              </ul>
            </div>

            {/* Liquid glass lead card */}
            <div className="glass glass-edge tilt-card p-7 sm:p-8">
              <div className="flex items-center justify-between mb-6">
                <h3 className="font-editorial text-[26px] text-[#f8f1ea]">Pongo × Hinkal</h3>
                <span className="pill pill-ready">CONFIDENTIAL</span>
              </div>
              <ul className="space-y-3.5 text-[14.5px] font-light text-[#f8f1ea]/88">
                <li className="flex gap-3"><span className="font-mono text-[#6ee7b7]">✓</span><span>Treasury-to-researcher graph severed via Hinkal private routing or shielded transfers.</span></li>
                <li className="flex gap-3"><span className="font-mono text-[#6ee7b7]">✓</span><span>App-layer embargo queue holds payouts behind releaseAt until the patch is live.</span></li>
                <li className="flex gap-3"><span className="font-mono text-[#6ee7b7]">✓</span><span>Finder + Triager splits settle privately without exposing per-person amounts in public APIs.</span></li>
                <li className="flex gap-3"><span className="font-mono text-[#6ee7b7]">✓</span><span>Read-only Hinkal viewing keys enable selective tax &amp; internal audit verification.</span></li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 04 — PAYOUT MODES SEGMENTED CONFIG */}
      <section className="landing-sec pt-0!">
        <div className="wrap relative">
          <span className="ghost-num" aria-hidden="true">04</span>
          <div className="rail reveal">
            <span className="ix">04</span>
            <span>SETTLEMENT — TWO DEPTHS OF PRIVACY</span>
            <span className="hidden sm:inline">MODE A &amp; MODE B</span>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-6 mb-8 reveal">
            <div>
              <h2 className="font-editorial text-[36px] sm:text-[50px] leading-[1.1] tracking-[-0.02em]">
                Two <em className="font-editorial-italic text-[#ebae7e]">payout rails</em>
              </h2>
              <p className="mt-2 text-[15px] font-light text-[#8294a8]">
                Same audited triage workflow — researchers pick how they want to receive funds.
              </p>
            </div>

            <div className="inline-flex rounded-full border border-[#ebae7e]/30 bg-[#060e24]/80 p-1">
              <button
                type="button"
                aria-pressed={cfg === "modeA"}
                onClick={() => setCfg("modeA")}
                className={`rounded-full px-4 py-2 font-mono text-[11px] uppercase tracking-[0.1em] transition-all cursor-pointer ${
                  cfg === "modeA" ? "bg-[#e66c27] text-[#fff8f2] font-medium" : "text-[#8294a8] hover:text-[#f8f1ea]"
                }`}
              >
                Mode A · Batch Routing
              </button>
              <button
                type="button"
                aria-pressed={cfg === "modeB"}
                onClick={() => setCfg("modeB")}
                className={`rounded-full px-4 py-2 font-mono text-[11px] uppercase tracking-[0.1em] transition-all cursor-pointer ${
                  cfg === "modeB" ? "bg-[#e66c27] text-[#fff8f2] font-medium" : "text-[#8294a8] hover:text-[#f8f1ea]"
                }`}
              >
                Mode B · Shielded Balance
              </button>
            </div>
          </div>

          <div className="glass glass-edge tilt-card overflow-hidden reveal">
            <div className="grid md:grid-cols-3 border-b border-[#8294a8]/18">
              <div className="p-6 border-b md:border-b-0 md:border-r border-[#8294a8]/18">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8294a8]">Hinkal SDK Method</p>
                <p className="font-mono text-[15px] text-[#ebae7e] mt-2 break-all">{activeSpec.sdk}</p>
              </div>
              <div className="p-6 border-b md:border-b-0 md:border-r border-[#8294a8]/18">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8294a8]">Destination</p>
                <p className="text-[15px] text-[#f8f1ea] mt-2">{activeSpec.destination}</p>
              </div>
              <div className="p-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8294a8]">Finality Tracking</p>
                <p className="font-mono text-[13px] text-[#6ee7b7] mt-2 break-all">{activeSpec.tracking}</p>
              </div>
            </div>
            <div className="px-6 py-4 bg-[#060e24]/45 text-[13.5px] font-light text-[#8294a8]">
              {activeSpec.note}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export function UmbraFaqSection() {
  return (
    <section id="faq" className="landing-sec pt-0!">
      <div className="wrap max-w-[760px]!">
        <div className="rail reveal">
          <span className="ix">07</span>
          <span>FAQ — TECHNICAL CLARITY</span>
          <span className="hidden sm:inline">HONEST BY DESIGN</span>
        </div>

        <h2 className="font-editorial text-[36px] sm:text-[46px] text-center mb-10 reveal">
          Questions you&apos;ll <em className="font-editorial-italic text-[#ebae7e]">ask</em>
        </h2>

        <div className="kfaq reveal">
          <details open>
            <summary>
              <span>Does Pongo hold protocol funds in a custom smart contract?</span>
              <span className="pm">+</span>
            </summary>
            <p className="mt-3 text-[15px] font-light text-[#8294a8] leading-relaxed">
              No. Pongo never deploys a custom fund-holding vault. Protocol funds stay inside the organization&apos;s own Hinkal private balance on BNB Smart Chain mainnet (chain 56); Pongo handles app-layer budget bookkeeping, triage, and embargo gating.
            </p>
          </details>

          <details>
            <summary>
              <span>How is the embargo different from Hinkal&apos;s txCompletionTime?</span>
              <span className="pm">+</span>
            </summary>
            <p className="mt-3 text-[15px] font-light text-[#8294a8] leading-relaxed">
              The embargo (<code className="font-mono text-xs text-[#ebae7e]">releaseAt</code>) is an app-layer queue + role approval gate that holds payouts until the vulnerability patch is shipped. <code className="font-mono text-xs text-[#ebae7e]">txCompletionTime</code> is strictly the Hinkal relayer completion deadline once Finance executes a payout.
            </p>
          </details>

          <details>
            <summary>
              <span>Do white-hat researchers need a Hinkal account to get paid?</span>
              <span className="pm">+</span>
            </summary>
            <p className="mt-3 text-[15px] font-light text-[#8294a8] leading-relaxed">
              Not required. With Mode A (<code className="font-mono text-xs text-[#ebae7e]">depositAndWithdraw</code>), researchers supply a fresh public BNB address and receive privately routed funds with no link to the treasury. Researchers who want funds to stay shielded can choose Mode B with their raw Hinkal <code className="font-mono text-xs text-[#ebae7e]">recipientInfo</code>.
            </p>
          </details>

          <details>
            <summary>
              <span>Can an auditor spend funds using a viewing key?</span>
              <span className="pm">+</span>
            </summary>
            <p className="mt-3 text-[15px] font-light text-[#8294a8] leading-relaxed">
              Never. Hinkal&apos;s nullifying key initializes a strictly read-only session: <code className="font-mono text-xs text-[#ebae7e]">getTotalBalances()</code> works, while <code className="font-mono text-xs text-[#ebae7e]">transfer()</code> and <code className="font-mono text-xs text-[#ebae7e]">getRecipientInfo()</code> throw <code className="font-mono text-xs text-[#ebae7e]">No signature provided</code>.
            </p>
          </details>
        </div>
      </div>
    </section>
  );
}
