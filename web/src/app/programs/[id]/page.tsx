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
  embargo?: { releaseAt: string | null; msRemaining: number } | null;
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
      <div className="px-4 sm:px-6 pt-5">
        <Link href="/#programs" className="font-mono text-[12px] font-bold underline decoration-2 underline-offset-4 hover:bg-butter">
          ← BACK TO PROGRAMS
        </Link>
      </div>

      <section className="px-4 sm:px-6 pt-4 pb-7 border-b-[2.5px] border-ink">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-3xl sm:text-5xl tracking-tight">{program.name}</h1>
              <span className={`pill ${STATUS_BG[program.status] ?? "pill-low"}`}>{program.status}</span>
            </div>
            <p className="font-mono text-[12px] text-ink/65 mt-1">
              /{program.slug} · owner {shortAddr(program.ownerWallet)} · chain {program.chainId}
            </p>
          </div>
          <div className="font-mono text-[11px] text-ink/70 text-left sm:text-right">
            <p>{program.reportCount} report{program.reportCount === 1 ? "" : "s"}</p>
            <p>created {timeAgo(program.createdAt as unknown as string)}</p>
          </div>
        </div>

        {program.status === "PENDING_FUNDING" && <ActivateProgramButton programId={program.id} ownerWallet={program.ownerWallet} />}

        <div className="zcard p-4 mt-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] font-bold tracking-[0.12em] uppercase text-ink/60">App-layer bounty pool budget</p>
              <p className="font-display text-3xl mt-1">
                <span className="hl">{fmtUnits(remaining.toString(), 18, 0)}</span> <span className="font-mono text-sm">USDT remaining</span>
              </p>
            </div>
            <div className="font-mono text-[12px] text-ink/75 leading-relaxed text-right">
              <p>allocated {fmtUnits(allocated.toString(), 18, 0)}</p>
              <p>committed {fmtUnits(committed.toString(), 18, 0)}</p>
            </div>
          </div>
          <div className="mt-3 h-5 border-2 border-ink rounded-md bg-paper overflow-hidden relative">
            <div className="h-full bg-butter border-r-2 border-ink" style={{ width: `${usedPct}%` }} />
            <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] font-bold tracking-wider">{usedPct.toFixed(1)}% COMMITTED</span>
          </div>
          <p className="text-[11px] text-ink/65 mt-2 leading-snug">
            These figures are Pongo&apos;s app-layer budget bookkeeping. The program&apos;s actual Hinkal private balance is not published on-chain or in this API.
          </p>
        </div>
      </section>

      <section className="grid lg:grid-cols-2 gap-5 px-4 sm:px-6 py-8 border-b-[2.5px] border-ink">
        <div className="zcard p-4">
          <h2 className="font-display text-2xl mb-3">Scope</h2>
          <ul className="space-y-2.5">
            {scope.map((s) => (
              <li key={s.name} className="border-2 border-ink rounded-lg px-3 py-2 bg-paper">
                <p className="font-bold text-[15px]">{s.name}</p>
                {s.address && <p className="font-mono text-[11px] text-ink/70 break-all">{s.address}</p>}
                {s.url && <p className="font-mono text-[11px] text-sky break-all underline">{s.url}</p>}
              </li>
            ))}
          </ul>
          <p className="text-[12px] text-ink/70 mt-3 leading-snug">Reports outside the contracts above are considered out-of-scope by the security lead.</p>
        </div>

        <div className="zcard p-4">
          <h2 className="font-display text-2xl mb-3">Reward tiers</h2>
          <table className="ztable">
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
                  <td className="font-mono font-bold whitespace-nowrap">
                    {tiers[s] ? fmtUnits(tiers[s], 18, 0) : "-"} <span className="text-[11px] text-ink/60">USDT</span>
                  </td>
                  <td className="hidden sm:table-cell text-[13px] text-ink/80">{TIER_DESC[s]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[12px] text-ink/70 mt-3 leading-snug">
            The security lead confirms the final severity during triage. Per-recipient amounts and splits are never exposed by public APIs.
          </p>
        </div>
      </section>

      <section className="grid lg:grid-cols-[1fr_1fr] gap-5 px-4 sm:px-6 py-8">
        <SubmitReportForm programId={program.id} tiers={tiers} />

        <div className="zcard p-4 overflow-hidden">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="font-display text-2xl">Public reports</h3>
            <span className="pill pill-low">{program.reportCount}</span>
          </div>
          {reports.length === 0 ? (
            <p className="text-sm text-ink/70 py-6 text-center">No reports yet. Be the first!</p>
          ) : (
            <div className="overflow-x-auto -mx-4 px-4">
              <table className="ztable min-w-[440px]">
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
                      <td className="font-mono text-[11px] text-ink/70">{r.id.slice(-6)}</td>
                      <td className="max-w-[220px]">
                        {r.embargoed ? (
                          <p className="font-mono text-[12px] text-ink/60 italic">Embargoed - hidden until release</p>
                        ) : (
                          <>
                            <p className="font-semibold truncate" title={r.title}>{r.title}</p>
                            <p className="text-[11px] text-ink/55">{r.createdAt ? timeAgo(r.createdAt) : ""}</p>
                          </>
                        )}
                      </td>
                      <td>{r.embargoed || !r.severity ? <span className="pill pill-embargoed">HIDDEN</span> : <SeverityPill value={r.severity} />}</td>
                      <td>
                        <StatusPill value={r.status} />
                        {r.status === "EMBARGOED" && r.embargo?.releaseAt && (
                          <p className="font-mono text-[10px] text-ink/60 mt-0.5">until {new Date(r.embargo.releaseAt).toLocaleDateString()}</p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[12px] text-ink/65 mt-3 leading-snug">
            Public pages never show PoC text, recipient addresses, recipientInfoRaw, or embargoed report metadata. Triage actions live in the Protocol Console.
          </p>
        </div>
      </section>
    </div>
  );
}
