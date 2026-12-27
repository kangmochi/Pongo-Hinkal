"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { usePongo } from "./PongoProvider";
import { apiCall, fmtUnits } from "./ui";
import { CornerBrackets } from "./HudPrimitives";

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
    <div className="bracket-box hud-card p-5 sm:p-6">
      <CornerBrackets />
      <div className="flex items-center justify-between gap-2 mb-5 border-b border-[#ebeafa]/10 pb-3.5">
        <h3 className="text-xl font-medium tracking-[-0.01em] text-[#ededf8]">Submit a report</h3>
        <span className="pill pill-triaging">PoC → TRIAGE</span>
      </div>

      {!session && (
        <p className="text-[13px] border border-[#f3ba2f]/40 bg-[#f3ba2f]/[0.07] px-3 py-2 text-[#ffd86b] mb-4">
          Sign in with your wallet to submit a report.{" "}
          <button className="underline font-mono uppercase text-xs ml-1" onClick={() => setAuthOpen(true)}>Sign in →</button>
        </p>
      )}

      <div className="grid gap-4">
        <label>
          <span className="hlabel">Vulnerability title</span>
          <input className="hinput" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Reentrancy in withdraw() drains pool" maxLength={140} />
        </label>

        <div>
          <span className="hlabel">Severity (proposed — security lead confirms on triage)</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {severities.map((s) => {
              const active = severity === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSeverity(s)}
                  className={`border px-2.5 py-2.5 text-left transition-all cursor-pointer ${
                    active
                      ? "border-[#9eb7f8]/60 bg-[#9eb7f8]/[0.1] shadow-[0_0_18px_rgba(158,183,248,0.12)]"
                      : "border-[#ebeafa]/10 bg-[#040414] opacity-70 hover:opacity-100"
                  }`}
                >
                  <span className={`pill ${s === "CRITICAL" ? "pill-critical" : s === "HIGH" ? "pill-high" : s === "MEDIUM" ? "pill-medium" : "pill-low"}`}>{s}</span>
                  <p className="font-mono text-[11px] font-medium text-[#ededf8] mt-2">{fmtUnits(tiers[s] ?? "0", 18, 0)} USDT</p>
                </button>
              );
            })}
          </div>
          <p className="text-[12px] font-light text-[#ededf8]/55 mt-2">{TIER_DESC[severity]}</p>
        </div>

        <label>
          <span className="hlabel">PoC summary (reproduction steps, impact)</span>
          <textarea className="hinput min-h-[115px]" value={poc} onChange={(e) => setPoc(e.target.value)} placeholder="1. Deploy attacker contract… 2. Call withdraw() with…" maxLength={20000} />
        </label>

        <div>
          <span className="hlabel">Payout destination</span>
          <div className="grid sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setMode("PUBLIC_ROUTING")}
              className={`border p-3 text-left transition-all cursor-pointer ${
                mode === "PUBLIC_ROUTING"
                  ? "border-[#00ffd5]/50 bg-[#00ffd5]/[0.07]"
                  : "border-[#ebeafa]/10 bg-[#040414] opacity-70 hover:opacity-100"
              }`}
            >
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[#ededf8]">MODE A · PUBLIC ADDRESS</p>
              <p className="text-[12px] font-light mt-1.5 leading-snug text-[#ededf8]/62">
                Paid via private_send batch to your signed-in wallet address. For a fresh address, sign in with that wallet instead.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setMode("SHIELDED_BALANCE")}
              className={`border p-3 text-left transition-all cursor-pointer ${
                mode === "SHIELDED_BALANCE"
                  ? "border-[#00ffd5]/50 bg-[#00ffd5]/[0.07]"
                  : "border-[#ebeafa]/10 bg-[#040414] opacity-70 hover:opacity-100"
              }`}
            >
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[#ededf8]">MODE B · HINKAL SHIELDED</p>
              <p className="text-[12px] font-light mt-1.5 leading-snug text-[#ededf8]/62">
                Paid into your Hinkal private balance (private_transfer / depositForOther). No public address is collected or stored.
              </p>
            </button>
          </div>
        </div>

        {mode === "PUBLIC_ROUTING" ? (
          <div className="border border-dashed border-[#ebeafa]/20 bg-[#040414] px-3.5 py-2.5">
            <span className="hlabel">Recipient (your signed-in wallet)</span>
            <p className="font-mono text-[12px] text-[#ededf8] break-all">{session?.address ?? "— sign in to continue"}</p>
          </div>
        ) : (
          <label>
            <span className="hlabel">Hinkal recipientInfoRaw — paste raw, never trim</span>
            <textarea className="hinput min-h-[68px] font-mono text-[11px]" value={info} onChange={(e) => setInfo(e.target.value)} placeholder="0x…,123…,456…,789…,1011…,0x…" />
            <p className="text-[12px] font-light text-[#ededf8]/55 mt-1.5">
              From <code className="font-mono text-[#9eb7f8]">hinkal.getRecipientInfo()</code> in your Hinkal app. Stored byte-for-byte; format 5–6 comma-separated components, no whitespace.
            </p>
          </label>
        )}

        {err && <p className="font-mono text-xs border border-[#ff2e58]/50 bg-[#ff2e58]/10 px-3 py-2 text-[#ff8aa1]">✕ {err}</p>}
        {done && (
          <p className="font-mono text-xs border border-[#00ffd5]/50 bg-[#00ffd5]/10 px-3 py-2 text-[#00ffd5]">
            ✓ Report saved — ID <span className="font-semibold">{done.id}</span> (status SUBMITTED). Track it in the Dashboard.
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <p className="font-mono text-[10px] text-[#ededf8]/45 uppercase tracking-[0.12em] hidden sm:block">Report ID is generated automatically</p>
          <button className="hbtn hbtn-teal" disabled={busy || !session} onClick={submit}>{busy ? "SUBMITTING…" : "SUBMIT REPORT →"}</button>
        </div>
      </div>
    </div>
  );
}
