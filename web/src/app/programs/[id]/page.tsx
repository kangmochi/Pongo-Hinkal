import Link from "next/link";
import { notFound } from "next/navigation";
import { getProgram } from "@/lib/services";
import { AppError } from "@/lib/errors";
import { fmtUnits, shortAddr, timeAgo, SeverityPill, StatusPill } from "@/components/ui";
import { SubmitReportForm } from "@/components/SubmitReportForm";
import { ActivateProgramButton } from "@/components/ActivateProgramButton";

export const dynamic = "force-dynamic";

const TIER_DESC: Record<string, string> = {
  CRITICAL: "Direct loss of funds / protocol insolvency",
  HIGH: "Conditional loss of funds or theft",
  MEDIUM: "Limited impact, griefing, temporary DoS",
  LOW: "Minor / informational",
};

const TIER_BG: Record<string, string> = {
  CRITICAL: "pill-critical",
  HIGH: "pill-high",
  MEDIUM: "pill-medium",
  LOW: "pill-low",
};

const STATUS_BG: Record<string, string> = {
  ACTIVE: "pill-ready",
  PENDING_FUNDING: "pill-triaging",
  PAUSED: "pill-embargoed",
  CLOSED: "pill-rejected",
};

function pct(part: bigint, total: bigint): number {
  if (total === 0n) return 0;
  return Number((part * 10000n) / total) / 100;
}

type PublicReportRow = {
  id: string;
  status: string;
  title?: string;
  severity?: string;
  payoutMode?: string;
  createdAt?: string;
  embargoed?: boolean;
  confidential?: boolean;
};

