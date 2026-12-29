import { Suspense } from "react";
import Link from "next/link";
import { listPrograms } from "@/lib/services";
import { fmtUnits, shortAddr } from "@/components/ui";
import { PrivacyModel } from "@/components/PrivacyModel";
import { CreateProgramCta } from "@/components/CreateProgramCta";
import { UmbraConsoleAndSpecs, UmbraFaqSection } from "@/components/UmbraLandingSections";

export const dynamic = "force-dynamic";

const TICKER_ITEMS = [
  "ZERO ON-CHAIN TRAIL",
  "HINKAL SDK 0.4.2",
  "BNB SMART CHAIN · 56",
  "MODE A — PRIVATE SEND BATCH",
  "MODE B — SHIELDED BALANCE",
  "APP-LAYER EMBARGO",
  "VIEWING KEY SELECTIVE DISCLOSURE",
  "EIP-191 WALLET-SIGNED RBAC",
];

function FeaturedProgramsSkeleton() {
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
        <div>
          <h2 className="font-editorial text-[36px] sm:text-[50px] leading-[1.1] tracking-[-0.02em]">
            Featured <em className="font-editorial-italic text-[#ebae7e]">bounty programs</em>
          </h2>
          <p className="mt-2 text-[15px] font-light text-[#8294a8]">
            Pick a target, review scope &amp; severity tiers, and submit your PoC privately.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="pill pill-high">LOADING POOLS…</span>
          <CreateProgramCta />
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-6">
        {[0, 1].map((i) => (
          <div key={i} className="glass p-7 h-[220px] animate-pulse" />
        ))}
      </div>
    </>
  );
}

