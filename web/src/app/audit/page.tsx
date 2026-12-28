"use client";

import { useState } from "react";
import { apiCall, fmtUnits, timeAgo } from "@/components/ui";

type AuditResult = {
  state: "FORMAT_VALID" | "INITIALIZED" | "BALANCES_VERIFIED";
  formatValid: boolean;
  initialized: boolean;
  balancesVerified: boolean;
  readOk?: boolean;
  chainVerified?: boolean;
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
    <div className="wrap pt-28 pb-16">
      <div className="rail">
        <span className="ix">AUDIT</span>
        <span>SELECTIVE DISCLOSURE · READ-ONLY</span>
        <span className="hidden sm:inline">CANNOT SPEND FUNDS</span>
      </div>

      <section className="pb-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-[660px]">
            <h1 className="font-editorial text-[38px] sm:text-[54px] leading-[1.06] text-[#f8f1ea]">
              Viewing key <em className="font-editorial-italic text-[#ebae7e]">verifier</em>
            </h1>
            <p className="mt-4 text-[15.5px] font-light leading-relaxed text-[#8294a8]">
              For tax or internal audit, share a <span className="text-[#f8f1ea] font-normal">viewing key</span> (Hinkal nullifying key) — never your private key.
              A read-only session can inspect private balances but <span className="text-[#f8f1ea] font-normal">cannot spend</span> funds. The key is sent in the POST body, never in a URL.
            </p>
          </div>
          <span className="pill pill-critical">READ-ONLY · NO SPEND ACCESS</span>
        </div>

        <div className="glass glass-edge p-6 sm:p-7 mt-8 max-w-[820px]">
          <label>
            <span className="klabel">Viewing key (nullifying key, 0x + 64 hex)</span>
            <input
              className="kinput font-mono text-[13px]"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="0x…"
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3 mt-4">
            <button className="kbtn kbtn-solid" onClick={verify} disabled={busy}>
              {busy ? "VERIFYING…" : "VERIFY READ-ONLY ▸"}
            </button>
            <span className="font-mono text-[11px] text-[#8294a8]">
              from hinkal.getNullifyingKey() in the owner&apos;s wallet session
            </span>
          </div>
          {err && <p className="rounded-xl font-mono text-xs border border-[#e66c27]/60 bg-[#e66c27]/12 px-3 py-2 text-[#ff9e66] mt-4">✕ {err}</p>}
        </div>
      </section>

      {result && (
        <section className="grid gap-6">
          <div className="flex flex-wrap items-center gap-2">
            {verified ? (
              <span className="pill pill-ready">BALANCES VERIFIED</span>
            ) : result.state === "INITIALIZED" ? (
              <span className="pill pill-medium">INITIALIZED - NO BALANCE PROOF YET</span>
            ) : (
              <span className="pill pill-triaging">FORMAT VALID - NOT CRYPTOGRAPHICALLY VERIFIED</span>
            )}
            <span
              className={`pill ${
                result.adapter === "sdk" && result.chainVerified === true && result.chainId === 56 ? "pill-ready" : "pill-triaging"
              }`}
            >
              {result.adapter === "sdk" && result.chainVerified === true && result.chainId === 56
                ? "HINKAL SDK · MAINNET"
                : result.adapter === "sdk"
                  ? "RPC UNVERIFIED · READ FAILED"
                  : "SIGNER STANDBY · FORMAT ONLY"}
            </span>
            <span className="pill pill-low">CHAIN {result.chainId}</span>
            {result.note && <span className="text-[12.5px] font-light text-[#8294a8]">{result.note}</span>}
          </div>

          <div className="glass glass-edge p-6">
            <div className="flex items-center gap-2.5 mb-3">
              <span className="h-2 w-2 rounded-full bg-[#ebae7e] shadow-[0_0_8px_#ebae7e]" />
              <h2 className="font-editorial text-2xl text-[#f8f1ea]">Private balances</h2>
            </div>
            {result.error && <p className="font-mono text-xs text-[#ff9e66] mb-2">⚠ {result.error}</p>}
            {!verified ? (
              <p className="text-sm font-light text-[#8294a8] leading-relaxed">
                {result.state === "INITIALIZED"
                  ? "The read-only session initialised, but no non-zero private balance was found, so ownership of funds is not proven yet."
                  : result.adapter === "mock"
                    ? "No live Hinkal SDK signer is attached on this deployment, so only viewing-key format was checked. Cryptographic balance verification runs when PONGO_MODE=production and HINKAL_ADAPTER=sdk are active."
                    : "The key format is valid but the read-only session could not be initialised, so no balances are claimed."}
              </p>
            ) : result.privateBalances.length === 0 ? (
              <p className="text-sm font-light text-[#8294a8]">No non-zero private balances for this key on this chain.</p>
            ) : (
              <table className="ktable">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Private balance</th>
                  </tr>
                </thead>
                <tbody>
                  {result.privateBalances.map((b) => (
                    <tr key={b.token}>
                      <td className="font-mono text-[11px] break-all text-[#f8f1ea]/80">{b.token}</td>
                      <td className="font-mono font-medium text-[#6ee7b7]">{fmtUnits(b.balance, 18, 4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="glass glass-edge p-6 overflow-hidden">
            <h2 className="font-editorial text-2xl text-[#f8f1ea] mb-4">Public payout ledger</h2>
            {result.publicPayoutLedger.length === 0 ? (
              <p className="text-sm font-light text-[#8294a8]">No COMPLETED payouts on this chain yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="ktable min-w-[620px]">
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
                        <td className="font-mono text-[11px] font-medium text-[#f8f1ea]">#{p.id.slice(-6).toUpperCase()}</td>
                        <td className="font-mono text-[11px] text-[#8294a8]">{p.mode.replaceAll("_", " ")}</td>
                        <td className="font-mono text-[12px] font-medium whitespace-nowrap text-[#ebae7e]">{fmtUnits(p.totalAmount, 18, 2)} USDT</td>
                        <td className="font-mono text-[10.5px] break-all max-w-[200px] text-[#8294a8]">{p.txHash ?? p.depositTxHash ?? "-"}</td>
                        <td className="font-mono text-[11px] text-[#8294a8] whitespace-nowrap">{timeAgo(p.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-[12px] font-light text-[#8294a8] mt-4 leading-snug">
              The public ledger only holds payout metadata (mode, total, tx hash) — recipients and per-person splits are never shown.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
