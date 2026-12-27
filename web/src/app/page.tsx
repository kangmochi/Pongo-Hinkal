import Link from "next/link";
import { listPrograms } from "@/lib/services";
import { fmtUnits, shortAddr } from "@/components/ui";
import { HeroArt, TargetIcon, DocumentBugIcon, ShieldLockIcon, CoinIcon, StarDoodle, BugIcon } from "@/components/Doodles";
import { PrivacyModel } from "@/components/PrivacyModel";
import { CreateProgramCta } from "@/components/CreateProgramCta";

export const dynamic = "force-dynamic";

const MARQUEE = [
  "PRIVATE PAYOUTS VIA HINKAL",
  "BNB SMART CHAIN · CHAIN 56",
  "MODE A - PRIVATE SEND BATCH",
  "MODE B - SHIELDED BALANCE",
  "VIEWING KEY SELECTIVE DISCLOSURE",
  "APP-LAYER EMBARGO",
];

const STEPS = [
  {
    n: "01",
    title: "Pick a Program",
    body: "Read the scope, reward tiers per severity (Critical → Low), and the program's remaining pool budget.",
    icon: <TargetIcon size={38} />,
  },
  {
    n: "02",
    title: "Submit PoC",
    body: "Submit a bug report and pick how to get paid: a fresh public BNB address (Mode A) or a Hinkal shielded balance (Mode B).",
    icon: <DocumentBugIcon size={38} />,
  },
  {
    n: "03",
    title: "Triaged & Embargoed",
    body: "The security lead triages it; an embargo (releaseAt) holds the payout until the patch is ready - all logged in the approval trail.",
    icon: <ShieldLockIcon size={38} />,
  },
  {
    n: "04",
    title: "Paid Privately",
    body: "Finance executes the payout from the private balance via Hinkal. Multi-recipient splits go out in a single batch.",
    icon: <CoinIcon size={38} />,
  },
];

export default async function Home() {
  const programs = await listPrograms({ status: "ACTIVE" });

  return (
    <>
      {/* HERO */}
      <section className="grid lg:grid-cols-[1.05fr_0.95fr] gap-6 px-4 sm:px-6 pt-8 pb-10 items-center border-b-[2.5px] border-ink relative">
        <StarDoodle size={26} className="absolute right-[46%] top-6 hidden lg:block" />
        <div>
          <span className="stamp stamp-lime mb-4">BNB PRIVACY HACKATHON · HINKAL TRACK</span>
          <h1 className="font-display text-[42px] sm:text-[58px] leading-[0.95] tracking-tight">
            Break Things.
            <br />
            Get Paid.
            <br />
            <span className="hl">Leak Nothing.</span>
          </h1>
          <p className="mt-5 text-[17px] max-w-[520px] leading-relaxed">
            Pongo is a <b>confidential bug bounty</b> platform on BNB Smart Chain. Bounty funds sit in a Hinkal
            private balance - payouts to white-hats leave no on-chain trail linking the protocol treasury to the
            researcher's wallet.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="#programs" className="zbtn zbtn-lime">
              EXPLORE PROGRAMS ↓
            </Link>
            <Link href="/dashboard" className="zbtn">
              OPEN CONSOLE →
            </Link>
          </div>
          <div className="mt-6 flex flex-wrap gap-2 font-mono text-[11px] font-bold">
            <span className="pill pill-low">POWERED BY HINKAL</span>
            <span className="pill pill-low">BNB MAINNET · 56</span>
            <span className="pill pill-low">NON-CUSTODIAL</span>
            <span className="pill pill-low">SELECTIVE DISCLOSURE</span>
          </div>
        </div>
        <div className="relative">
          <HeroArt className="w-full h-auto max-w-[560px] mx-auto" />
        </div>
      </section>

      {/* MARQUEE */}
      <div className="border-b-[2.5px] border-ink bg-butter overflow-hidden">
        <div className="marquee py-2">
          <div className="marquee-track font-mono text-[12px] font-bold tracking-[0.12em]">
            {[0, 1].map((k) => (
              <span key={k} className="inline-flex shrink-0">
                {MARQUEE.map((m) => (
                  <span key={m + k} className="px-5 inline-flex items-center gap-5">
                    {m} <span aria-hidden>✦</span>
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* HOW IT WORKS */}
      <section className="px-4 sm:px-6 py-10 border-b-[2.5px] border-ink">
        <div className="flex items-end justify-between gap-3 mb-5">
          <div>
            <p className="font-mono text-[11px] font-bold tracking-[0.15em] uppercase text-ink/60">How it works</p>
            <h2 className="font-display text-3xl sm:text-4xl">Four steps, zero paper trail</h2>
          </div>
          <BugIcon size={34} className="shrink-0" />
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {STEPS.map((s, i) => (
            <div key={s.n} className="zcard p-4" style={{ transform: `rotate(${i % 2 === 0 ? -0.5 : 0.5}deg)` }}>
              <div className="flex items-center justify-between mb-3">
                <span className="font-display text-3xl">{s.n}</span>
                {s.icon}
              </div>
              <h3 className="font-display text-lg leading-tight">{s.title}</h3>
              <p className="text-sm mt-2 leading-snug text-ink/85">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* PROGRAMS */}
      <section id="programs" className="px-4 sm:px-6 py-10 border-b-[2.5px] border-ink">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
          <div>
            <p className="font-mono text-[11px] font-bold tracking-[0.15em] uppercase text-ink/60">Explore bounties</p>
            <h2 className="font-display text-3xl sm:text-4xl">Featured bounty programs</h2>
          </div>
          <CreateProgramCta />
        </div>

        {programs.length === 0 ? (
          <div className="zcard p-8 text-center">
            <BugIcon size={46} className="mx-auto mb-3" />
            <p className="font-display text-xl">No active programs yet</p>
            <p className="text-sm mt-1">Click + CREATE PROGRAM to create the first bounty pool.</p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
            {programs.map((p) => {
              const scope = p.scope as { name: string; address?: string }[];
              const tiers = p.rewardTiers as Record<string, string>;
              return (
                <Link
                  key={p.id}
                  href={`/programs/${p.id}`}
                  className="zcard p-4 flex flex-col hover:-translate-y-0.5 hover:shadow-[6px_6px_0_#111]! transition-all"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-xl leading-tight">{p.name}</h3>
                      <p className="font-mono text-[11px] text-ink/60 mt-0.5">/{p.slug}</p>
                    </div>
                    <span className="pill pill-ready">ACTIVE</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {scope.slice(0, 3).map((s) => (
                      <span key={s.name} className="pill pill-low text-[10px]!">
                        {s.name}
                      </span>
                    ))}
                    {scope.length > 3 && <span className="pill pill-low text-[10px]!">+{scope.length - 3}</span>}
                  </div>
                  <div className="mt-4 flex items-end justify-between gap-2 pt-3 border-t-2 border-dashed border-ink/40">
                    <div>
                      <p className="font-mono text-[10px] font-bold tracking-[0.1em] uppercase text-ink/60">Max bounty</p>
                      <p className="font-display text-2xl">
                        <span className="hl">{fmtUnits(tiers.CRITICAL ?? "0", 18, 0)}</span>{" "}
                        <span className="font-mono text-xs">USDT</span>
                      </p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-ink/70">
                      <p>{shortAddr(p.ownerWallet)}</p>
                      <p>
                        {p.reportCount} report{p.reportCount === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <PrivacyModel />
    </>
  );
}
