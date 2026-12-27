"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePongo } from "@/components/PongoProvider";
import { SeverityPill, StatusPill, apiCall, countdown, fmtUnits, shortAddr, timeAgo } from "@/components/ui";
import { CornerBrackets, Crosshair, SectionRail } from "@/components/HudPrimitives";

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
    <div>
      <SectionRail index="01" total="03" label="PROTOCOL CONSOLE" />
      <div className="mx-auto max-w-[1200px] border-x border-[#ebeafa]/[0.08] pb-8">
        {/* Console Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-8 pt-7 pb-5 border-b border-[#ebeafa]/[0.08]">
          <div>
            <p className="font-mono text-[10px] font-medium tracking-[0.16em] uppercase text-[#ededf8]/48">Protocol console</p>
            <h1 className="text-2xl sm:text-4xl font-medium tracking-[-0.02em] text-hero-grad mt-1">Triage &amp; payout desk</h1>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {session ? (
              <>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#ededf8]/48">SIGNED IN</span>
                <span className={`pill ${session.role === "FINANCE" ? "pill-ready" : session.role === "SECURITY_LEAD" ? "pill-medium" : "pill-low"}`}>
                  {session.role} · {shortAddr(session.address)}
                </span>
              </>
            ) : authReady ? (
              <>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#ffd86b]">STAFF SIGN-IN REQUIRED</span>
                <button className="hbtn hbtn-primary hbtn-sm" onClick={() => setAuthOpen(true)}>SIGN IN</button>
                {demoMode && (
                  <>
                    <button className="hbtn hbtn-sm" onClick={() => demoSignIn("SECURITY_LEAD")}>DEMO: LEAD</button>
                    <button className="hbtn hbtn-sm" onClick={() => demoSignIn("FINANCE")}>DEMO: FINANCE</button>
                  </>
                )}
              </>
            ) : null}
          </div>
        </div>

        {!staff && (
          <div className="px-5 sm:px-8 py-3 border-b border-dashed border-[#f3ba2f]/35 bg-[#f3ba2f]/[0.05] text-[13px] font-light text-[#ffd86b]">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] mr-2">[ PUBLIC VIEW ]</span>
            Report titles, PoC text, recipients and splits are hidden.{" "}
            {session ? `Your role (${session.role}) cannot triage or pay out.` : "Sign in as SECURITY_LEAD or FINANCE to see and act on reports."}
          </div>
        )}

        {/* KPI Metric Rail */}
        <section className="relative grid sm:grid-cols-2 lg:grid-cols-4 border-b border-[#ebeafa]/[0.08]">
          <Crosshair className="absolute -left-[5px] -top-[5px]" />
          <Crosshair className="absolute -right-[5px] -top-[5px]" />

          {/* Private Balance */}
          <div className="p-5 border-b lg:border-b-0 sm:border-r border-[#ebeafa]/[0.08]">
            <div className="flex items-start justify-between">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#ededf8]/48">Private balance</p>
              <span className="h-2 w-2 rounded-full bg-[#00ffd5] shadow-[0_0_8px_#00ffd5]" />
            </div>
            <div className="mt-3 flex items-center gap-2.5">
              {revealed ? (
                <p className="text-2xl font-medium leading-none text-[#ededf8]">
                  0.00 <span className="font-mono text-xs text-[#ededf8]/55">USDT</span>
                </p>
              ) : (
                <span className="redacted font-mono text-xl leading-none">000.00</span>
              )}
              <button className="hbtn hbtn-sm" onClick={() => setRevealed((v) => !v)}>
                {revealed ? "HIDE" : "REVEAL"}
              </button>
            </div>
            <p className="font-mono text-[10px] text-[#ededf8]/45 mt-3">
              HINKAL SHIELDED · <span className="pill pill-mock">ADAPTER</span>
            </p>
            <button
              className="hbtn hbtn-bnb hbtn-sm mt-3"
              onClick={() => toast("info", "Top-up requires HINKAL_ADAPTER=sdk + a funded treasury (Stage 5 live test)")}
            >
              + SHIELD / TOP-UP
            </button>
          </div>

          {/* Pool Allocated */}
          <div className="p-5 border-b lg:border-b-0 lg:border-r border-[#ebeafa]/[0.08]">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#ededf8]/48">Bounty pool allocated</p>
            <p className="text-3xl font-medium mt-3 leading-none text-bnb-grad">{fmtUnits(counts.pool, 18, 0)}</p>
            <p className="font-mono text-[11px] text-[#ededf8]/55 mt-2.5">USDT across {programs.length} programs</p>
          </div>

          {/* Queue */}
          <div className="p-5 border-b sm:border-b-0 sm:border-r border-[#ebeafa]/[0.08]">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#ededf8]/48">Active queue</p>
            <p className="text-3xl font-medium mt-3 leading-none text-[#ededf8]">{counts.inTriage + counts.embargoed}</p>
            <p className="font-mono text-[11px] text-[#ededf8]/55 mt-2.5">
              {counts.inTriage} triaging // {counts.embargoed} embargoed // {counts.ready} ready
            </p>
          </div>

          {/* Telemetry */}
          <div className="p-5">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#ededf8]/48">Settlement status</p>
              <span className="pill pill-ready">PRIVATE</span>
            </div>
            <p className="text-xl font-medium mt-3 text-ai-grad">
              {reports.filter((r) => r.status === "PAID").length} paid privately
            </p>
            <p className="text-[12px] font-light mt-2 leading-snug text-[#ededf8]/58">
              {reports.length === 0 ? "No reports yet. Submit one from a program page." : `${reports.length} total reports tracked on BNB 56.`}
            </p>
          </div>
        </section>

        {/* Main Queue + Sidebar */}
        <section className="grid lg:grid-cols-[1fr_360px] gap-6 px-5 sm:px-8 py-7">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-xl font-medium text-[#ededf8]">Triage &amp; embargo queue</h2>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  className="hinput w-[190px]! py-1.5! text-[12px] font-mono"
                  placeholder="Search report / program…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                <div className="flex gap-1 flex-wrap">
                  {SEVERITY_FILTERS.map((s) => (
                    <button
                      key={s}
                      onClick={() => setSev(s)}
                      className={`pill cursor-pointer transition-opacity ${
                        sev === s ? (s === "ALL" ? "pill-ready" : `pill-${s.toLowerCase()}`) : "pill-low opacity-50 hover:opacity-90"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="bracket-box hud-card overflow-hidden">
              <CornerBrackets />
              {loadErr && <p className="p-4 font-mono text-xs text-[#ff8aa1]">Failed to load: {loadErr}</p>}
              {!loaded && <p className="p-6 font-mono text-xs text-[#ededf8]/55">Loading queue…</p>}
              {loaded && filtered.length === 0 && (
                <div className="p-10 text-center">
                  <p className="font-medium text-[#ededf8]">No matching reports.</p>
                  <p className="text-sm font-light text-[#ededf8]/55 mt-1">
                    Submit a new report from a <Link className="underline text-[#9eb7f8]" href="/#programs">program page</Link>.
                  </p>
                </div>
              )}
              {filtered.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="htable min-w-[680px]">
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
                          <tr
                            key={r.id}
                            className="hover:bg-[#ebeafa]/[0.04] cursor-pointer transition-colors"
                            onClick={() => setDrawerId(r.id)}
                          >
                            <td onClick={(e) => e.stopPropagation()}>
                              {selectable ? (
                                <input
                                  type="checkbox"
                                  aria-label={`Select report ${r.id}`}
                                  checked={selected.includes(r.id)}
                                  onChange={() => toggleSelect(r.id)}
                                  className="h-4 w-4 accent-[#00ffd5]"
                                />
                              ) : (
                                <span className="text-[#ededf8]/25">-</span>
                              )}
                            </td>
                            <td className="font-mono text-[11px] whitespace-nowrap">
                              <span className="font-medium text-[#ededf8]">#{r.id.slice(-5).toUpperCase()}</span>
                              <span className="text-[#ededf8]/35"> // </span>
                              <span className="text-[#ededf8]/72">{pr?.name ?? "?"}</span>
                              {r.createdAt && <p className="text-[10px] text-[#ededf8]/40">{timeAgo(r.createdAt)}</p>}
                            </td>
                            <td className="max-w-[240px]">
                              {r.embargoed || !r.title ? (
                                <p className="font-mono text-[11px] text-[#ffd86b]/70 italic">Embargoed - hidden until release</p>
                              ) : (
                                <>
                                  <p className="font-medium text-[#ededf8] truncate" title={r.title}>{r.title}</p>
                                  <p className="font-mono text-[10px] text-[#ededf8]/45">{r.payoutMode === "SHIELDED_BALANCE" ? "SHIELDED" : "PUBLIC"}</p>
                                </>
                              )}
                            </td>
                            <td>{r.severity ? <SeverityPill value={r.severity} /> : <span className="pill pill-embargoed">HIDDEN</span>}</td>
                            <td>
                              <StatusPill value={r.status} />
                              {r.status === "EMBARGOED" && r.embargo?.releaseAt && (
                                <p className="font-mono text-[10px] text-[#ffd86b]/80 mt-1">
                                  ⏱ {countdown(new Date(r.embargo.releaseAt).getTime() - Date.now())}
                                </p>
                              )}
                            </td>
                            <td className="font-mono text-[12px] font-medium whitespace-nowrap text-[#ffd86b]">
                              {r.embargoed ? "-" : <>{fmtUnits(reward, 18, 0)} <span className="text-[10px] text-[#ededf8]/50">USDT</span></>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="lg:hidden mt-6">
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

            <div className="bracket-box hud-card p-5">
              <CornerBrackets />
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#ededf8]">Recent payouts</h3>
                <span className="pill pill-low">{payouts.length}</span>
              </div>
              {payouts.length === 0 ? (
                <p className="text-sm font-light text-[#ededf8]/52">No payouts yet.</p>
              ) : (
                <ul className="space-y-2.5">
                  {payouts.slice(0, 5).map((p) => (
                    <li key={p.id} className="border border-[#ebeafa]/10 bg-[#040414] px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-medium text-[#ededf8]">#{p.id.slice(-5).toUpperCase()}</span>
                        <StatusPill value={p.status} />
                      </div>
                      <p className="font-mono text-[11px] text-[#ededf8]/62 mt-1.5">
                        {p.mode.replaceAll("_", " ")} · <span className="text-[#ffd86b]">{fmtUnits(p.totalAmount, 18, 2)} USDT</span>
                      </p>
                      {staff && ["PENDING", "RECONCILING", "PARTIAL"].includes(p.status) && (
                        <button
                          className="hbtn hbtn-sm mt-2 w-full"
                          disabled={busy}
                          onClick={() => poll(p.id)}
                        >
                          ⟳ POLL STATUS
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bracket-box hud-card p-5">
              <CornerBrackets />
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#ededf8]">TOP RESEARCHERS</h3>
                <span className="pill pill-mock">DEMO</span>
              </div>
              <ul className="space-y-2">
                {LEADERBOARD.map((l) => (
                  <li key={l.rank} className="flex items-center justify-between gap-2 border-b border-[#ebeafa]/[0.06] pb-1.5 last:border-b-0">
                    <span className="font-mono text-[12px] text-[#ededf8]/80">
                      <span className="text-[#9eb7f8]">#{l.rank}</span> {l.handle}
                    </span>
                    <span className="font-mono text-[12px] font-medium text-[#00ffd5]">{l.amount}</span>
                  </li>
                ))}
              </ul>
              <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#ededf8]/40 mt-2.5">
                placeholder telemetry — replaced once indexer is live
              </p>
            </div>
          </aside>
        </section>

        {/* Slide-Over Report Drawer */}
        {drawerId && (
          <div className="fixed inset-0 z-50 flex justify-end bg-[#01010d]/75 backdrop-blur-sm" onClick={() => setDrawerId(null)}>
            <div
              className="h-full w-full max-w-[480px] overflow-y-auto hud-glass border-l border-[#ebeafa]/16 p-5 sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4 border-b border-[#ebeafa]/12 pb-3.5">
                <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-[#ededf8]">REPORT DETAIL</p>
                <button className="hbtn hbtn-sm px-2.5!" onClick={() => setDrawerId(null)}>✕</button>
              </div>
              {!drawer ? (
                <p className="font-mono text-xs text-[#ededf8]/55">Loading…</p>
              ) : !staff && drawer.pocSummary === undefined ? (
                <p className="text-sm font-light text-[#ededf8]/65">
                  Sign in as SECURITY_LEAD or FINANCE (or as the reporter) to see full report details.
                </p>
              ) : (
                <ReportDetail
                  report={drawer}
                  role={role}
                  busy={busy}
                  triage={triage}
                  setAllocations={setAllocations}
                  programName={programById[drawer.programId]?.name}
                  sessionAddress={session?.address ?? null}
                />
              )}
            </div>
          </div>
        )}
      </div>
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
    <div className="bracket-box hud-card p-5">
      <CornerBrackets />
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#ededf8]">PAYOUT EXECUTOR</h3>
        <span className={`pill ${canPay ? "pill-ready" : "pill-low"}`}>{canPay ? "FINANCE" : "VIEW ONLY"}</span>
      </div>
      <p className="text-[12px] font-light text-[#ededf8]/60 leading-relaxed mb-3">
        Tick <b className="font-medium text-[#ededf8]">READY</b> reports in the table, pick a mode, then execute. Payouts are split by the report&apos;s reward allocations and require a FINANCE session.
      </p>
      <div className="grid gap-2">
        {PAYOUT_MODES.map((m) => (
          <button
            key={m.id}
            onClick={() => setPayoutMode(m.id)}
            className={`text-left border px-3 py-2 transition-all cursor-pointer ${
              payoutMode === m.id
                ? "border-[#00ffd5]/55 bg-[#00ffd5]/[0.08]"
                : "border-[#ebeafa]/10 bg-[#040414] opacity-70 hover:opacity-100"
            }`}
          >
            <p className="font-mono text-[10px] font-medium tracking-[0.08em] text-[#ededf8]">{m.label}</p>
            <p className="text-[11px] font-light text-[#ededf8]/55 leading-tight mt-0.5">{m.desc}</p>
          </button>
        ))}
      </div>
      <label className="block mt-3">
        <span className="hlabel">txCompletionTime (optional)</span>
        <input type="datetime-local" className="hinput py-1.5! text-[12px] font-mono" value={completionTime} onChange={(e) => setCompletionTime(e.target.value)} />
      </label>
      <div className="flex items-center justify-between gap-2 mt-4">
        <span className="font-mono text-[11px] text-[#ededf8]/75">{selectedCount} selected</span>
        <button className="hbtn hbtn-teal hbtn-sm" disabled={busy || selectedCount === 0 || !canPay} onClick={executePayout}>
          {busy ? "WORKING…" : "EXECUTE PAYOUT ▸"}
        </button>
      </div>

      {lastPayout && (
        <div className="mt-4 border border-[#ebeafa]/16 bg-[#040414] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-medium text-[#ededf8]">#{lastPayout.id.slice(-6).toUpperCase()}</span>
            <StatusPill value={lastPayout.status} />
          </div>
          <p className="font-mono text-[11px] text-[#ededf8]/75 mt-1.5">
            {lastPayout.mode} · <span className="text-[#ffd86b]">{fmtUnits(lastPayout.totalAmount, 18, 2)} USDT</span>
          </p>
          {lastPayout.scheduleId && (
            <p className="font-mono text-[11px] break-all mt-1.5 text-[#9eb7f8]">
              scheduleId: <b className="font-medium text-[#ededf8]">{lastPayout.scheduleId}</b>
            </p>
          )}
          {(lastPayout.depositTxHash || lastPayout.txHash) && (
            <p className="font-mono text-[10px] break-all mt-1 text-[#ededf8]/50">
              tx: {lastPayout.depositTxHash ?? lastPayout.txHash}
            </p>
          )}
          {lastPayout.items && lastPayout.items.length > 0 && (
            <ul className="mt-2.5 space-y-1.5">
              {lastPayout.items.map((it, i) => (
                <li key={it.id} className="flex items-center justify-between gap-2 font-mono text-[10px] border-t border-[#ebeafa]/10 pt-1.5 text-[#ededf8]/72">
                  <span>leg {i + 1}: {fmtUnits(it.amount, 18, 2)} USDT {it.recipientAddress ? shortAddr(it.recipientAddress) : "shielded"}</span>
                  <StatusPill value={it.status} />
                </li>
              ))}
            </ul>
          )}
          {["PENDING", "RECONCILING", "PARTIAL"].includes(lastPayout.status) && (
            <button className="hbtn hbtn-primary hbtn-sm mt-3 w-full" disabled={busy} onClick={() => poll(lastPayout.id)}>
              ⟳ POLL / VERIFY RECEIPT
            </button>
          )}
          {lastPayout.status === "COMPLETED" && (
            <div className="mt-2 flex justify-end">
              <span className="pill pill-paid">✓ SETTLED PRIVATELY</span>
            </div>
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
  const triagerProofNeeded = !!triagerAddr && !!report.reporterAddress && triagerAddr.toLowerCase() !== report.reporterAddress.toLowerCase();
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
    <div className="grid gap-4">
      <div>
        <p className="font-mono text-[10px] text-[#ededf8]/45">#{report.id.toUpperCase()}</p>
        <h3 className="text-xl font-medium leading-tight mt-1 text-[#ededf8]">{report.title}</h3>
        <div className="flex flex-wrap gap-2 mt-2.5">
          {report.severity && <SeverityPill value={report.severity} />}
          <StatusPill value={st} />
          <span className="pill pill-low">{report.payoutMode === "SHIELDED_BALANCE" ? "SHIELDED BALANCE" : "PUBLIC ROUTING"}</span>
        </div>
        <p className="font-mono text-[11px] text-[#ededf8]/52 mt-2.5">
          program: {programName ?? report.programId} · reporter: {shortAddr(report.reporterAddress)} · {report.createdAt ? timeAgo(report.createdAt) : ""}
        </p>
      </div>

      <div className="border border-[#ebeafa]/12 bg-[#040414] p-3.5">
        <p className="hlabel">PoC summary</p>
        <p className="text-[13px] font-light whitespace-pre-wrap leading-relaxed text-[#ededf8]/80">{report.pocSummary ?? "-"}</p>
      </div>

      <div className="grid gap-1.5 font-mono text-[11px] text-[#ededf8]/75">
        {report.recipientAddress && <p className="break-all"><span className="text-[#ededf8]/45">recipient: </span>{report.recipientAddress}</p>}
        {report.recipientInfoRaw && (
          <p className="break-all">
            <span className="text-[#ededf8]/45">recipientInfoRaw: </span>
            {shortAddr(report.recipientInfoRaw, 18, 12)} <span className="text-[#ededf8]/40">(stored raw)</span>
          </p>
        )}
        {report.releaseAt && (
          <p>
            <span className="text-[#ededf8]/45">releaseAt: </span>
            {new Date(report.releaseAt).toLocaleString()}
            {report.embargo && report.embargo.msRemaining > 0 && st === "EMBARGOED" ? ` (⏱ ${countdown(report.embargo.msRemaining)})` : ""}
          </p>
        )}
        {report.payoutId && <p><span className="text-[#ededf8]/45">payoutId: </span>{report.payoutId}</p>}
      </div>

      {report.allocations && report.allocations.length > 0 && (
        <div className="border border-[#ebeafa]/12 bg-[#040414] p-3.5">
          <p className="hlabel">Reward allocations (split)</p>
          <ul className="space-y-1.5 font-mono text-[11px] text-[#ededf8]/80">
            {report.allocations.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2">
                <span>{a.role} → {a.recipientAddress ? shortAddr(a.recipientAddress) : "shielded"}</span>
                <span className="font-medium text-[#ffd86b]">{fmtUnits(a.amount, 18, 2)} USDT {a.payoutItemStatus ? `· ${a.payoutItemStatus}` : ""}</span>
              </li>
            ))}
          </ul>
          {canSplit && (
            <div className="mt-3 pt-3 border-t border-dashed border-[#ebeafa]/15 grid gap-2.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#9eb7f8]">Finder / Triager split (SECURITY_LEAD)</p>
              <div className="flex gap-2 items-end flex-wrap">
                <label className="w-[90px]">
                  <span className="hlabel">Triager %</span>
                  <input type="number" min={0} max={50} className="hinput py-1! text-[12px] font-mono" value={triagerPct} onChange={(e) => setTriagerPct(Number(e.target.value))} />
                </label>
                <label className="flex-1 min-w-[160px]">
                  <span className="hlabel">Triager address</span>
                  <input className="hinput py-1! text-[11px] font-mono" value={triagerAddr} onChange={(e) => setTriagerAddr(e.target.value)} placeholder="0x…" disabled={triagerPct === 0} />
                </label>
              </div>
              <p className="font-mono text-[10px] text-[#ededf8]/50">
                {triagerProofNeeded
                  ? "This address is not the reporter; saving will ask that wallet (window.ethereum) to sign its allocation proof."
                  : "Same as the reporter wallet; no extra signature needed."}
              </p>
              <button className="hbtn hbtn-sm" disabled={busy} onClick={saveSplit}>SAVE SPLIT ({triagerPct}% TRIAGER)</button>
            </div>
          )}
        </div>
      )}

      <div>
        <p className="hlabel">Role actions — {role ?? "not signed in"}</p>
        <div className="grid gap-2">
          {st === "SUBMITTED" && (
            <button className="hbtn hbtn-bnb hbtn-sm" disabled={busy || !isLead} onClick={() => triage(report.id, { action: "START_TRIAGE" })}>
              START TRIAGE (SECURITY_LEAD)
            </button>
          )}
          {st === "TRIAGING" && (
            <div className="border border-[#ebeafa]/12 bg-[#040414] p-3 grid gap-2.5">
              <label>
                <span className="hlabel">Final severity (SECURITY_LEAD)</span>
                <select className="hinput py-1.5! text-[12px] font-mono" value={finalSeverity} onChange={(e) => setFinalSeverity(e.target.value)}>
                  {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>
                <span className="hlabel">releaseAt (embargo deadline)</span>
                <input type="datetime-local" className="hinput py-1.5! text-[12px] font-mono" value={releaseAt} onChange={(e) => setReleaseAt(e.target.value)} />
              </label>
              <button className="hbtn hbtn-bnb hbtn-sm" disabled={busy || !isLead} onClick={() => triage(report.id, { action: "EMBARGO", releaseAt: new Date(releaseAt).toISOString(), severity: finalSeverity })}>
                EMBARGO UNTIL releaseAt
              </button>
            </div>
          )}
          {st === "EMBARGOED" && (
            <>
              <button className="hbtn hbtn-teal hbtn-sm" disabled={busy || !(isLead || isFin)} onClick={() => triage(report.id, { action: "RELEASE" })}>
                RELEASE → READY (after releaseAt)
              </button>
              <div className="border border-dashed border-[#ff2e58]/35 bg-[#ff2e58]/[0.05] p-3 grid gap-2">
                <label>
                  <span className="hlabel">Early release — reason (FINANCE only)</span>
                  <input className="hinput py-1.5! text-[12px]" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="patch is live on mainnet" />
                </label>
                <button className="hbtn hbtn-crimson hbtn-sm" disabled={busy || !isFin} onClick={() => triage(report.id, { action: "EARLY_RELEASE", reason })}>
                  EARLY RELEASE (FINANCE + reason)
                </button>
              </div>
            </>
          )}
          {st !== "PAID" && st !== "REJECTED" && (
            <button className="hbtn hbtn-sm" disabled={busy || !isLead || !!report.payoutId} onClick={() => triage(report.id, { action: "REJECT" })}>
              REJECT REPORT
            </button>
          )}
          {st === "READY" && <p className="text-[12px] font-light text-[#ededf8]/60">Report is READY — tick its row in the table to load it into the Payout Executor.</p>}
          {st === "REJECTED" && <p className="font-mono text-xs text-[#ededf8]/50">Report rejected.</p>}
          {st === "PAID" && <p className="font-mono text-xs text-[#00ffd5]">✓ Paid privately.</p>}
          {!isLead && !isFin && <p className="text-[12px] font-light text-[#ededf8]/55">Sign in as SECURITY_LEAD or FINANCE to act on this report.</p>}
        </div>
      </div>

      {report.approvalLogs && report.approvalLogs.length > 0 && (
        <div>
          <p className="hlabel">Approval log (hash-chained)</p>
          <ul className="space-y-1.5 font-mono text-[10px] text-[#ededf8]/68">
            {report.approvalLogs.map((l) => (
              <li key={l.id} className="border-b border-[#ebeafa]/[0.08] pb-1.5">
                <b className="text-[#ededf8]">{l.actorRole}</b> · {l.action} · {new Date(l.timestamp).toLocaleString()}
                {l.actorAddress ? ` · ${shortAddr(l.actorAddress)}` : ""}
                {l.hash ? <span className="text-[#9eb7f8]/70"> · #{l.hash.slice(0, 8)}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