export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let program;
  try {
    program = await getProgram(id);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }

  const scope = program.scope as { name: string; address?: string; url?: string }[];
  const tiers = program.rewardTiers as Record<string, string>;
  const reports = program.reports as PublicReportRow[];
  const allocated = BigInt(program.allocatedBudget);
  const committed = BigInt(program.budget.committed);
  const remaining = BigInt(program.budget.remaining);
  const usedPct = Math.min(100, pct(committed, allocated));

  return (
    <div className="wrap pt-28 pb-16">
      <div className="mb-5">
        <Link href="/#programs" className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8294a8] hover:text-[#ebae7e] transition-colors">
          ← BACK TO PROGRAMS
        </Link>
      </div>

      <section className="pb-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="font-editorial text-[36px] sm:text-[54px] leading-[1.06] text-[#f8f1ea]">{program.name}</h1>
              <span className={`pill ${STATUS_BG[program.status] ?? "pill-low"}`}>{program.status}</span>
            </div>
            <p className="font-mono text-[11.5px] text-[#8294a8] mt-2">
              /{program.slug} · owner {shortAddr(program.ownerWallet)} · chain {program.chainId}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="font-mono text-[11px] text-[#8294a8] text-left sm:text-right">
              <p className="text-[#f8f1ea]/85">{program.reportCount} report{program.reportCount === 1 ? "" : "s"}</p>
              <p className="mt-0.5">created {timeAgo(program.createdAt as unknown as string)}</p>
            </div>
            {program.status === "ACTIVE" && (
              <a href="#submit-report" className="kbtn kbtn-solid kbtn-sm">
                SUBMIT REPORT ↓
              </a>
            )}
          </div>
        </div>

        {program.status === "PENDING_FUNDING" && <ActivateProgramButton programId={program.id} ownerWallet={program.ownerWallet} />}

        <div className="glass glass-edge p-6 mt-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8294a8]">App-layer bounty pool budget</p>
              <p className="font-editorial text-[36px] leading-none text-[#ebae7e] mt-2">
                {fmtUnits(remaining.toString(), 18, 2)}{" "}
                <span className="font-mono text-xs text-[#8294a8]">USDT remaining</span>
              </p>
            </div>
            <div className="font-mono text-[11.5px] text-[#8294a8] leading-relaxed text-right">
              <p>allocated {fmtUnits(allocated.toString(), 18, 2)}</p>
              <p>committed {fmtUnits(committed.toString(), 18, 2)}</p>
            </div>
          </div>
          <div className="mt-4 h-5 rounded-full border border-[#8294a8]/28 bg-[#060e24]/80 overflow-hidden relative">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#ebae7e]/70 to-[#e66c27]"
              style={{ width: `${usedPct}%` }}
            />
            <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] font-medium tracking-[0.14em] text-[#f8f1ea]">
              {usedPct.toFixed(1)}% COMMITTED
            </span>
          </div>
          <p className="text-[12px] font-light text-[#8294a8] mt-3 leading-snug">
            These figures are Pongo&apos;s app-layer budget bookkeeping. The program&apos;s actual Hinkal private balance is not published on-chain or in this API.
          </p>
        </div>
      </section>

      <section className="grid lg:grid-cols-2 gap-6 pb-8">
        <div className="glass glass-edge p-6">
          <h2 className="font-editorial text-2xl text-[#f8f1ea] mb-4">Scope</h2>
          <ul className="space-y-2.5">
            {scope.map((s) => (
              <li key={s.name} className="rounded-xl border border-[#8294a8]/20 bg-[#060e24]/65 px-4 py-3">
                <p className="font-medium text-[14.5px] text-[#f8f1ea]">{s.name}</p>
                {s.address && <p className="font-mono text-[11px] text-[#8294a8] break-all mt-0.5">{s.address}</p>}
                {s.url && <p className="font-mono text-[11px] text-[#ebae7e] break-all underline mt-0.5">{s.url}</p>}
              </li>
            ))}
          </ul>
          <p className="text-[12px] font-light text-[#8294a8] mt-4 leading-snug">
            Reports outside the contracts above are considered out-of-scope by the security lead.
          </p>
        </div>

        <div className="glass glass-edge p-6">
          <h2 className="font-editorial text-2xl text-[#f8f1ea] mb-4">Reward tiers</h2>
          <table className="ktable">
            <thead>
              <tr>
                <th>Severity</th>
                <th>Reward</th>
                <th className="hidden sm:table-cell">Impact</th>
              </tr>
            </thead>
            <tbody>
              {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((s) => (
                <tr key={s}>
                  <td><span className={`pill ${TIER_BG[s]}`}>{s}</span></td>
                  <td className="font-mono font-medium whitespace-nowrap text-[#ebae7e]">
                    {tiers[s] ? fmtUnits(tiers[s], 18, 2) : "-"} <span className="text-[10px] text-[#8294a8]">USDT</span>
                  </td>
                  <td className="hidden sm:table-cell text-[13px] font-light text-[#8294a8]">{TIER_DESC[s]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[12px] font-light text-[#8294a8] mt-4 leading-snug">
            The security lead confirms the final severity during triage. Per-recipient amounts and splits are never exposed by public APIs.
          </p>
        </div>
      </section>

      <section id="submit-report" className="grid lg:grid-cols-2 gap-6 scroll-mt-28">
        <SubmitReportForm programId={program.id} tiers={tiers} />

        <div className="glass glass-edge p-6 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-4 border-b border-[#8294a8]/18 pb-4">
            <h3 className="font-editorial text-2xl text-[#f8f1ea]">Public reports</h3>
            <span className="pill pill-low">{program.reportCount}</span>
          </div>
          {reports.length === 0 ? (
            <p className="text-sm font-light text-[#8294a8] py-10 text-center">No reports yet. Be the first!</p>
          ) : (
            <div className="overflow-x-auto -mx-6 px-6">
              <table className="ktable min-w-[440px]">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Report</th>
                    <th>Severity</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((r) => (
                    <tr key={r.id}>
                      <td className="font-mono text-[11px] text-[#8294a8]">{r.id.slice(-6)}</td>
                      <td className="max-w-[220px]">
                        {r.embargoed ? (
                          <p className="font-mono text-[11px] text-[#ebae7e]/80 italic">Embargoed — hidden until release</p>
                        ) : r.confidential || !r.title ? (
                          <p className="font-mono text-[11px] text-[#8294a8] italic">Confidential — hidden until settled</p>
                        ) : (
                          <>
                            <p className="font-medium text-[#f8f1ea] truncate" title={r.title}>{r.title}</p>
                            <p className="text-[11px] font-mono text-[#8294a8]">{r.createdAt ? timeAgo(r.createdAt) : ""}</p>
                          </>
                        )}
                      </td>
                      <td>{r.embargoed || r.confidential || !r.severity ? <span className="pill pill-embargoed">HIDDEN</span> : <SeverityPill value={r.severity} />}</td>
                      <td><StatusPill value={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[11.5px] font-light text-[#8294a8] mt-4 leading-snug">
            Pre-settlement titles, severities, PoC contents, recipient addresses, and payout splits are never exposed on this public page.
          </p>
        </div>
      </section>
    </div>
  );
}
