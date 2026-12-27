"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePongo } from "@/components/PongoProvider";
import { SeverityPill, StatusPill, apiCall, countdown, fmtUnits, shortAddr, timeAgo } from "@/components/ui";
import { Starburst, TrophyIcon, CrownIcon, ArrowCurl, BugIcon, ShieldLockIcon, MiniTrend } from "@/components/Doodles";

type Program = {
  id: string;
  name: string;
  slug: string;
  status: string;
  allocatedBudget: string;
  tokenAddress: string;
  rewardTiers: Record<string, string>;
  reportCount: number;
};

type Allocation = {
  id: string;
  role: string;
  recipientAddress: string | null;
  recipientInfoRaw: string | null;
  amount: string;
  payoutItemStatus?: string | null;
  payoutId?: string | null;
  txHash?: string | null;
};

type Report = {
  id: string;
  programId: string;
  reporterAddress?: string;
  title?: string;
  severity?: string;
  pocSummary?: string;
  status: string;
  payoutMode?: string;
  recipientAddress?: string | null;
  recipientInfoRaw?: string | null;
  releaseAt?: string | null;
  payoutId?: string | null;
  createdAt?: string;
  embargoed?: boolean;
  embargo?: { payable: boolean; msRemaining: number; releaseAt: string | null };
  allocations?: Allocation[];
  approvalLogs?: { id: string; actorRole: string; actorAddress: string | null; action: string; timestamp: string; hash?: string }[];
};

type PayoutItem = { id: string; amount: string; status: string; txHash?: string | null; recipientAddress?: string | null };
type Payout = {
  id: string;
  programId: string;
  mode: string;
  status: string;
  totalAmount: string;
  tokenAddress: string;
  scheduleId?: string | null;
  depositTxHash?: string | null;
  txHash?: string | null;
  createdAt: string;
  items?: PayoutItem[];
  tracker?: { status: string; items: unknown[] };
};

const LEADERBOARD = [
  { rank: 1, handle: "@hex_geist", amount: "$34k" },
  { rank: 2, handle: "@null_pointer", amount: "$28k" },
  { rank: 3, handle: "@you_", amount: "$18,900" },
  { rank: 4, handle: "@buffer_overflow", amount: "$15k" },
];

const SEVERITY_FILTERS = ["ALL", "CRITICAL", "HIGH", "MEDIUM", "LOW"];
const PAYOUT_MODES = [
  { id: "PRIVATE_SEND_BATCH", label: "PRIVATE SEND BATCH (MODE A)", desc: "public addresses only, private batch" },
  { id: "PRIVATE_TRANSFER", label: "PRIVATE TRANSFER (MODE B1)", desc: "private → private on Hinkal, 1 report / 1 allocation" },
  { id: "DEPOSIT_FOR_OTHER", label: "DEPOSIT FOR OTHER (MODE B2)", desc: "public → researcher private balance, 1 report / 1 allocation" },
];

