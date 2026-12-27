import Link from "next/link";
import { listPrograms } from "@/lib/services";
import { fmtUnits, shortAddr } from "@/components/ui";
import { PrivacyModel } from "@/components/PrivacyModel";
import { CreateProgramCta } from "@/components/CreateProgramCta";
import { CornerBrackets, Crosshair, MonoBadge, SectionRail } from "@/components/HudPrimitives";
import { HeroCircuitDiagram, BnbLogo } from "@/components/HeroCircuitDiagram";
import { PrivacyEngineStage } from "@/components/PrivacyEngineStage";

export const dynamic = "force-dynamic";

export default async function Home() {
  const programs = await listPrograms({ status: "ACTIVE" });
  const totalPoolWei = programs.reduce((acc, p) => acc + BigInt(p.allocatedBudget), 0n);

  return (
    <div>
      {/* 01 / 05 HERO */}
      <SectionRail index="01" total="05" label="HERO" />
      <section className="relative mx-auto max-w-[1200px] border-x border-[#ebeafa]/[0.08] px-4 sm:px-8 pt-4 pb-16">
        <HeroCircuitDiagram />

        {/* Blackalgo-style tightly stacked CAD corner-bracketed headline + subtitle + CTA */}
        <div className="relative z-10 mx-auto -mt-2 flex max-w-[780px] flex-col items-center text-center">
          {/* Line 1 H1 bracket box */}
          <div className="bracket-box px-4 sm:px-6 pt-1 pb-1">
            <CornerBrackets />
            <h1 className="text-[38px] sm:text-[62px] font-medium leading-[1.2] pb-1 tracking-[-0.025em] text-hero-grad">
              Break Things. Get Paid.
            </h1>
          </div>

          {/* Line 2 H1 tighter bracket box */}
          <div className="bracket-box -mt-[1px] px-4 sm:px-6 pt-0.5 pb-1.5">
            <CornerBrackets />
            <p className="text-[38px] sm:text-[62px] font-medium leading-[1.2] pb-1 tracking-[-0.025em] text-hero-grad">
              Leak Nothing.
            </p>
          </div>

          {/* Subtitle bracket box */}
          <div className="bracket-box mt-4 max-w-[600px] px-5 py-3">
            <CornerBrackets />
            <p className="text-[14px] sm:text-[15.5px] font-light leading-[1.6] text-[#ededf8]/62">
              <span className="font-normal text-[#ededf8]">Pongo is the future of confidential bug bounties</span> — Hinkal private payouts on BNB Smart Chain with zero on-chain trail and full audit control.
            </p>
          </div>

          {/* Bracketed CTA row */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Link href="#programs" className="hbtn hbtn-primary">
              Explore Programs ↓
            </Link>
            <Link href="/dashboard" className="hbtn">
              Open Console →
            </Link>
          </div>

          {/* Subtle press/ecosystem bar like [ / AS SEEN IN / ] */}
          <div className="mt-10 flex flex-col items-center gap-3">
            <span className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-[#ededf8]/40">
              [ / POWERED BY / ]
            </span>
            <div className="flex flex-wrap items-center justify-center gap-x-7 gap-y-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#ededf8]/42">
              <span>HINKAL PROTOCOL</span>
              <span>BNB SMART CHAIN · 56</span>
              <span>HINKAL SHIELDED POOL</span>
              <span>EIP-191 RBAC</span>
            </div>
          </div>
        </div>

        {/* Editorial Intro Strip with inline BNB + Hinkal focus */}
        <div className="relative mx-auto mt-14 max-w-[820px] border-t border-[#ebeafa]/[0.08] pt-10 text-center">
          <Crosshair className="absolute -left-[5px] -top-[5px]" />
          <Crosshair className="absolute -right-[5px] -top-[5px]" />
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#ededf8]/45 mb-4">[ WHAT IS PONGO? ]</p>
          <p className="text-[20px] sm:text-[26px] font-light leading-[1.5] text-[#ededf8]/60">
            Institutional{" "}
            <span className="font-normal text-ai-grad">Hinkal-powered</span>{" "}
            bug bounty infrastructure built on{" "}
            <span className="inline-flex items-center gap-1.5 align-[-3px] border border-[#f3ba2f]/30 bg-[#f3ba2f]/[0.08] px-2.5 py-0.5 text-[18px] font-normal leading-none text-bnb-grad">
              <BnbLogo className="h-4 w-4" />
              BNB Chain
            </span>{" "}
            for confidential payouts with{" "}
            <span className="font-normal text-[#ededf8]">selective auditability</span>.
          </p>
        </div>
      </section>

      {/* 02 / 05 ENGINE (Blackalgo #engine adaptation) */}
      <SectionRail index="02" total="05" label="ENGINE" />
      <PrivacyEngineStage />

      {/* 03 / 05 BOUNTIES */}
      <SectionRail index="03" total="05" label="BOUNTIES" />
      <section id="programs" className="mx-auto max-w-[1200px] border-x border-[#ebeafa]/[0.08] px-5 sm:px-8 py-14">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <MonoBadge>ACTIVE VAULTS · BSC 56</MonoBadge>
            <h2 className="mt-4 text-3xl sm:text-[44px] font-medium leading-[1.12] tracking-[-0.02em] text-hero-grad">
              Featured bounty programs
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="border border-[#ebeafa]/12 bg-[#060618] px-3.5 py-2 font-mono text-[11px]">
              <span className="text-[#ededf8]/50 uppercase tracking-[0.1em]">TOTAL POOL </span>
              <span className="text-[#ffd86b] font-medium">{fmtUnits(totalPoolWei.toString(), 18, 0)} USDT</span>
            </div>
            <CreateProgramCta />
          </div>
        </div>

        {programs.length === 0 ? (
          <div className="bracket-box hud-card p-10 text-center">
            <CornerBrackets />
            <p className="text-lg font-medium text-[#ededf8]">No active programs yet</p>
            <p className="mt-1.5 text-sm font-light text-[#ededf8]/58">
              Click + CREATE PROGRAM to launch the first confidential bounty pool.
            </p>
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
                  className="bracket-box bracket-interactive hud-card p-5 flex flex-col justify-between group"
                >
                  <CornerBrackets />
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xl font-medium tracking-[-0.01em] text-[#ededf8] group-hover:text-ai-grad transition-colors">
                          {p.name}
                        </h3>
                        <p className="font-mono text-[11px] text-[#ededf8]/45 mt-0.5">/{p.slug}</p>
                      </div>
                      <span className="pill pill-ready">ACTIVE</span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 mt-4">
                      {scope.slice(0, 3).map((s) => (
                        <span key={s.name} className="pill pill-low text-[10px]!">
                          {s.name}
                        </span>
                      ))}
                      {scope.length > 3 && <span className="pill pill-low text-[10px]!">+{scope.length - 3}</span>}
                    </div>
                  </div>

                  <div className="mt-6 flex items-end justify-between gap-2 pt-4 border-t border-dashed border-[#ebeafa]/14">
                    <div>
                      <p className="font-mono text-[9px] font-medium tracking-[0.14em] uppercase text-[#ededf8]/45">Max bounty</p>
                      <p className="mt-1 text-2xl font-medium tracking-[-0.02em] text-bnb-grad">
                        {fmtUnits(tiers.CRITICAL ?? "0", 18, 0)}{" "}
                        <span className="font-mono text-[11px] text-[#ededf8]/60">USDT</span>
                      </p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-[#ededf8]/55">
                      <p>{shortAddr(p.ownerWallet)}</p>
                      <p className="mt-0.5 text-[#ededf8]/75">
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

      {/* 04 / 05 SECURITY & PRIVACY */}
      <SectionRail index="04" total="05" label="SECURITY" />
      <PrivacyModel />
    </div>
  );
}
