"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePongo } from "./PongoProvider";
import { apiCall, fmtUnits } from "./ui";

const TIER_DESC: Record<string, string> = {
  CRITICAL: "Direct loss of funds / protocol insolvency",
  HIGH: "Conditional loss of funds or theft",
  MEDIUM: "Limited impact, griefing, temporary DoS",
  LOW: "Minor / informational",
};

export function SubmitReportForm({ programId, tiers }: { programId: string; tiers: Record<string, string> }) {
  const router = useRouter();
  const { toast, session, setAuthOpen } = usePongo();
  const severities = ["CRITICAL", "HIGH", "MEDIUM", "LOW"].filter((s) => tiers[s]);
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState(severities[1] ?? severities[0] ?? "HIGH");
  const [poc, setPoc] = useState("");
  const [mode, setMode] = useState<"PUBLIC_ROUTING" | "SHIELDED_BALANCE">("PUBLIC_ROUTING");
  const [supportedReportModes, setSupportedReportModes] = useState<string[]>(["PUBLIC_ROUTING"]);
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string } | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j.supportedReportModes)) {
          setSupportedReportModes(j.supportedReportModes);
          if (!j.supportedReportModes.includes("SHIELDED_BALANCE")) setMode("PUBLIC_ROUTING");
        }
      })
      .catch(() => {});
  }, []);

  const shieldedEnabled = supportedReportModes.includes("SHIELDED_BALANCE");

  const submit = async () => {
    setErr(null);
    setDone(null);
    if (!session) {
      setAuthOpen(true);
      return setErr("Sign in with your wallet first");
    }
    setBusy(true);
    try {
      // recipientInfoRaw is sent byte-for-byte (never trimmed/normalised)
      const body: Record<string, unknown> = { title: title.trim(), severity, pocSummary: poc.trim(), payoutMode: mode };
      if (mode === "PUBLIC_ROUTING") body.recipientAddress = session.address;
      else body.recipientInfoRaw = info;
      const res = await apiCall<{ report: { id: string } }>(`/api/programs/${programId}/reports`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      setDone({ id: res.report.id });
      toast("ok", "Report submitted — status SUBMITTED");
      setTitle("");
      setPoc("");
      setInfo("");
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="glass glass-edge p-6">
      <div className="flex items-center justify-between gap-2 mb-5 border-b border-[#8294a8]/18 pb-4">
        <h3 className="font-editorial text-2xl text-[#f8f1ea]">Submit a report</h3>
        <span className="pill pill-triaging">PoC → TRIAGE</span>
      </div>

      {!session && (
        <p className="rounded-xl text-[13px] border border-[#ebae7e]/40 bg-[#ebae7e]/[0.08] px-3.5 py-2.5 text-[#ebae7e] mb-4">
          Sign in with your wallet to submit a report.{" "}
          <button className="underline font-mono uppercase text-xs ml-1" onClick={() => setAuthOpen(true)}>Sign in →</button>
        </p>
      )}

      <div className="grid gap-4">
        <label>
          <span className="klabel">Vulnerability title</span>
          <input className="kinput" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Reentrancy in withdraw() drains pool" maxLength={140} />
        </label>

        <div>
          <span className="klabel">Severity (proposed — security lead confirms on triage)</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {severities.map((s) => {
              const active = severity === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSeverity(s)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                    active
                      ? "border-[#ebae7e]/65 bg-[#1e3d6e]/60"
                      : "border-[#8294a8]/20 bg-[#060e24]/60 opacity-70 hover:opacity-100"
                  }`}
                >
                  <span className={`pill ${s === "CRITICAL" ? "pill-critical" : s === "HIGH" ? "pill-high" : s === "MEDIUM" ? "pill-medium" : "pill-low"}`}>{s}</span>
                  <p className="font-mono text-[11px] font-medium text-[#f8f1ea] mt-2">{fmtUnits(tiers[s] ?? "0", 18, 0)} USDT</p>
                </button>
              );
            })}
          </div>
          <p className="text-[12px] font-light text-[#8294a8] mt-2">{TIER_DESC[severity]}</p>
        </div>

        <label>
          <span className="klabel">PoC summary (reproduction steps, impact)</span>
          <textarea className="kinput min-h-[115px]" value={poc} onChange={(e) => setPoc(e.target.value)} placeholder="1. Deploy attacker contract… 2. Call withdraw() with…" maxLength={20000} />
        </label>

        <div>
          <span className="klabel">Payout destination</span>
          <div className="grid sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setMode("PUBLIC_ROUTING")}
              className={`rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                mode === "PUBLIC_ROUTING"
                  ? "border-[#e66c27]/75 bg-[#e66c27]/[0.12]"
                  : "border-[#8294a8]/20 bg-[#060e24]/60 opacity-75 hover:opacity-100"
              }`}
            >
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#f8f1ea]">MODE A · PUBLIC ADDRESS</p>
              <p className="text-[12px] font-light mt-1.5 leading-snug text-[#8294a8]">
                Paid via private_send batch to your signed-in wallet address. For a fresh address, sign in with that wallet instead.
              </p>
            </button>
            <button
              type="button"
              disabled={!shieldedEnabled}
              onClick={() => shieldedEnabled && setMode("SHIELDED_BALANCE")}
              className={`rounded-2xl border p-3.5 text-left transition-all ${
                !shieldedEnabled
                  ? "border-[#8294a8]/15 bg-[#060e24]/35 opacity-45 cursor-not-allowed"
                  : mode === "SHIELDED_BALANCE"
                    ? "border-[#e66c27]/75 bg-[#e66c27]/[0.12] cursor-pointer"
                    : "border-[#8294a8]/20 bg-[#060e24]/60 opacity-75 hover:opacity-100 cursor-pointer"
              }`}
            >
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#f8f1ea]">
                MODE B · HINKAL SHIELDED {!shieldedEnabled && "(DISABLED)"}
              </p>
              <p className="text-[12px] font-light mt-1.5 leading-snug text-[#8294a8]">
                {shieldedEnabled
                  ? "Paid into your Hinkal private balance (private_transfer / depositForOther). No public address is collected or stored."
                  : "Disabled in Mode A-only mainnet configuration until recipient-bound shielded proofs are live."}
              </p>
            </button>
          </div>
        </div>

        {mode === "PUBLIC_ROUTING" ? (
          <div className="rounded-xl border border-dashed border-[#8294a8]/30 bg-[#060e24]/70 px-3.5 py-2.5">
            <span className="klabel">Recipient (your signed-in wallet)</span>
            <p className="font-mono text-[12px] text-[#f8f1ea] break-all">{session?.address ?? "— sign in to continue"}</p>
          </div>
        ) : (
          <label>
            <span className="klabel">Hinkal recipientInfoRaw — paste raw, never trim</span>
            <textarea className="kinput min-h-[68px] font-mono text-[11px]" value={info} onChange={(e) => setInfo(e.target.value)} placeholder="0x…,123…,456…,789…,1011…,0x…" />
            <p className="text-[12px] font-light text-[#8294a8] mt-1.5">
              From <code className="font-mono text-[#ebae7e]">hinkal.getRecipientInfo()</code> in your Hinkal app. Stored byte-for-byte; format 5–6 comma-separated components, no whitespace.
            </p>
          </label>
        )}

        {err && <p className="rounded-xl font-mono text-xs border border-[#e66c27]/60 bg-[#e66c27]/12 px-3 py-2 text-[#ff9e66]">✕ {err}</p>}
        {done && (
          <p className="rounded-xl font-mono text-xs border border-[#6ee7b7]/50 bg-[#6ee7b7]/10 px-3 py-2 text-[#6ee7b7]">
            ✓ Report saved — ID <span className="font-semibold">{done.id}</span> (status SUBMITTED). Track it in the Dashboard.
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <p className="font-mono text-[10px] text-[#8294a8] uppercase tracking-[0.12em] hidden sm:block">Report ID is generated automatically</p>
          <button className="kbtn kbtn-solid" disabled={busy || !session} onClick={submit}>{busy ? "SUBMITTING…" : "SUBMIT REPORT →"}</button>
        </div>
      </div>
    </div>
  );
}