function localDatetime(offsetMinutes = 60): string {
  const d = new Date(Date.now() + offsetMinutes * 60_000 - new Date().getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
}

export default function DashboardPage() {
  const { session, authReady, setAuthOpen, demoMode, demoSignIn, toast } = usePongo();
  const role = session?.role ?? null;
  const staff = role === "SECURITY_LEAD" || role === "FINANCE";

  const [programs, setPrograms] = useState<Program[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [sev, setSev] = useState("ALL");
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);

  const [selected, setSelected] = useState<string[]>([]);
  const [payoutMode, setPayoutMode] = useState("PRIVATE_SEND_BATCH");
  const [completionTime, setCompletionTime] = useState("");
  const [lastPayout, setLastPayout] = useState<Payout | null>(null);
  const [revealed, setRevealed] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, r, pay] = await Promise.all([
        apiCall<{ programs: Program[] }>("/api/programs"),
        apiCall<{ reports: Report[] }>("/api/reports"),
        apiCall<{ payouts: Payout[] }>("/api/payouts"),
      ]);
      setPrograms(p.programs);
      setReports(r.reports);
      setPayouts(pay.payouts);
      setLoadErr(null);
    } catch (e) {
      setLoadErr((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, session?.role, session?.address]);

  useEffect(() => {
    if (!drawerId) {
      setDrawer(null);
      return;
    }
    apiCall<{ report: Report }>(`/api/reports/${drawerId}`)
      .then((d) => setDrawer(d.report))
      .catch((e) => toast("err", (e as Error).message));
  }, [drawerId, toast]);

  const programById = useMemo(() => Object.fromEntries(programs.map((p) => [p.id, p])), [programs]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return reports.filter((r) => {
      if (sev !== "ALL" && (r.severity ?? "EMBARGOED") !== sev) return false;
      if (!s) return true;
      const pname = programById[r.programId]?.name ?? "";
      return [r.title ?? "embargoed", r.id, pname, r.status].some((x) => x.toLowerCase().includes(s));
    });
  }, [reports, sev, q, programById]);

  const counts = useMemo(() => {
    const inTriage = reports.filter((r) => r.status === "TRIAGING").length;
    const embargoed = reports.filter((r) => r.status === "EMBARGOED").length;
    const ready = reports.filter((r) => r.status === "READY" && !r.payoutId).length;
    const pool = programs.reduce((a, p) => a + BigInt(p.allocatedBudget), 0n);
    return { inTriage, embargoed, ready, pool: pool.toString() };
  }, [reports, programs]);

  const refreshDrawer = async (id: string) => {
    try {
      const d = await apiCall<{ report: Report }>(`/api/reports/${id}`);
      setDrawer(d.report);
    } catch {
      /* ignore */
    }
  };

  const triage = async (id: string, body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await apiCall(`/api/reports/${id}/triage`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      toast("ok", `Triage ${body.action} succeeded`);
      await Promise.all([refreshDrawer(id), load()]);
    } catch (e) {
      toast("err", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const setAllocations = async (id: string, allocations: { role: string; amount: string; recipientAddress?: string; recipientInfoRaw?: string; recipientSignature?: string }[]) => {
    setBusy(true);
    try {
      await apiCall(`/api/reports/${id}/allocations`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ allocations }) });
      toast("ok", "Reward allocations updated");
      await Promise.all([refreshDrawer(id), load()]);
    } catch (e) {
      toast("err", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleSelect = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const executePayout = async () => {
    if (!session || session.role !== "FINANCE") return toast("err", "Only a FINANCE session can execute payouts");
    if (selected.length === 0) return toast("err", "Select at least 1 READY report (checkbox in the table)");
    const chosen = reports.filter((r) => selected.includes(r.id));
    const programIds = new Set(chosen.map((r) => r.programId));
    if (programIds.size > 1) return toast("err", "A payout can only include reports from the same program");
    if (payoutMode !== "PRIVATE_SEND_BATCH" && chosen.length !== 1) return toast("err", "Mode B supports exactly 1 report per payout");
    setBusy(true);
    try {
      const body: Record<string, unknown> = { programId: chosen[0].programId, reportIds: selected, mode: payoutMode };
      if (completionTime) body.txCompletionTime = new Date(completionTime).toISOString();
      const res = await apiCall<{ payout: Payout }>("/api/payouts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      setLastPayout(res.payout);
      setSelected([]);
      toast(res.payout.status === "RECONCILING" ? "info" : "ok", `Payout ${res.payout.mode} → ${res.payout.status}`);
      await load();
    } catch (e) {
      toast("err", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const poll = async (id: string) => {
    setBusy(true);
    try {
      const res = await apiCall<{ payout: Payout }>(`/api/payouts/${id}/poll`, { method: "POST" });
      setLastPayout(res.payout);
      toast(res.payout.status === "COMPLETED" ? "ok" : "info", `Tracker: ${res.payout.status}`);
      await load();
    } catch (e) {
      toast("err", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pb-4">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 pt-5 pb-3 border-b-[2.5px] border-ink bg-paper2/60">
        <div>
          <p className="font-mono text-[11px] font-bold tracking-[0.15em] uppercase text-ink/60">Protocol console</p>
          <h1 className="font-display text-2xl sm:text-3xl">Triage &amp; payout desk</h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {session ? (
            <>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">signed in</span>
              <span className={`pill ${session.role === "FINANCE" ? "pill-ready" : session.role === "SECURITY_LEAD" ? "pill-medium" : "pill-low"}`}>
                {session.role} · {shortAddr(session.address)}
              </span>
            </>
          ) : authReady ? (
            <>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">staff sign-in required</span>
              <button className="zbtn zbtn-lime zbtn-sm" onClick={() => setAuthOpen(true)}>SIGN IN</button>
              {demoMode && (
                <>
                  <button className="zbtn zbtn-sm" onClick={() => demoSignIn("SECURITY_LEAD")}>DEMO: LEAD</button>
                  <button className="zbtn zbtn-sm" onClick={() => demoSignIn("FINANCE")}>DEMO: FINANCE</button>
                </>
              )}
            </>
          ) : null}
        </div>
      </div>

      {!staff && (
        <div className="px-4 sm:px-6 py-3 border-b-2 border-dashed border-ink bg-butter/40 text-[13px] font-bold">
          Public view: report titles, PoC text, recipients and splits are hidden.{" "}
          {session ? `Your role (${session.role}) cannot triage or pay out.` : "Sign in as SECURITY_LEAD or FINANCE to see and act on reports."}
        </div>
      )}

      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 px-4 sm:px-6 py-5 border-b-[2.5px] border-ink">
        <div className="zcard p-4">
          <div className="flex items-start justify-between">
            <p className="font-mono text-[10px] font-bold tracking-[0.12em] uppercase text-ink/65">Private balance</p>
            <ShieldLockIcon size={28} />
          </div>
          <div className="mt-2 flex items-center gap-2">
            {revealed ? (
              <p className="font-display text-2xl leading-none">0.00 <span className="font-mono text-xs">USDT</span></p>
            ) : (
              <span className="redacted font-display text-2xl leading-none">000.00</span>
            )}
            <button className="zbtn zbtn-sm" onClick={() => setRevealed((v) => !v)}>{revealed ? "HIDE" : "REVEAL"}</button>
          </div>
          <p className="font-mono text-[10px] text-ink/65 mt-2">HINKAL SHIELDED · <span className="pill pill-mock">MOCK ADAPTER</span></p>
          <button className="zbtn zbtn-lime zbtn-sm mt-2" onClick={() => toast("info", "Top-up requires HINKAL_ADAPTER=sdk + a funded treasury (Stage 5 live test)")}>
            + SHIELD / TOP-UP
          </button>
        </div>

        <div className="zcard p-4">
          <div className="flex items-start justify-between">
            <p className="font-mono text-[10px] font-bold tracking-[0.12em] uppercase text-ink/65">Bounty pool allocated</p>
            <MiniTrend className="w-16 h-8" />
          </div>
          <p className="font-display text-3xl mt-2 leading-none"><span className="hl">{fmtUnits(counts.pool, 18, 0)}</span></p>
          <p className="font-mono text-[11px] text-ink/70 mt-2">USDT across {programs.length} programs</p>
        </div>

        <div className="zcard p-4">
          <p className="font-mono text-[10px] font-bold tracking-[0.12em] uppercase text-ink/65">Queue</p>
          <p className="font-display text-3xl mt-2 leading-none">{counts.inTriage + counts.embargoed}</p>
          <p className="font-mono text-[11px] text-ink/70 mt-2">{counts.inTriage} triaging // {counts.embargoed} embargoed // {counts.ready} ready</p>
        </div>

        <div className="zcard p-4 relative overflow-hidden bg-butter/50!">
          <div className="flex items-center gap-2">
            <BugIcon size={30} />
            <div>
              <p className="font-display text-xl leading-none">BUG FOUND!</p>
              <p className="font-mono text-[10px] font-bold mt-1">TRIAGE QUEUE IS LIVE</p>
            </div>
          </div>
          <p className="text-[12px] mt-2 leading-snug pr-16">
            {reports.length === 0 ? "No reports yet. Submit one from a program page." : `${reports.length} reports tracked · ${reports.filter((r) => r.status === "PAID").length} paid privately.`}
          </p>
          <Starburst label="PRIVATE!" bg="#B8FF57" rotate={8} size={70} className="absolute -right-2 -bottom-2 opacity-95" />
        </div>
      </section>

      <section className="grid lg:grid-cols-[1fr_340px] gap-5 px-4 sm:px-6 py-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="font-display text-2xl">Triage &amp; embargo queue</h2>
            <div className="flex items-center gap-2 flex-wrap">
              <input className="zinput w-[180px]! py-1.5! text-[13px]" placeholder="Search report / program…" value={q} onChange={(e) => setQ(e.target.value)} />
              <div className="flex gap-1 flex-wrap">
                {SEVERITY_FILTERS.map((s) => (
                  <button key={s} onClick={() => setSev(s)} className={`pill cursor-pointer ${sev === s ? (s === "ALL" ? "pill-paid" : `pill-${s.toLowerCase()}`) : "pill-low opacity-60"}`}>{s}</button>
                ))}
              </div>
            </div>
          </div>

          <div className="zcard overflow-hidden">
            {loadErr && <p className="p-4 text-sm font-bold text-coral">Failed to load: {loadErr}</p>}
            {!loaded && <p className="p-6 font-mono text-sm">Loading queue…</p>}
            {loaded && filtered.length === 0 && (
              <div className="p-8 text-center">
                <BugIcon size={40} className="mx-auto mb-2" />
                <p className="font-bold">No matching reports.</p>
                <p className="text-sm text-ink/70">Submit a new report from a <Link className="underline font-bold" href="/#programs">program page</Link>.</p>
              </div>
            )}
            {filtered.length > 0 && (
              <div className="overflow-x-auto">
                <table className="ztable min-w-[700px]">
                  <thead>
                    <tr>
                      <th className="w-8" />
                      <th>ID / Program</th>
                      <th>Vulnerability</th>
                      <th>Severity</th>
                      <th>Status</th>
                      <th>Reward</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => {
                      const pr = programById[r.programId];
                      const selectable = staff && r.status === "READY" && !r.payoutId;
                      const reward = pr?.rewardTiers?.[r.severity ?? ""] ?? "0";
                      return (
                        <tr key={r.id} className="hover:bg-butter/30 cursor-pointer" onClick={() => setDrawerId(r.id)}>
                          <td onClick={(e) => e.stopPropagation()}>
                            {selectable ? (
                              <input type="checkbox" aria-label={`Select report ${r.id}`} checked={selected.includes(r.id)} onChange={() => toggleSelect(r.id)} className="h-4 w-4 accent-[#111]" />
                            ) : (
                              <span className="text-ink/25">-</span>
                            )}
                          </td>
                          <td className="font-mono text-[11px] whitespace-nowrap">
                            <span className="font-bold">#{r.id.slice(-5).toUpperCase()}</span>
                            <span className="text-ink/50"> // </span>
                            <span className="text-ink/80">{pr?.name ?? "?"}</span>
                            {r.createdAt && <p className="text-[10px] text-ink/50">{timeAgo(r.createdAt)}</p>}
                          </td>
                          <td className="max-w-[240px]">
                            {r.embargoed || !r.title ? (
                              <p className="font-mono text-[12px] text-ink/60 italic">Embargoed - hidden until release</p>
                            ) : (
                              <>
                                <p className="font-semibold truncate" title={r.title}>{r.title}</p>
                                <p className="font-mono text-[10px] text-ink/55">{r.payoutMode === "SHIELDED_BALANCE" ? "SHIELDED" : "PUBLIC"}</p>
                              </>
                            )}
                          </td>
                          <td>{r.severity ? <SeverityPill value={r.severity} /> : <span className="pill pill-embargoed">HIDDEN</span>}</td>
                          <td>
                            <StatusPill value={r.status} />
                            {r.status === "EMBARGOED" && r.embargo?.releaseAt && (
                              <p className="font-mono text-[10px] text-ink/65 mt-0.5">⏱ {countdown(new Date(r.embargo.releaseAt).getTime() - Date.now())}</p>
                            )}
                          </td>
                          <td className="font-mono text-[12px] font-bold whitespace-nowrap">{r.embargoed ? "-" : <>{fmtUnits(reward, 18, 0)} <span className="text-[10px] font-normal text-ink/60">USDT</span></>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="lg:hidden mt-5">
            <PayoutExecutor
              role={role}
              selectedCount={selected.length}
              payoutMode={payoutMode}
              setPayoutMode={setPayoutMode}
              completionTime={completionTime}
              setCompletionTime={setCompletionTime}
              executePayout={executePayout}
              busy={busy}
              lastPayout={lastPayout}
              poll={poll}
            />
          </div>
        </div>

        <aside className="flex flex-col gap-5">
          <div className="zcard p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display text-lg">LEADERBOARD</h3>
              <div className="flex items-center gap-1">
                <TrophyIcon size={26} />
                <CrownIcon size={24} />
              </div>
            </div>
            <ul className="space-y-1.5 text-[14px]">
              {LEADERBOARD.map((l) => (
                <li key={l.rank} className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[13px]"><span className="font-bold">#{l.rank}</span> {l.handle}</span>
                  <span className="font-mono text-[12px] font-bold">{l.amount}</span>
                </li>
              ))}
            </ul>
            <p className="font-mono text-[10px] text-ink/55 mt-2">dummy data - replaced once an indexer is live</p>
          </div>

          <div className="hidden lg:block">
            <PayoutExecutor
              role={role}
              selectedCount={selected.length}
              payoutMode={payoutMode}
              setPayoutMode={setPayoutMode}
              completionTime={completionTime}
              setCompletionTime={setCompletionTime}
              executePayout={executePayout}
              busy={busy}
              lastPayout={lastPayout}
              poll={poll}
            />
          </div>

          <div className="zcard p-4 bg-butter/40! relative overflow-hidden">
            <h3 className="font-display text-lg leading-tight mb-2">PROGRAMS STATUS</h3>
            <p className="font-mono text-[12px] font-bold">{programs.length} PROGRAMS</p>
            <p className="font-mono text-[11px] mt-1">{counts.ready} READY FOR PAYOUT</p>
            <ArrowCurl className="w-16 h-8 my-1 rotate-12" />
            <div className="absolute right-2 bottom-2">
              <Starburst label={counts.ready > 0 ? "READY!" : "PATCHED!"} bg="#FF5E5B" rotate={-10} size={86} />
            </div>
          </div>

          <div className="zcard p-4">
            <h3 className="font-display text-lg mb-2">Recent payouts</h3>
            {payouts.length === 0 ? (
              <p className="text-sm text-ink/70">No payouts yet.</p>
            ) : (
              <ul className="space-y-2">
                {payouts.slice(0, 5).map((p) => (
                  <li key={p.id} className="border-2 border-ink rounded-lg px-2.5 py-2 bg-paper">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold">#{p.id.slice(-5).toUpperCase()}</span>
                      <StatusPill value={p.status} />
                    </div>
                    <p className="font-mono text-[11px] mt-1">{p.mode.replaceAll("_", " ")} · {fmtUnits(p.totalAmount, 18, 2)} USDT</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </section>

      {drawerId && (
        <div className="fixed inset-0 z-40 flex justify-end bg-ink/30" onClick={() => setDrawerId(null)}>
          <div className="h-full w-full max-w-[460px] overflow-y-auto bg-card border-l-[2.5px] border-ink p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <p className="font-display text-xl">REPORT DETAIL</p>
              <button className="zbtn zbtn-sm" onClick={() => setDrawerId(null)}>✕</button>
            </div>
            {!drawer ? (
              <p className="font-mono text-sm">Loading…</p>
            ) : !staff && drawer.pocSummary === undefined ? (
              <p className="text-sm text-ink/75">Sign in as SECURITY_LEAD or FINANCE (or as the reporter) to see full report details.</p>
            ) : (
              <ReportDetail report={drawer} role={role} busy={busy} triage={triage} setAllocations={setAllocations} programName={programById[drawer.programId]?.name} sessionAddress={session?.address ?? null} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PayoutExecutor(props: {
  role: string | null;
  selectedCount: number;
  payoutMode: string;
  setPayoutMode: (m: string) => void;
  completionTime: string;
  setCompletionTime: (v: string) => void;
  executePayout: () => void;
  busy: boolean;
  lastPayout: Payout | null;
  poll: (id: string) => void;
}) {
  const { role, selectedCount, payoutMode, setPayoutMode, completionTime, setCompletionTime, executePayout, busy, lastPayout, poll } = props;
  const canPay = role === "FINANCE";
  return (
    <div className="zcard p-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-display text-lg">PAYOUT EXECUTOR</h3>
        <span className={`pill ${canPay ? "pill-ready" : "pill-low"}`}>{canPay ? "FINANCE" : "VIEW ONLY"}</span>
      </div>
      <p className="text-[12px] text-ink/75 leading-snug mb-2">
        Tick <b>READY</b> reports in the table, pick a mode, then execute. Payouts are split by the report&apos;s reward allocations and require a FINANCE session.
      </p>
      <div className="grid gap-1.5">
        {PAYOUT_MODES.map((m) => (
          <button key={m.id} onClick={() => setPayoutMode(m.id)} className={`text-left border-2 border-ink rounded-lg px-2.5 py-1.5 bg-paper ${payoutMode === m.id ? "bg-lime/60! shadow-hard-xs" : "opacity-70"}`}>
            <p className="font-mono text-[11px] font-bold">{m.label}</p>
            <p className="text-[11px] text-ink/70 leading-tight">{m.desc}</p>
          </button>
        ))}
      </div>
      <label className="block mt-2">
        <span className="zlabel">txCompletionTime (optional)</span>
        <input type="datetime-local" className="zinput py-1.5! text-[12px] font-mono" value={completionTime} onChange={(e) => setCompletionTime(e.target.value)} />
      </label>
      <div className="flex items-center justify-between gap-2 mt-3">
        <span className="font-mono text-[11px] font-bold">{selectedCount} selected</span>
        <button className="zbtn zbtn-lime zbtn-sm" disabled={busy || selectedCount === 0 || !canPay} onClick={executePayout}>{busy ? "WORKING…" : "EXECUTE PAYOUT ▸"}</button>
      </div>

      {lastPayout && (
        <div className="mt-3 border-2 border-ink rounded-lg p-2.5 bg-paper">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold">#{lastPayout.id.slice(-6).toUpperCase()}</span>
            <StatusPill value={lastPayout.status} />
          </div>
          <p className="font-mono text-[11px] mt-1">{lastPayout.mode} · {fmtUnits(lastPayout.totalAmount, 18, 2)} USDT</p>
          {lastPayout.scheduleId && <p className="font-mono text-[11px] break-all mt-1">scheduleId: <b>{lastPayout.scheduleId}</b></p>}
          {(lastPayout.depositTxHash || lastPayout.txHash) && <p className="font-mono text-[10px] break-all mt-1 text-ink/70">tx: {lastPayout.depositTxHash ?? lastPayout.txHash}</p>}
          {lastPayout.items && lastPayout.items.length > 0 && (
            <ul className="mt-2 space-y-1">
              {lastPayout.items.map((it, i) => (
                <li key={it.id} className="flex items-center justify-between gap-2 font-mono text-[10px] border-t border-ink/15 pt-1">
                  <span>leg {i + 1}: {fmtUnits(it.amount, 18, 2)} USDT {it.recipientAddress ? shortAddr(it.recipientAddress) : "shielded"}</span>
                  <StatusPill value={it.status} />
                </li>
              ))}
            </ul>
          )}
          {["PENDING", "RECONCILING", "PARTIAL"].includes(lastPayout.status) && (
            <button className="zbtn zbtn-sm mt-2 w-full" disabled={busy} onClick={() => poll(lastPayout.id)}>⟳ POLL / VERIFY RECEIPT</button>
          )}
          {lastPayout.status === "COMPLETED" && (
            <div className="mt-1.5 flex justify-end"><Starburst label="PAID!" bg="#B8FF57" rotate={-8} size={64} /></div>
          )}
        </div>
      )}
    </div>
  );
}

function ReportDetail({
  report,
  role,
  busy,
  triage,
  setAllocations,
  programName,
  sessionAddress,
}: {
  report: Report;
  role: string | null;
  sessionAddress?: string | null;
  busy: boolean;
  triage: (id: string, body: Record<string, unknown>) => void;
  setAllocations: (id: string, allocations: { role: string; amount: string; recipientAddress?: string; recipientInfoRaw?: string; recipientSignature?: string }[]) => void;
  programName?: string;
}) {
  const [releaseAt, setReleaseAt] = useState(localDatetime(24 * 60));
  const [reason, setReason] = useState("");
  const [finalSeverity, setFinalSeverity] = useState(report.severity ?? "HIGH");
  const [triagerPct, setTriagerPct] = useState(() => {
    const allocs = report.allocations ?? [];
    const total = allocs.reduce((a, x) => a + BigInt(x.amount), 0n);
    const tri = allocs.find((a) => a.role === "TRIAGER");
    if (!tri || total === 0n) return 0;
    return Number((BigInt(tri.amount) * 100n) / total);
  });
  const [triagerAddr, setTriagerAddr] = useState(
    report.allocations?.find((a) => a.role === "TRIAGER")?.recipientAddress ?? sessionAddress ?? "",
  );
  // Only the reporter and the acting SECURITY_LEAD wallets are pre-approved recipients; any other address needs a recipientSignature.
  const triagerProofNeeded = !!triagerAddr && !!sessionAddress && !!report.reporterAddress && triagerAddr.toLowerCase() !== sessionAddress.toLowerCase() && triagerAddr.toLowerCase() !== report.reporterAddress.toLowerCase();
  const st = report.status;
  const isLead = role === "SECURITY_LEAD";
  const isFin = role === "FINANCE";

  const total = (report.allocations ?? []).reduce((a, x) => a + BigInt(x.amount), 0n);
  const canSplit = isLead && !report.payoutId && (st === "EMBARGOED" || st === "READY") && report.payoutMode === "PUBLIC_ROUTING" && report.allocations && report.allocations.length > 0;

  const saveSplit = async () => {
    if (!report.recipientAddress) return;
    const pct = BigInt(Math.max(0, Math.min(50, Math.floor(triagerPct))));
    const triAmt = (total * pct) / 100n;
    const finderAmt = total - triAmt;
    const allocations: { role: string; amount: string; recipientAddress?: string; recipientSignature?: string }[] = [
      { role: "FINDER", amount: finderAmt.toString(), recipientAddress: report.recipientAddress },
    ];
    if (triAmt > 0n) {
      const needsProof = !!report.reporterAddress && triagerAddr.toLowerCase() !== report.reporterAddress.toLowerCase();
      if (needsProof) {
        // Every non-reporter recipient (including the acting lead) must sign its own allocation.
        const eth = (window as unknown as { ethereum?: { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> } }).ethereum;
        if (!eth) {
          alert("Connect a wallet for the triager address to sign its allocation proof");
          return;
        }
        const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
        if (!accounts?.[0] || accounts[0].toLowerCase() !== triagerAddr.toLowerCase()) {
          alert("Connected wallet must match the triager address to sign its allocation proof");
          return;
        }
        const msg = ["Pongo payout recipient", `Entity: ${report.programId}`, `Recipient: ${triagerAddr.toLowerCase()}`, `Label: allocation:${report.id}:TRIAGER:${triAmt.toString()}`].join("\n");
        const sig = (await eth.request({ method: "personal_sign", params: [msg, accounts[0]] })) as string;
        allocations.push({ role: "TRIAGER", amount: triAmt.toString(), recipientAddress: triagerAddr, recipientSignature: sig });
      } else {
        allocations.push({ role: "TRIAGER", amount: triAmt.toString(), recipientAddress: triagerAddr });
      }
    }
    setAllocations(report.id, allocations);
  };

  return (
    <div className="grid gap-3">
      <div>
        <p className="font-mono text-[11px] text-ink/60">#{report.id.toUpperCase()}</p>
        <h3 className="font-display text-2xl leading-tight mt-1">{report.title}</h3>
        <div className="flex flex-wrap gap-2 mt-2">
          {report.severity && <SeverityPill value={report.severity} />}
          <StatusPill value={st} />
          <span className="pill pill-low">{report.payoutMode === "SHIELDED_BALANCE" ? "SHIELDED BALANCE" : "PUBLIC ROUTING"}</span>
        </div>
        <p className="font-mono text-[11px] text-ink/65 mt-2">
          program: {programName ?? report.programId} · reporter: {shortAddr(report.reporterAddress)} · {report.createdAt ? timeAgo(report.createdAt) : ""}
        </p>
      </div>

      <div className="border-2 border-ink rounded-lg p-3 bg-paper">
        <p className="zlabel">PoC summary</p>
        <p className="text-[13px] whitespace-pre-wrap leading-snug">{report.pocSummary ?? "-"}</p>
      </div>

      <div className="grid gap-1 font-mono text-[11px]">
        {report.recipientAddress && <p className="break-all"><span className="text-ink/60">recipient: </span>{report.recipientAddress}</p>}
        {report.recipientInfoRaw && <p className="break-all"><span className="text-ink/60">recipientInfoRaw: </span>{shortAddr(report.recipientInfoRaw, 18, 12)} <span className="text-ink/50">(stored raw)</span></p>}
        {report.releaseAt && (
          <p>
            <span className="text-ink/60">releaseAt: </span>
            {new Date(report.releaseAt).toLocaleString()}
            {report.embargo && report.embargo.msRemaining > 0 && st === "EMBARGOED" ? ` (⏱ ${countdown(report.embargo.msRemaining)})` : ""}
          </p>
        )}
        {report.payoutId && <p><span className="text-ink/60">payoutId: </span>{report.payoutId}</p>}
      </div>

      {report.allocations && report.allocations.length > 0 && (
        <div className="border-2 border-ink rounded-lg p-3 bg-paper">
          <p className="zlabel">Reward allocations (split)</p>
          <ul className="space-y-1 font-mono text-[11px]">
            {report.allocations.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2">
                <span>{a.role} → {a.recipientAddress ? shortAddr(a.recipientAddress) : "shielded"}</span>
                <span className="font-bold">{fmtUnits(a.amount, 18, 2)} USDT {a.payoutItemStatus ? `· ${a.payoutItemStatus}` : ""}</span>
              </li>
            ))}
          </ul>
          {canSplit && (
            <div className="mt-2 pt-2 border-t border-dashed border-ink/40 grid gap-2">
              <p className="font-mono text-[10px] font-bold uppercase">Finder / Triager split (SECURITY_LEAD)</p>
              <div className="flex gap-2 items-end flex-wrap">
                <label className="w-[90px]">
                  <span className="zlabel">Triager %</span>
                  <input type="number" min={0} max={50} className="zinput py-1! text-[12px] font-mono" value={triagerPct} onChange={(e) => setTriagerPct(Number(e.target.value))} />
                </label>
                <label className="flex-1 min-w-[160px]">
                  <span className="zlabel">Triager address</span>
                  <input className="zinput py-1! text-[11px] font-mono" value={triagerAddr} onChange={(e) => setTriagerAddr(e.target.value)} placeholder="0x…" disabled={triagerPct === 0} />
                </label>
              </div>
              <p className="font-mono text-[10px] text-ink/65">
                {triagerProofNeeded
                  ? "This address is not the reporter; saving will ask that wallet (window.ethereum) to sign its allocation proof."
                  : "Same as the reporter wallet; no extra signature needed."}
              </p>
              <button className="zbtn zbtn-sm" disabled={busy} onClick={saveSplit}>SAVE SPLIT ({triagerPct}% TRIAGER)</button>
            </div>
          )}
        </div>
      )}

      <div>
        <p className="zlabel">Role actions - {role ?? "not signed in"}</p>
        <div className="grid gap-2">
          {st === "SUBMITTED" && (
            <button className="zbtn zbtn-butter zbtn-sm" disabled={busy || !isLead} onClick={() => triage(report.id, { action: "START_TRIAGE" })}>START TRIAGE (SECURITY_LEAD)</button>
          )}
          {st === "TRIAGING" && (
            <div className="border-2 border-ink rounded-lg p-2.5 bg-paper grid gap-2">
              <label>
                <span className="zlabel">Final severity (SECURITY_LEAD)</span>
                <select className="zinput py-1.5! text-[12px] font-mono" value={finalSeverity} onChange={(e) => setFinalSeverity(e.target.value)}>
                  {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>
                <span className="zlabel">releaseAt (embargo deadline)</span>
                <input type="datetime-local" className="zinput py-1.5! text-[12px] font-mono" value={releaseAt} onChange={(e) => setReleaseAt(e.target.value)} />
              </label>
              <button className="zbtn zbtn-butter zbtn-sm" disabled={busy || !isLead} onClick={() => triage(report.id, { action: "EMBARGO", releaseAt: new Date(releaseAt).toISOString(), severity: finalSeverity })}>
                EMBARGO UNTIL releaseAt
              </button>
            </div>
          )}
          {st === "EMBARGOED" && (
            <>
              <button className="zbtn zbtn-lime zbtn-sm" disabled={busy || !(isLead || isFin)} onClick={() => triage(report.id, { action: "RELEASE" })}>RELEASE → READY (after releaseAt)</button>
              <div className="border-2 border-dashed border-ink rounded-lg p-2.5 bg-paper grid gap-2">
                <label>
                  <span className="zlabel">Early release - reason (FINANCE only)</span>
                  <input className="zinput py-1.5! text-[12px]" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="patch is live on mainnet" />
                </label>
                <button className="zbtn zbtn-coral zbtn-sm" disabled={busy || !isFin} onClick={() => triage(report.id, { action: "EARLY_RELEASE", reason })}>EARLY RELEASE (FINANCE + reason)</button>
              </div>
            </>
          )}
          {st !== "PAID" && st !== "REJECTED" && (
            <button className="zbtn zbtn-sm" disabled={busy || !isLead || !!report.payoutId} onClick={() => triage(report.id, { action: "REJECT" })}>REJECT REPORT</button>
          )}
          {st === "READY" && <p className="text-[12px] text-ink/70">Report is READY - tick its row in the table to load it into the Payout Executor.</p>}
          {st === "REJECTED" && <p className="text-[12px] font-bold">Report rejected.</p>}
          {st === "PAID" && <p className="text-[12px] font-bold">✓ Paid privately.</p>}
          {!isLead && !isFin && <p className="text-[12px] text-ink/70">Sign in as SECURITY_LEAD or FINANCE to act on this report.</p>}
        </div>
      </div>

      {report.approvalLogs && report.approvalLogs.length > 0 && (
        <div>
          <p className="zlabel">Approval log (hash-chained)</p>
          <ul className="space-y-1 font-mono text-[10px]">
            {report.approvalLogs.map((l) => (
              <li key={l.id} className="border-b border-ink/15 pb-1">
                <b>{l.actorRole}</b> · {l.action} · {new Date(l.timestamp).toLocaleString()}
                {l.actorAddress ? ` · ${shortAddr(l.actorAddress)}` : ""}
                {l.hash ? <span className="text-ink/45"> · #{l.hash.slice(0, 8)}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
