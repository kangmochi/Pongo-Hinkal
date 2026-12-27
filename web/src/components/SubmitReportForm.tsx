"use client";

import { useState } from "react";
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
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string } | null>(null);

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
      toast("ok", "Report submitted - status SUBMITTED");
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
    <div className="zcard p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="font-display text-2xl">Submit a report</h3>
        <span className="stamp stamp-butter">PoC goes to triage</span>
      </div>

      {!session && (
        <p className="text-sm font-bold border-2 border-ink rounded-md px-2 py-1.5 bg-butter/60 mb-3">
          Sign in with your wallet to submit a report.{" "}
          <button className="underline" onClick={() => setAuthOpen(true)}>Sign in →</button>
        </p>
      )}

      <div className="grid gap-3">
        <label>
          <span className="zlabel">Vulnerability title</span>
          <input className="zinput" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Reentrancy in withdraw() drains pool" maxLength={140} />
        </label>

        <div>
          <span className="zlabel">Severity (proposed - security lead confirms on triage)</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {severities.map((s) => {
              const active = severity === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSeverity(s)}
                  className={`zcard shadow-none! rounded-lg! px-2 py-2 text-left transition-all ${active ? "shadow-hard-xs! -translate-x-0.5 -translate-y-0.5" : "opacity-70"}`}
                >
                  <span className={`pill ${s === "CRITICAL" ? "pill-critical" : s === "HIGH" ? "pill-high" : s === "MEDIUM" ? "pill-medium" : "pill-low"}`}>{s}</span>
                  <p className="font-mono text-[11px] font-bold mt-1">{fmtUnits(tiers[s] ?? "0", 18, 0)} USDT</p>
                </button>
              );
            })}
          </div>
          <p className="text-[12px] text-ink/70 mt-1.5">{TIER_DESC[severity]}</p>
        </div>

        <label>
          <span className="zlabel">PoC summary (reproduction steps, impact)</span>
          <textarea className="zinput min-h-[110px]" value={poc} onChange={(e) => setPoc(e.target.value)} placeholder="1. Deploy attacker contract… 2. Call withdraw() with…" maxLength={20000} />
        </label>

        <div>
          <span className="zlabel">Payout destination</span>
          <div className="grid sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("PUBLIC_ROUTING")}
              className={`zcard shadow-none! rounded-lg! p-3 text-left ${mode === "PUBLIC_ROUTING" ? "bg-lime/50! shadow-hard-xs! -translate-x-0.5 -translate-y-0.5" : "opacity-75"}`}
            >
              <p className="font-display text-sm">MODE A · PUBLIC ADDRESS</p>
              <p className="text-[12px] mt-1 leading-snug">Paid via private_send batch to your signed-in wallet address. For a fresh address, sign in with that wallet instead.</p>
            </button>
            <button
              type="button"
              onClick={() => setMode("SHIELDED_BALANCE")}
              className={`zcard shadow-none! rounded-lg! p-3 text-left ${mode === "SHIELDED_BALANCE" ? "bg-lime/50! shadow-hard-xs! -translate-x-0.5 -translate-y-0.5" : "opacity-75"}`}
            >
              <p className="font-display text-sm">MODE B · HINKAL SHIELDED</p>
              <p className="text-[12px] mt-1 leading-snug">Paid into your Hinkal private balance (private_transfer / depositForOther). No public address is collected or stored.</p>
            </button>
          </div>
        </div>

        {mode === "PUBLIC_ROUTING" ? (
          <div className="border-2 border-dashed border-ink rounded-lg px-3 py-2 bg-paper">
            <span className="zlabel">Recipient (your signed-in wallet)</span>
            <p className="font-mono text-[12px] break-all">{session?.address ?? "- sign in to continue"}</p>
          </div>
        ) : (
          <label>
            <span className="zlabel">Hinkal recipientInfoRaw - paste raw, never trim</span>
            <textarea className="zinput min-h-[64px] font-mono text-[11px]" value={info} onChange={(e) => setInfo(e.target.value)} placeholder="0x…,123…,456…,789…,1011…,0x…" />
            <p className="text-[12px] text-ink/70 mt-1">
              From <code className="font-mono">hinkal.getRecipientInfo()</code> in your Hinkal app. Stored byte-for-byte; format 5-6 comma-separated components, no whitespace.
            </p>
          </label>
        )}

        {err && <p className="text-sm font-bold border-2 border-ink rounded-md px-2 py-1 bg-coral/25">✕ {err}</p>}
        {done && (
          <p className="text-sm font-bold border-2 border-ink rounded-md px-2 py-1 bg-lime">
            ✓ Report saved - ID <span className="font-mono">{done.id}</span> (status SUBMITTED). Track it in the Dashboard.
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <p className="font-mono text-[10px] text-ink/60 uppercase tracking-wide hidden sm:block">Report ID is generated automatically</p>
          <button className="zbtn zbtn-lime" disabled={busy || !session} onClick={submit}>{busy ? "SUBMITTING…" : "SUBMIT REPORT →"}</button>
        </div>
      </div>
    </div>
  );
}
