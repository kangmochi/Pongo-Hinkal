import Link from "next/link";
import { notFound } from "next/navigation";
import { getProgram } from "@/lib/services";
import { AppError } from "@/lib/errors";
import { fmtUnits, shortAddr, timeAgo, SeverityPill, StatusPill } from "@/components/ui";
import { SubmitReportForm } from "@/components/SubmitReportForm";
import { ActivateProgramButton } from "@/components/ActivateProgramButton";
import { CornerBrackets, Crosshair, SectionRail } from "@/components/HudPrimitives";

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
    <div>
      <SectionRail index="01" total="03" label="PROGRAM DETAIL" />
      <div className="mx-auto max-w-[1200px] border-x border-[#ebeafa]/[0.08]">
        <div className="px-5 sm:px-8 pt-6">
          <Link href="/#programs" className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#ededf8]/60 hover:text-[#ededf8] transition-colors">
            ← BACK TO PROGRAMS
          </Link>
        </div>

        <section className="px-5 sm:px-8 pt-4 pb-8 border-b border-[#ebeafa]/[0.08]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="text-3xl sm:text-5xl font-medium tracking-[-0.02em] text-hero-grad">{program.name}</h1>
                <span className={`pill ${STATUS_BG[program.status] ?? "pill-low"}`}>{program.status}</span>
              </div>
              <p className="font-mono text-[11px] text-[#ededf8]/50 mt-2">
                /{program.slug} · owner {shortAddr(program.ownerWallet)} · chain {program.chainId}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="font-mono text-[11px] text-[#ededf8]/55 text-left sm:text-right">
                <p className="text-[#ededf8]/80">{program.reportCount} report{program.reportCount === 1 ? "" : "s"}</p>
                <p className="mt-0.5">created {timeAgo(program.createdAt as unknown as string)}</p>
              </div>
              {program.status === "ACTIVE" && (
                <a href="#submit-report" className="hbtn hbtn-teal hbtn-sm">
                  SUBMIT REPORT ↓
                </a>
              )}
            </div>
          </div>

          {program.status === "PENDING_FUNDING" && <ActivateProgramButton programId={program.id} ownerWallet={program.ownerWallet} />}

          <div className="bracket-box hud-card p-5 mt-6">
            <CornerBrackets />
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] font-medium tracking-[0.14em] uppercase text-[#ededf8]/50">App-layer bounty pool budget</p>
                <p className="text-3xl font-medium mt-1.5 text-bnb-grad">
                  {fmtUnits(remaining.toString(), 18, 0)}{" "}
                  <span className="font-mono text-xs text-[#ededf8]/65">USDT remaining</span>
                </p>
              </div>
              <div className="font-mono text-[11px] text-[#ededf8]/65 leading-relaxed text-right">
                <p>allocated {fmtUnits(allocated.toString(), 18, 0)}</p>
                <p>committed {fmtUnits(committed.toString(), 18, 0)}</p>
              </div>
            </div>
            <div className="mt-4 h-5 border border-[#ebeafa]/16 bg-[#030310] overflow-hidden relative">
              <div
                className="h-full bg-gradient-to-r from-[#9eb7f8]/50 to-[#f3ba2f]/70 border-r border-[#ffd86b]"
                style={{ width: `${usedPct}%` }}
              />
              <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] font-medium tracking-[0.14em] text-[#ededf8]">
                {usedPct.toFixed(1)}% COMMITTED
              </span>
            </div>
            <p className="text-[11px] font-light text-[#ededf8]/50 mt-2.5 leading-snug">
              These figures are Pongo&apos;s app-layer budget bookkeeping. The program&apos;s actual Hinkal private balance is not published on-chain or in this API.
            </p>
          </div>
        </section>

        <section className="relative grid lg:grid-cols-2 border-b border-[#ebeafa]/[0.08]">
          <Crosshair className="absolute -left-[5px] -top-[5px]" />
          <Crosshair className="absolute -right-[5px] -top-[5px]" />

          <div className="p-5 sm:p-8 border-b lg:border-b-0 lg:border-r border-[#ebeafa]/[0.08]">
            <h2 className="text-xl font-medium text-[#ededf8] mb-4">Scope</h2>
            <ul className="space-y-2.5">
              {scope.map((s) => (
                <li key={s.name} className="border border-[#ebeafa]/12 bg-[#040414] px-3.5 py-2.5">
                  <p className="font-medium text-[14px] text-[#ededf8]">{s.name}</p>
                  {s.address && <p className="font-mono text-[11px] text-[#ededf8]/55 break-all mt-0.5">{s.address}</p>}
                  {s.url && <p className="font-mono text-[11px] text-[#9eb7f8] break-all underline mt-0.5">{s.url}</p>}
                </li>
              ))}
            </ul>
            <p className="text-[12px] font-light text-[#ededf8]/50 mt-3.5 leading-snug">
              Reports outside the contracts above are considered out-of-scope by the security lead.
            </p>
          </div>

          <div className="p-5 sm:p-8">
            <h2 className="text-xl font-medium text-[#ededf8] mb-4">Reward tiers</h2>
            <table className="htable">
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
                    <td className="font-mono font-medium whitespace-nowrap text-[#ededf8]">
                      {tiers[s] ? fmtUnits(tiers[s], 18, 0) : "-"} <span className="text-[10px] text-[#ededf8]/50">USDT</span>
                    </td>
                    <td className="hidden sm:table-cell text-[13px] font-light text-[#ededf8]/65">{TIER_DESC[s]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[12px] font-light text-[#ededf8]/50 mt-3.5 leading-snug">
              The security lead confirms the final severity during triage. Per-recipient amounts and splits are never exposed by public APIs.
            </p>
          </div>
        </section>

        <section id="submit-report" className="grid lg:grid-cols-[1fr_1fr] gap-6 px-5 sm:px-8 py-8 scroll-mt-24">
          <SubmitReportForm programId={program.id} tiers={tiers} />

          <div className="bracket-box hud-card p-5 overflow-hidden">
            <CornerBrackets />
            <div className="flex items-center justify-between gap-2 mb-4 border-b border-[#ebeafa]/10 pb-3.5">
              <h3 className="text-xl font-medium text-[#ededf8]">Public reports</h3>
              <span className="pill pill-low">{program.reportCount}</span>
            </div>
            {reports.length === 0 ? (
              <p className="text-sm font-light text-[#ededf8]/55 py-8 text-center">No reports yet. Be the first!</p>
            ) : (
              <div className="overflow-x-auto -mx-5 px-5">
                <table className="htable min-w-[440px]">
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
                        <td className="font-mono text-[11px] text-[#ededf8]/55">{r.id.slice(-6)}</td>
                        <td className="max-w-[220px]">
                          {r.embargoed ? (
                            <p className="font-mono text-[11px] text-[#ffd86b]/70 italic">Embargoed - hidden until release</p>
                          ) : (
                            <>
                              <p className="font-medium text-[#ededf8] truncate" title={r.title}>{r.title}</p>
                              <p className="text-[11px] font-mono text-[#ededf8]/45">{r.createdAt ? timeAgo(r.createdAt) : ""}</p>
                            </>
                          )}
                        </td>
                        <td>{r.embargoed || !r.severity ? <span className="pill pill-embargoed">HIDDEN</span> : <SeverityPill value={r.severity} />}</td>
                        <td><StatusPill value={r.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-[11px] font-light text-[#ededf8]/48 mt-4 leading-snug">
              PoC contents, recipient addresses, and payout splits are never exposed on this public page.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
