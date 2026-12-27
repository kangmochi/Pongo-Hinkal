"use client";

import { useState } from "react";
import { KeyIcon, ShieldLockIcon } from "@/components/Doodles";
import { apiCall, fmtUnits, timeAgo } from "@/components/ui";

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
      <section className="px-4 sm:px-6 pt-6 pb-8 border-b-[2.5px] border-ink">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-[640px]">
            <p className="font-mono text-[11px] font-bold tracking-[0.15em] uppercase text-ink/60">Selective disclosure</p>
            <h1 className="font-display text-3xl sm:text-5xl mt-1 leading-none">
              Viewing key <span className="hl">verifier</span>
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed">
              For tax or internal audit, share a <b>viewing key</b> (Hinkal nullifying key) - never your private key.
              A read-only session can read private balances but <b>cannot spend</b> funds. The key is sent in the POST body, never in a URL.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <KeyIcon size={44} />
            <span className="stamp stamp-coral rotate-[-6deg]!">READ-ONLY · CANNOT SPEND</span>
          </div>
        </div>

        <div className="zcard p-4 sm:p-5 mt-6 max-w-[820px]">
          <label>
            <span className="zlabel">Viewing key (nullifying key, 0x + 64 hex)</span>
            <input className="zinput font-mono text-[13px]" value={key} onChange={(e) => setKey(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" />
          </label>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <button className="zbtn zbtn-lime" onClick={verify} disabled={busy}>{busy ? "VERIFYING…" : "VERIFY READ-ONLY ▸"}</button>
            <span className="font-mono text-[11px] text-ink/65">from hinkal.getNullifyingKey() in the owner&apos;s wallet session</span>
          </div>
          {err && <p className="text-sm font-bold border-2 border-ink rounded-md px-2 py-1 bg-coral/30 mt-3">✕ {err}</p>}
        </div>
      </section>

      {result && (
        <section className="px-4 sm:px-6 py-7 grid gap-5">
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
            {result.note && <span className="text-[12px] text-ink/70">{result.note}</span>}
          </div>

          <div className="zcard p-4">
            <div className="flex items-center gap-2 mb-3">
              <ShieldLockIcon size={26} />
              <h2 className="font-display text-xl">Private balances</h2>
            </div>
            {result.error && <p className="text-sm text-coral font-bold mb-2">⚠ {result.error}</p>}
            {!verified ? (
              <p className="text-sm text-ink/70">
                {result.state === "INITIALIZED"
                  ? "The read-only session initialised, but no non-zero private balance was found, so ownership of funds is not proven yet."
                  : result.adapter === "mock"
                    ? "Mock adapter cannot verify a viewing key cryptographically; only the key format was checked. Balances are shown once HINKAL_ADAPTER=sdk."
                    : "The key format is valid but the read-only session could not be initialised, so no balances are claimed."}
              </p>
            ) : result.privateBalances.length === 0 ? (
              <p className="text-sm text-ink/70">No non-zero private balances for this key on this chain.</p>
            ) : (
              <table className="ztable">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Private balance</th>
                  </tr>
                </thead>
                <tbody>
                  {result.privateBalances.map((b) => (
                    <tr key={b.token}>
                      <td className="font-mono text-[11px] break-all">{b.token}</td>
                      <td className="font-mono font-bold">{fmtUnits(b.balance, 18, 4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="zcard p-4 overflow-hidden">
            <h2 className="font-display text-xl mb-3">Public payout ledger</h2>
            {result.publicPayoutLedger.length === 0 ? (
              <p className="text-sm text-ink/70">No COMPLETED payouts on this chain yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="ztable min-w-[620px]">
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
                        <td className="font-mono text-[11px] font-bold">#{p.id.slice(-6).toUpperCase()}</td>
                        <td className="font-mono text-[11px]">{p.mode.replaceAll("_", " ")}</td>
                        <td className="font-mono text-[12px] font-bold whitespace-nowrap">{fmtUnits(p.totalAmount, 18, 2)} USDT</td>
                        <td className="font-mono text-[10px] break-all max-w-[200px]">{p.txHash ?? p.depositTxHash ?? "-"}</td>
                        <td className="font-mono text-[11px] text-ink/60 whitespace-nowrap">{timeAgo(p.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-[12px] text-ink/65 mt-3 leading-snug">
              The public ledger only holds payout metadata (mode, total, tx hash) - recipients and per-person splits are never shown.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
