"use client";

import { useState } from "react";
import { apiCall, fmtUnits, timeAgo } from "@/components/ui";
import { CornerBrackets, Crosshair, MonoBadge, SectionRail } from "@/components/HudPrimitives";

type AuditResult = {
  state: "FORMAT_VALID" | "INITIALIZED" | "BALANCES_VERIFIED";
  formatValid: boolean;
  initialized: boolean;
  balancesVerified: boolean;
  adapter: string;
  chainId: number;
  note: string | null;
  privateBalances: { chainId: number; token: string; balance: string }[];
  error: string | null;
  publicPayoutLedger: {
    id: string;
    programId: string;
    mode: string;
    totalAmount: string;
    tokenAddress: string;
    txHash: string | null;
    depositTxHash: string | null;
    createdAt: string;
  }[];
};

export default function AuditPage() {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<AuditResult | null>(null);

  const verify = async () => {
    setErr(null);
    setResult(null);
    if (!/^0x[a-fA-F0-9]{64}$/.test(key.trim())) {
      setErr("Viewing key must be 0x + 64 hex chars (32 bytes)");
      return;
    }
    if (/^0x0{64}$/.test(key.trim())) {
      setErr("All-zero key is not a valid viewing key");
      return;
    }
    setBusy(true);
    try {
      const res = await apiCall<AuditResult>("/api/audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ viewingKey: key.trim() }),
      });
      setResult(res);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const verified = result?.balancesVerified === true;

  return (
    <div>
      <SectionRail index="01" total="02" label="SELECTIVE DISCLOSURE" />
      <div className="mx-auto max-w-[1200px] border-x border-[#ebeafa]/[0.08]">
        <section className="px-5 sm:px-8 pt-10 pb-10 border-b border-[#ebeafa]/[0.08]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-[660px]">
              <MonoBadge>READ-ONLY AUDIT · CANNOT SPEND</MonoBadge>
              <h1 className="mt-4 text-3xl sm:text-5xl font-medium leading-[1.08] tracking-[-0.02em] text-hero-grad">
                Viewing key <span className="text-ai-grad">verifier</span>
              </h1>
              <p className="mt-4 text-[15px] font-light leading-relaxed text-[#ededf8]/65">
                For tax or internal audit, share a <span className="font-normal text-[#ededf8]">viewing key</span> (Hinkal nullifying key) — never your private key.
                A read-only session can inspect private balances but <span className="font-normal text-[#ededf8]">cannot spend</span> funds. The key is sent in the POST body, never in a URL.
              </p>
            </div>
            <span className="pill pill-critical">READ-ONLY · NO SPEND ACCESS</span>
          </div>

          <div className="bracket-box hud-card p-5 sm:p-6 mt-8 max-w-[820px]">
            <CornerBrackets />
            <label>
              <span className="hlabel">Viewing key (nullifying key, 0x + 64 hex)</span>
              <input
                className="hinput font-mono text-[13px]"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="0x…"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <div className="flex flex-wrap items-center gap-3 mt-4">
              <button className="hbtn hbtn-primary" onClick={verify} disabled={busy}>
                {busy ? "VERIFYING…" : "VERIFY READ-ONLY ▸"}
              </button>
              <span className="font-mono text-[11px] text-[#ededf8]/50">
                from hinkal.getNullifyingKey() in the owner&apos;s wallet session
              </span>
            </div>
            {err && <p className="font-mono text-xs border border-[#ff2e58]/50 bg-[#ff2e58]/10 px-3 py-2 text-[#ff8aa1] mt-3.5">✕ {err}</p>}
          </div>
        </section>

        {result && (
          <section className="relative px-5 sm:px-8 py-8 grid gap-6">
            <Crosshair className="absolute -left-[5px] -top-[5px]" />
            <Crosshair className="absolute -right-[5px] -top-[5px]" />

            <div className="flex flex-wrap items-center gap-2">
              {verified ? (
                <span className="pill pill-ready">BALANCES VERIFIED</span>
              ) : result.state === "INITIALIZED" ? (
                <span className="pill pill-medium">INITIALIZED - NO BALANCE PROOF YET</span>
              ) : (
                <span className="pill pill-triaging">FORMAT VALID - NOT CRYPTOGRAPHICALLY VERIFIED</span>
              )}
              <span className={`pill ${result.adapter === "sdk" ? "pill-ready" : "pill-mock"}`}>ADAPTER · {result.adapter.toUpperCase()}</span>
              <span className="pill pill-low">CHAIN {result.chainId}</span>
              {result.note && <span className="text-[12px] font-light text-[#ededf8]/60">{result.note}</span>}
            </div>

            <div className="bracket-box hud-card p-5">
              <CornerBrackets />
              <div className="flex items-center gap-2.5 mb-3">
                <span className="h-2 w-2 rounded-full bg-[#9eb7f8] shadow-[0_0_8px_#9eb7f8]" />
                <h2 className="text-lg font-medium text-[#ededf8]">Private balances</h2>
              </div>
              {result.error && <p className="font-mono text-xs text-[#ff8aa1] mb-2">⚠ {result.error}</p>}
              {!verified ? (
                <p className="text-sm font-light text-[#ededf8]/62 leading-relaxed">
                  {result.state === "INITIALIZED"
                    ? "The read-only session initialised, but no non-zero private balance was found, so ownership of funds is not proven yet."
                    : result.adapter === "mock"
                      ? "Mock adapter cannot verify a viewing key cryptographically; only the key format was checked. Balances are shown once HINKAL_ADAPTER=sdk."
                      : "The key format is valid but the read-only session could not be initialised, so no balances are claimed."}
                </p>
              ) : result.privateBalances.length === 0 ? (
                <p className="text-sm font-light text-[#ededf8]/60">No non-zero private balances for this key on this chain.</p>
              ) : (
                <table className="htable">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Private balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.privateBalances.map((b) => (
                      <tr key={b.token}>
                        <td className="font-mono text-[11px] break-all text-[#ededf8]/75">{b.token}</td>
                        <td className="font-mono font-medium text-[#00ffd5]">{fmtUnits(b.balance, 18, 4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="bracket-box hud-card p-5 overflow-hidden">
              <CornerBrackets />
              <h2 className="text-lg font-medium text-[#ededf8] mb-3.5">Public payout ledger</h2>
              {result.publicPayoutLedger.length === 0 ? (
                <p className="text-sm font-light text-[#ededf8]/58">No COMPLETED payouts on this chain yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="htable min-w-[620px]">
                    <thead>
                      <tr>
                        <th>Payout</th>
                        <th>Mode</th>
                        <th>Amount</th>
                        <th>Tx</th>
                        <th>When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.publicPayoutLedger.map((p) => (
                        <tr key={p.id}>
                          <td className="font-mono text-[11px] font-medium text-[#ededf8]">#{p.id.slice(-6).toUpperCase()}</td>
                          <td className="font-mono text-[11px] text-[#ededf8]/70">{p.mode.replaceAll("_", " ")}</td>
                          <td className="font-mono text-[12px] font-medium whitespace-nowrap text-[#ffd86b]">{fmtUnits(p.totalAmount, 18, 2)} USDT</td>
                          <td className="font-mono text-[10px] break-all max-w-[200px] text-[#ededf8]/55">{p.txHash ?? p.depositTxHash ?? "-"}</td>
                          <td className="font-mono text-[11px] text-[#ededf8]/50 whitespace-nowrap">{timeAgo(p.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-[12px] font-light text-[#ededf8]/50 mt-4 leading-snug">
                The public ledger only holds payout metadata (mode, total, tx hash) — recipients and per-person splits are never shown.
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
