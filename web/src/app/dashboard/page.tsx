"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePongo } from "@/components/PongoProvider";
import { SeverityPill, StatusPill, apiCall, countdown, fmtUnits, shortAddr, timeAgo } from "@/components/ui";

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
  confidential?: boolean;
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
  const [liveMainnet, setLiveMainnet] = useState<boolean | null>(null);
  const [supportedPayoutModes, setSupportedPayoutModes] = useState<string[]>(["PRIVATE_SEND_BATCH"]);

  const load = useCallback(async () => {
    try {
      const [p, r, pay, h] = await Promise.all([
        apiCall<{ programs: Program[] }>("/api/programs"),
        apiCall<{ reports: Report[] }>("/api/reports"),
        apiCall<{ payouts: Payout[] }>("/api/payouts"),
        apiCall<{
          ok?: boolean;
          pongoMode?: string;
          hinkalAdapter?: string;
          chainId?: number;
          chainVerified?: boolean;
          supportedPayoutModes?: string[];
        }>("/api/health").catch(
          (): {
            ok?: boolean;
            pongoMode?: string;
            hinkalAdapter?: string;
            chainId?: number;
            chainVerified?: boolean;
            supportedPayoutModes?: string[];
          } => ({ ok: false }),
        ),
      ]);
      setPrograms(p.programs);
      setReports(r.reports);
      setPayouts(pay.payouts);
      setLiveMainnet(
        h.ok === true && h.pongoMode === "production" && h.hinkalAdapter === "sdk" && h.chainVerified === true && h.chainId === 56,
      );
      if (Array.isArray(h.supportedPayoutModes) && h.supportedPayoutModes.length > 0) {
        setSupportedPayoutModes(h.supportedPayoutModes);
        if (!h.supportedPayoutModes.includes(payoutMode)) setPayoutMode(h.supportedPayoutModes[0]);
      }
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
    <div className="wrap pt-28 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[#8294a8]/20">
        <div>
          <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-[#ebae7e]">Protocol console · BNB Mainnet 56</p>
          <h1 className="font-editorial text-[36px] sm:text-[50px] leading-[1.06] text-[#f8f1ea] mt-1">
            Triage &amp; <em className="font-editorial-italic text-[#ebae7e]">payout desk</em>
          </h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {session ? (
            <>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8294a8]">SIGNED IN</span>
              <span className={`pill ${session.role === "FINANCE" ? "pill-ready" : session.role === "SECURITY_LEAD" ? "pill-medium" : "pill-low"}`}>
                {session.role} · {shortAddr(session.address)}
              </span>
            </>
          ) : authReady ? (
            <>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#ebae7e]">STAFF SIGN-IN REQUIRED</span>
              <button className="kbtn kbtn-solid kbtn-sm" onClick={() => setAuthOpen(true)}>SIGN IN</button>
              {demoMode && (
                <>
                  <button className="kbtn kbtn-sm" onClick={() => demoSignIn("SECURITY_LEAD")}>DEMO: LEAD</button>
                  <button className="kbtn kbtn-sm" onClick={() => demoSignIn("FINANCE")}>DEMO: FINANCE</button>
                </>
              )}
            </>
          ) : null}
        </div>
      </div>

      {!staff && (
        <div className="mt-5 rounded-2xl border border-dashed border-[#ebae7e]/40 bg-[#ebae7e]/[0.06] px-5 py-3.5 text-[13.5px] font-light text-[#ebae7e]">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] mr-2">[ PUBLIC VIEW ]</span>
          Pre-settlement report titles, severities, PoC text, recipients and splits are hidden.{" "}
          {session ? `Your role (${session.role}) cannot triage or pay out.` : "Sign in as SECURITY_LEAD or FINANCE to see and act on reports."}
        </div>
      )}

      {/* 4 KPI Cards */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
        <div className="glass p-5">
          <div className="flex items-start justify-between">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8294a8]">Treasury signer</p>
            <span
              className={`h-2 w-2 rounded-full ${
                liveMainnet === true ? "bg-[#6ee7b7] shadow-[0_0_8px_#6ee7b7]" : "bg-[#ebae7e] shadow-[0_0_8px_#ebae7e]"
              }`}
            />
          </div>
          <p className="font-editorial text-[26px] mt-3 leading-none text-[#f8f1ea]">
            {liveMainnet === true ? "Mainnet live" : liveMainnet === null ? "Checking…" : "Signer standby"}
          </p>
          <p className="font-mono text-[10px] text-[#8294a8] mt-3">
            {liveMainnet === true ? (
              <>HINKAL SDK · <span className="pill pill-ready">BSC 56 VERIFIED</span></>
            ) : (
              <>SHIELDED BALANCE · <span className="pill pill-triaging">PREVIEW</span></>
            )}
          </p>
          <Link href="/audit" className="kbtn kbtn-peach kbtn-sm mt-3">
            VERIFY VIEWING KEY →
          </Link>
        </div>

        <div className="glass p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8294a8]">Bounty pool allocated</p>
          <p className="font-editorial text-[34px] mt-3 leading-none text-[#ebae7e]">{fmtUnits(counts.pool, 18, 2)}</p>
          <p className="font-mono text-[11px] text-[#8294a8] mt-2.5">USDT across {programs.length} programs</p>
        </div>

        <div className="glass p-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8294a8]">Active queue</p>
          <p className="font-editorial text-[34px] mt-3 leading-none text-[#f8f1ea]">{counts.inTriage + counts.embargoed + counts.ready}</p>
          <p className="font-mono text-[11px] text-[#8294a8] mt-2.5">
            {counts.inTriage} triaging · {counts.embargoed} embargoed · {counts.ready} ready
          </p>
        </div>

        <div className="glass p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8294a8]">Settlement status</p>
            <span className="pill pill-ready">PRIVATE</span>
          </div>
          <p className="font-editorial text-[26px] mt-3 leading-none text-[#6ee7b7]">
            {reports.filter((r) => r.status === "PAID").length} paid privately
          </p>
          <p className="text-[12.5px] font-light mt-2.5 leading-snug text-[#8294a8]">
            {reports.length === 0 ? "No reports yet. Submit one from a program page." : `${reports.length} total reports tracked on BNB 56.`}
          </p>
        </div>
      </section>

      {/* Main Queue + Sidebar */}
      <section className="grid lg:grid-cols-[1fr_360px] gap-6 mt-7">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="font-editorial text-2xl text-[#f8f1ea]">Triage &amp; embargo queue</h2>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                className="kinput w-[210px]! py-1.5! text-[12px] font-mono"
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
                      sev === s ? (s === "ALL" ? "pill-ready" : `pill-${s.toLowerCase()}`) : "pill-low opacity-55 hover:opacity-100"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="glass glass-edge overflow-hidden">
            {loadErr && <p className="p-4 font-mono text-xs text-[#ff9e66]">Failed to load: {loadErr}</p>}
            {!loaded && <p className="p-6 font-mono text-xs text-[#8294a8]">Loading queue…</p>}
            {loaded && filtered.length === 0 && (
              <div className="p-10 text-center">
                <p className="font-editorial text-xl text-[#f8f1ea]">No matching reports.</p>
                <p className="text-sm font-light text-[#8294a8] mt-1">
                  Submit a new report from a <Link className="underline text-[#ebae7e]" href="/#programs">program page</Link>.
                </p>
              </div>
            )}
            {filtered.length > 0 && (
              <div className="overflow-x-auto">
                <table className="ktable min-w-[680px]">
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
                          className="hover:bg-[#1e3d6e]/35 cursor-pointer transition-colors"
                          onClick={() => setDrawerId(r.id)}
                        >
                          <td onClick={(e) => e.stopPropagation()}>
                            {selectable ? (
                              <input
                                type="checkbox"
                                aria-label={`Select report ${r.id}`}
                                checked={selected.includes(r.id)}
                                onChange={() => toggleSelect(r.id)}
                                className="h-4 w-4 accent-[#e66c27]"
                              />
                            ) : (
                              <span className="text-[#8294a8]/35">-</span>
                            )}
                          </td>
                          <td className="font-mono text-[11px] whitespace-nowrap">
                            <span className="font-medium text-[#f8f1ea]">#{r.id.slice(-5).toUpperCase()}</span>
                            <span className="text-[#8294a8]/50"> // </span>
                            <span className="text-[#f8f1ea]/80">{pr?.name ?? "?"}</span>
                            {r.createdAt && <p className="text-[10px] text-[#8294a8]">{timeAgo(r.createdAt)}</p>}
                          </td>
                          <td className="max-w-[240px]">
                            {r.embargoed ? (
                              <p className="font-mono text-[11px] text-[#ebae7e]/80 italic">Embargoed — hidden until release</p>
                            ) : r.confidential || !r.title ? (
                              <p className="font-mono text-[11px] text-[#8294a8] italic">Confidential — hidden until settled</p>
                            ) : (
                              <>
                                <p className="font-medium text-[#f8f1ea] truncate" title={r.title}>{r.title}</p>
                                <p className="font-mono text-[10px] text-[#8294a8]">{r.payoutMode === "SHIELDED_BALANCE" ? "SHIELDED" : "PUBLIC"}</p>
                              </>
                            )}
                          </td>
                          <td>{r.severity ? <SeverityPill value={r.severity} /> : <span className="pill pill-embargoed">HIDDEN</span>}</td>
                          <td>
                            <StatusPill value={r.status} />
                            {r.status === "EMBARGOED" && r.embargo?.releaseAt && (
                              <p className="font-mono text-[10px] text-[#ebae7e] mt-1">
                                ⏱ {countdown(new Date(r.embargo.releaseAt).getTime() - Date.now())}
                              </p>
                            )}
                          </td>
                          <td className="font-mono text-[12px] font-medium whitespace-nowrap text-[#ebae7e]">
                            {r.embargoed || !r.severity ? "-" : <>{fmtUnits(reward, 18, 2)} <span className="text-[10px] text-[#8294a8]">USDT</span></>}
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
              supportedPayoutModes={supportedPayoutModes}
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
              supportedPayoutModes={supportedPayoutModes}
              completionTime={completionTime}
              setCompletionTime={setCompletionTime}
              executePayout={executePayout}
              busy={busy}
              lastPayout={lastPayout}
              poll={poll}
            />
          </div>

          <div className="glass p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-editorial text-xl text-[#f8f1ea]">Recent payouts</h3>
              <span className="pill pill-low">{payouts.length}</span>
            </div>
            {payouts.length === 0 ? (
              <p className="text-sm font-light text-[#8294a8]">No payouts yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {payouts.slice(0, 5).map((p) => (
                  <li key={p.id} className="rounded-xl border border-[#8294a8]/20 bg-[#060e24]/65 px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-[#f8f1ea]">#{p.id.slice(-5).toUpperCase()}</span>
                      <StatusPill value={p.status} />
                    </div>
                    <p className="font-mono text-[11px] text-[#8294a8] mt-1.5">
                      {p.mode.replaceAll("_", " ")} · <span className="text-[#ebae7e]">{fmtUnits(p.totalAmount, 18, 2)} USDT</span>
                    </p>
                    {staff && ["PENDING", "RECONCILING", "PARTIAL"].includes(p.status) && (
                      <button className="kbtn kbtn-sm mt-2 w-full" disabled={busy} onClick={() => poll(p.id)}>
                        ⟳ POLL STATUS
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="glass p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-editorial text-xl text-[#f8f1ea]">Settled by program</h3>
              <span className="pill pill-low">LIVE DB</span>
            </div>
            {programs.length === 0 ? (
              <p className="text-sm font-light text-[#8294a8]">No programs registered yet.</p>
            ) : (
              <ul className="space-y-2">
                {programs.slice(0, 5).map((pr) => {
                  const settledWei = payouts
                    .filter((p) => p.programId === pr.id && p.status === "COMPLETED")
                    .reduce((acc, p) => acc + BigInt(p.totalAmount), 0n);
                  return (
                    <li key={pr.id} className="flex items-center justify-between gap-2 border-b border-[#8294a8]/12 pb-1.5 last:border-b-0">
                      <Link href={`/programs/${pr.id}`} className="font-mono text-[12px] text-[#f8f1ea]/85 hover:text-[#ebae7e] truncate">
                        {pr.name}
                      </Link>
                      <span className="font-mono text-[12px] font-medium text-[#6ee7b7] shrink-0">
                        {fmtUnits(settledWei.toString(), 18, 2)} USDT
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[#8294a8]/70 mt-2.5">
              live totals from completed payouts · bnb 56
            </p>
          </div>
        </aside>
      </section>

      {/* Slide-Over Report Drawer */}
      {drawerId && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#050c1f]/75 backdrop-blur-sm" onClick={() => setDrawerId(null)}>
          <div
            className="h-full w-full max-w-[480px] overflow-y-auto bg-[#0a1633]/96 backdrop-blur-xl border-l border-[#ebae7e]/25 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4 border-b border-[#8294a8]/20 pb-3.5">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-[#ebae7e]">REPORT DETAIL</p>
              <button className="kbtn kbtn-sm px-3!" onClick={() => setDrawerId(null)}>✕</button>
            </div>
            {!drawer ? (
              <p className="font-mono text-xs text-[#8294a8]">Loading…</p>
            ) : !staff && drawer.pocSummary === undefined ? (
              <p className="text-sm font-light text-[#8294a8]">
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
  );
}

function PayoutExecutor(props: {
  role: string | null;
  selectedCount: number;
  payoutMode: string;
  setPayoutMode: (m: string) => void;
  supportedPayoutModes: string[];
  completionTime: string;
  setCompletionTime: (v: string) => void;
  executePayout: () => void;
  busy: boolean;
  lastPayout: Payout | null;
  poll: (id: string) => void;
}) {
  const { role, selectedCount, payoutMode, setPayoutMode, supportedPayoutModes, completionTime, setCompletionTime, executePayout, busy, lastPayout, poll } = props;
  const canPay = role === "FINANCE" && supportedPayoutModes.includes(payoutMode);
  return (
    <div className="glass glass-edge p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-editorial text-xl text-[#f8f1ea]">Payout executor</h3>
        <span className={`pill ${canPay ? "pill-ready" : "pill-low"}`}>{role === "FINANCE" ? "FINANCE" : "VIEW ONLY"}</span>
      </div>
      <p className="text-[12.5px] font-light text-[#8294a8] leading-relaxed mb-3.5">
        Tick <b className="font-medium text-[#f8f1ea]">READY</b> reports in the table, pick a mode, then execute. Payouts are split by the report&apos;s reward allocations and require a FINANCE session.
      </p>
      <div className="grid gap-2">
        {PAYOUT_MODES.map((m) => {
          const enabled = supportedPayoutModes.includes(m.id);
          return (
            <button
              key={m.id}
              disabled={!enabled}
              onClick={() => enabled && setPayoutMode(m.id)}
              className={`text-left rounded-xl border px-3.5 py-2.5 transition-all ${
                !enabled
                  ? "border-[#8294a8]/12 bg-[#060e24]/30 opacity-40 cursor-not-allowed"
                  : payoutMode === m.id
                    ? "border-[#e66c27]/75 bg-[#e66c27]/[0.14] cursor-pointer"
                    : "border-[#8294a8]/20 bg-[#060e24]/60 opacity-75 hover:opacity-100 cursor-pointer"
              }`}
            >
              <p className="font-mono text-[10.5px] font-medium tracking-[0.06em] text-[#f8f1ea]">
                {m.label} {!enabled && "· DISABLED"}
              </p>
              <p className="text-[11.5px] font-light text-[#8294a8] leading-tight mt-0.5">
                {enabled ? m.desc : "Disabled in Mode A-only mainnet configuration"}
              </p>
            </button>
          );
        })}
      </div>
      <label className="block mt-3.5">
        <span className="klabel">txCompletionTime (optional)</span>
        <input type="datetime-local" className="kinput py-1.5! text-[12px] font-mono" value={completionTime} onChange={(e) => setCompletionTime(e.target.value)} />
      </label>
      <div className="flex items-center justify-between gap-2 mt-4">
        <span className="font-mono text-[11px] text-[#f8f1ea]/80">{selectedCount} selected</span>
        <button className="kbtn kbtn-solid kbtn-sm" disabled={busy || selectedCount === 0 || !canPay} onClick={executePayout}>
          {busy ? "WORKING…" : "EXECUTE PAYOUT ▸"}
        </button>
      </div>

      {lastPayout && (
        <div className="mt-4 rounded-xl border border-[#ebae7e]/28 bg-[#060e24]/80 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-medium text-[#f8f1ea]">#{lastPayout.id.slice(-6).toUpperCase()}</span>
            <StatusPill value={lastPayout.status} />
          </div>
          <p className="font-mono text-[11px] text-[#8294a8] mt-1.5">
            {lastPayout.mode} · <span className="text-[#ebae7e]">{fmtUnits(lastPayout.totalAmount, 18, 2)} USDT</span>
          </p>
          {lastPayout.scheduleId && (
            <p className="font-mono text-[11px] break-all mt-1.5 text-[#ebae7e]">
              scheduleId: <b className="font-medium text-[#f8f1ea]">{lastPayout.scheduleId}</b>
            </p>
          )}
          {(lastPayout.depositTxHash || lastPayout.txHash) && (
            <p className="font-mono text-[10px] break-all mt-1 text-[#8294a8]">
              tx: {lastPayout.depositTxHash ?? lastPayout.txHash}
            </p>
          )}
          {lastPayout.items && lastPayout.items.length > 0 && (
            <ul className="mt-2.5 space-y-1.5">
              {lastPayout.items.map((it, i) => (
                <li key={it.id} className="flex items-center justify-between gap-2 font-mono text-[10px] border-t border-[#8294a8]/15 pt-1.5 text-[#f8f1ea]/80">
                  <span>leg {i + 1}: {fmtUnits(it.amount, 18, 2)} USDT {it.recipientAddress ? shortAddr(it.recipientAddress) : "shielded"}</span>
                  <StatusPill value={it.status} />
                </li>
              ))}
            </ul>
          )}
          {["PENDING", "RECONCILING", "PARTIAL"].includes(lastPayout.status) && (
            <button className="kbtn kbtn-peach kbtn-sm mt-3 w-full" disabled={busy} onClick={() => poll(lastPayout.id)}>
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
  const { activeProvider } = usePongo();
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
        const eth = activeProvider ?? (window as unknown as { ethereum?: { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> } }).ethereum;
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
        <p className="font-mono text-[10px] text-[#8294a8]">#{report.id.toUpperCase()}</p>
        <h3 className="font-editorial text-2xl leading-tight mt-1 text-[#f8f1ea]">{report.title}</h3>
        <div className="flex flex-wrap gap-2 mt-2.5">
          {report.severity && <SeverityPill value={report.severity} />}
          <StatusPill value={st} />
          <span className="pill pill-low">{report.payoutMode === "SHIELDED_BALANCE" ? "SHIELDED BALANCE" : "PUBLIC ROUTING"}</span>
        </div>
        <p className="font-mono text-[11px] text-[#8294a8] mt-2.5">
          program: {programName ?? report.programId} · reporter: {shortAddr(report.reporterAddress)} · {report.createdAt ? timeAgo(report.createdAt) : ""}
        </p>
      </div>

      <div className="rounded-xl border border-[#8294a8]/20 bg-[#060e24]/75 p-4">
        <p className="klabel">PoC summary</p>
        <p className="text-[13.5px] font-light whitespace-pre-wrap leading-relaxed text-[#f8f1ea]/85">{report.pocSummary ?? "-"}</p>
      </div>

      <div className="grid gap-1.5 font-mono text-[11px] text-[#f8f1ea]/80">
        {report.recipientAddress && <p className="break-all"><span className="text-[#8294a8]">recipient: </span>{report.recipientAddress}</p>}
        {report.recipientInfoRaw && (
          <p className="break-all">
            <span className="text-[#8294a8]">recipientInfoRaw: </span>
            {shortAddr(report.recipientInfoRaw, 18, 12)} <span className="text-[#8294a8]/70">(stored raw)</span>
          </p>
        )}
        {report.releaseAt && (
          <p>
            <span className="text-[#8294a8]">releaseAt: </span>
            {new Date(report.releaseAt).toLocaleString()}
            {report.embargo && report.embargo.msRemaining > 0 && st === "EMBARGOED" ? ` (⏱ ${countdown(report.embargo.msRemaining)})` : ""}
          </p>
        )}
        {report.payoutId && <p><span className="text-[#8294a8]">payoutId: </span>{report.payoutId}</p>}
      </div>

      {report.allocations && report.allocations.length > 0 && (
        <div className="rounded-xl border border-[#8294a8]/20 bg-[#060e24]/75 p-4">
          <p className="klabel">Reward allocations (split)</p>
          <ul className="space-y-1.5 font-mono text-[11px] text-[#f8f1ea]/85">
            {report.allocations.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2">
                <span>{a.role} → {a.recipientAddress ? shortAddr(a.recipientAddress) : "shielded"}</span>
                <span className="font-medium text-[#ebae7e]">{fmtUnits(a.amount, 18, 2)} USDT {a.payoutItemStatus ? `· ${a.payoutItemStatus}` : ""}</span>
              </li>
            ))}
          </ul>
          {canSplit && (
            <div className="mt-3 pt-3 border-t border-dashed border-[#8294a8]/25 grid gap-2.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#ebae7e]">Finder / Triager split (SECURITY_LEAD)</p>
              <div className="flex gap-2 items-end flex-wrap">
                <label className="w-[90px]">
                  <span className="klabel">Triager %</span>
                  <input type="number" min={0} max={50} className="kinput py-1! text-[12px] font-mono" value={triagerPct} onChange={(e) => setTriagerPct(Number(e.target.value))} />
                </label>
                <label className="flex-1 min-w-[160px]">
                  <span className="klabel">Triager address</span>
                  <input className="kinput py-1! text-[11px] font-mono" value={triagerAddr} onChange={(e) => setTriagerAddr(e.target.value)} placeholder="0x…" disabled={triagerPct === 0} />
                </label>
              </div>
              <p className="font-mono text-[10px] text-[#8294a8]">
                {triagerProofNeeded
                  ? "This address is not the reporter; saving will ask that wallet (window.ethereum) to sign its allocation proof."
                  : "Same as the reporter wallet; no extra signature needed."}
              </p>
              <button className="kbtn kbtn-sm" disabled={busy} onClick={saveSplit}>SAVE SPLIT ({triagerPct}% TRIAGER)</button>
            </div>
          )}
        </div>
      )}

      <div>
        <p className="klabel">Role actions — {role ?? "not signed in"}</p>
        <div className="grid gap-2">
          {st === "SUBMITTED" && (
            <button className="kbtn kbtn-peach kbtn-sm" disabled={busy || !isLead} onClick={() => triage(report.id, { action: "START_TRIAGE" })}>
              START TRIAGE (SECURITY_LEAD)
            </button>
          )}
          {st === "TRIAGING" && (
            <div className="rounded-xl border border-[#8294a8]/20 bg-[#060e24]/75 p-3.5 grid gap-2.5">
              <label>
                <span className="klabel">Final severity (SECURITY_LEAD)</span>
                <select className="kinput py-1.5! text-[12px] font-mono" value={finalSeverity} onChange={(e) => setFinalSeverity(e.target.value)}>
                  {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>
                <span className="klabel">releaseAt (embargo deadline)</span>
                <input type="datetime-local" className="kinput py-1.5! text-[12px] font-mono" value={releaseAt} onChange={(e) => setReleaseAt(e.target.value)} />
              </label>
              <button className="kbtn kbtn-peach kbtn-sm" disabled={busy || !isLead} onClick={() => triage(report.id, { action: "EMBARGO", releaseAt: new Date(releaseAt).toISOString(), severity: finalSeverity })}>
                EMBARGO UNTIL releaseAt
              </button>
            </div>
          )}
          {st === "EMBARGOED" && (
            <>
              <button className="kbtn kbtn-sage kbtn-sm" disabled={busy || !(isLead || isFin)} onClick={() => triage(report.id, { action: "RELEASE" })}>
                RELEASE → READY (after releaseAt)
              </button>
              <div className="rounded-xl border border-dashed border-[#e66c27]/45 bg-[#e66c27]/[0.06] p-3.5 grid gap-2">
                <label>
                  <span className="klabel">Early release — reason (FINANCE only)</span>
                  <input className="kinput py-1.5! text-[12px]" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="patch is live on mainnet" />
                </label>
                <button className="kbtn kbtn-danger kbtn-sm" disabled={busy || !isFin} onClick={() => triage(report.id, { action: "EARLY_RELEASE", reason })}>
                  EARLY RELEASE (FINANCE + reason)
                </button>
              </div>
            </>
          )}
          {st !== "PAID" && st !== "REJECTED" && (
            <button className="kbtn kbtn-sm" disabled={busy || !isLead || !!report.payoutId} onClick={() => triage(report.id, { action: "REJECT" })}>
              REJECT REPORT
            </button>
          )}
          {st === "READY" && <p className="text-[12px] font-light text-[#8294a8]">Report is READY — tick its row in the table to load it into the Payout Executor.</p>}
          {st === "REJECTED" && <p className="font-mono text-xs text-[#8294a8]">Report rejected.</p>}
          {st === "PAID" && <p className="font-mono text-xs text-[#6ee7b7]">✓ Paid privately.</p>}
          {!isLead && !isFin && <p className="text-[12px] font-light text-[#8294a8]">Sign in as SECURITY_LEAD or FINANCE to act on this report.</p>}
        </div>
      </div>

      {report.approvalLogs && report.approvalLogs.length > 0 && (
        <div>
          <p className="klabel">Approval log (hash-chained)</p>
          <ul className="space-y-1.5 font-mono text-[10px] text-[#8294a8]">
            {report.approvalLogs.map((l) => (
              <li key={l.id} className="border-b border-[#8294a8]/15 pb-1.5">
                <b className="text-[#f8f1ea]">{l.actorRole}</b> · {l.action} · {new Date(l.timestamp).toLocaleString()}
                {l.actorAddress ? ` · ${shortAddr(l.actorAddress)}` : ""}
                {l.hash ? <span className="text-[#ebae7e]/80"> · #{l.hash.slice(0, 8)}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