async function FeaturedProgramsContent() {
  const programs = await listPrograms({ status: "ACTIVE" });
  const totalPoolWei = programs.reduce((acc, p) => acc + BigInt(p.allocatedBudget), 0n);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
        <div>
          <h2 className="font-editorial text-[36px] sm:text-[50px] leading-[1.1] tracking-[-0.02em]">
            Featured <em className="font-editorial-italic text-[#ebae7e]">bounty programs</em>
          </h2>
          <p className="mt-2 text-[15px] font-light text-[#8294a8]">
            Pick a target, review scope &amp; severity tiers, and submit your PoC privately.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="pill pill-high">TOTAL POOL · {fmtUnits(totalPoolWei.toString(), 18, 2)} USDT</span>
          <CreateProgramCta />
        </div>
      </div>

      {programs.length === 0 ? (
        <div className="glass p-12 text-center">
          <p className="font-editorial text-2xl text-[#f8f1ea]">No active programs yet</p>
          <p className="mt-2 text-sm font-light text-[#8294a8]">
            Click + CREATE PROGRAM to launch the first confidential bounty pool.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {programs.map((p) => {
            const scope = p.scope as { name: string; address?: string }[];
            const tiers = p.rewardTiers as Record<string, string>;
            return (
              <Link
                key={p.id}
                href={`/programs/${p.id}`}
                className="glass glass-edge tilt-card p-7 flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-editorial text-[28px] leading-tight text-[#f8f1ea] group-hover:text-[#ebae7e] transition-colors">
                        {p.name}
                      </h3>
                      <p className="font-mono text-[11.5px] text-[#8294a8] mt-1">/{p.slug}</p>
                    </div>
                    <span className="pill pill-ready">ACTIVE</span>
                  </div>

                  <div className="flex flex-wrap gap-2 mt-5">
                    {scope.slice(0, 3).map((s) => (
                      <span key={s.name} className="pill pill-low">
                        {s.name}
                      </span>
                    ))}
                    {scope.length > 3 && <span className="pill pill-low">+{scope.length - 3}</span>}
                  </div>
                </div>

                <div className="mt-7 flex items-end justify-between gap-2 pt-5 border-t border-[#8294a8]/20">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8294a8]">Max bounty</p>
                    <p className="font-editorial text-[34px] leading-none text-[#ebae7e] mt-1.5">
                      {fmtUnits(tiers.CRITICAL ?? "0", 18, 2)}{" "}
                      <span className="font-mono text-xs text-[#8294a8]">USDT</span>
                    </p>
                  </div>
                  <div className="text-right font-mono text-[11px] text-[#8294a8]">
                    <p>{shortAddr(p.ownerWallet)}</p>
                    <p className="mt-0.5 text-[#f8f1ea]/80">
                      {p.reportCount} report{p.reportCount === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}

export default function Home() {
  return (
    <div>
      {/* HERO — 100svh Umbra One Editorial in Kyoto Dusk */}
      <section className="relative z-10 flex min-h-[92svh] flex-col items-center justify-center px-6 pt-32 pb-20 text-center">
        {/* Radial Kyoto twilight halo behind H1 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(46% 42% at 50% 42%, rgba(235, 174, 126, 0.14), rgba(30, 61, 110, 0.18) 45%, transparent 74%)",
          }}
        />

        <div className="relative z-10 mx-auto max-w-[820px]">
          <p className="hero-enter font-mono text-[11px] uppercase tracking-[0.28em] text-[#ebae7e]" style={{ animationDelay: "0.05s" }}>
            PRIVATE BUG BOUNTY · BNB MAINNET 56
          </p>

          <h1
            className="hero-enter font-editorial mt-6 text-[50px] sm:text-[78px] lg:text-[98px] leading-[1.06] tracking-[-0.025em] text-[#f8f1ea]"
            style={{ animationDelay: "0.14s" }}
          >
            Break Things,
            <br />
            Leak <em className="font-editorial-italic text-[#ebae7e]">nothing</em>
          </h1>

          <p
            className="hero-enter mx-auto mt-6 max-w-[46ch] text-[16px] sm:text-[17.5px] font-light leading-[1.7] text-[#8294a8]"
            style={{ animationDelay: "0.26s" }}
          >
            <span className="text-[#f8f1ea] font-normal">Pongo</span> brings confidential payouts to Web3 bug bounties on{" "}
            <span className="text-[#f8f1ea] font-normal">BNB Smart Chain</span>. Funds sit in a Hinkal private balance — white-hats get paid with zero on-chain link to the protocol treasury.
          </p>

          <p
            className="hero-enter mt-4 font-mono text-[10.5px] uppercase tracking-[0.22em] text-[#8294a8]/75"
            style={{ animationDelay: "0.34s" }}
          >
            YOUR PAYOUTS NEVER LEAVE A TRAIL · POWERED BY HINKAL
          </p>

          <div
            className="hero-enter mt-9 flex flex-wrap items-center justify-center gap-3.5"
            style={{ animationDelay: "0.42s" }}
          >
            <Link href="#programs" className="kbtn kbtn-solid">
              Explore Programs ↓
            </Link>
            <Link href="/dashboard" className="kbtn">
              Open Protocol Console →
            </Link>
          </div>
        </div>

        {/* Bottom horizon hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[1px] bg-gradient-to-r from-transparent via-[#ebae7e]/30 to-transparent"
        />
      </section>

      {/* HORIZONTAL MONO TICKER */}
      <div className="ticker py-3" aria-hidden="true">
        <div className="ticker-track font-mono text-[11px] uppercase tracking-[0.22em] text-[#8294a8]/80">
          {[0, 1].map((dup) => (
            <span key={dup} className="inline-flex shrink-0">
              {TICKER_ITEMS.map((item) => (
                <span key={item + dup} className="px-6 inline-flex items-center gap-6">
                  {item}
                  <span className="text-[#e66c27]">·</span>
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      {/* SECTIONS 01–04 (Console, Specs, Comparison, Mode A/B Config) */}
      <UmbraConsoleAndSpecs />

      {/* SECTION 05 — FEATURED BOUNTY PROGRAMS (Live Neon Postgres) */}
      <section id="programs" className="landing-sec pt-0!">
        <div className="wrap relative">
          <span className="ghost-num" aria-hidden="true">05</span>
          <div className="rail reveal">
            <span className="ix">05</span>
            <span>PROGRAMS — ACTIVE BOUNTY POOLS</span>
            <span className="hidden sm:inline">LIVE ON NEON POSTGRES</span>
          </div>

          <Suspense fallback={<FeaturedProgramsSkeleton />}>
            <FeaturedProgramsContent />
          </Suspense>
        </div>
      </section>

      {/* SECTION 06 — PRIVACY CHARTER & HONEST LIMITS */}
      <PrivacyModel />

      {/* SECTION 07 — FAQ */}
      <UmbraFaqSection />
    </div>
  );
}
