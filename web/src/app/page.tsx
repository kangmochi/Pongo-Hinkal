import Link from "next/link";
import { listPrograms } from "@/lib/services";
import { fmtUnits, shortAddr } from "@/components/ui";
import { PrivacyModel } from "@/components/PrivacyModel";
import { CreateProgramCta } from "@/components/CreateProgramCta";
import { CornerBrackets, Crosshair, MonoBadge, SectionRail } from "@/components/HudPrimitives";
import { HeroCircuitDiagram, BtcLogo, BnbLogo } from "@/components/HeroCircuitDiagram";
import { PrivacyEngineStage } from "@/components/PrivacyEngineStage";

export const dynamic = "force-dynamic";

export default async function Home() {
  const programs = await listPrograms({ status: "ACTIVE" });

  return (
    <div>
      {/* 01 / 05 HERO */}
      <SectionRail index="01" total="05" label="HERO" />
      <section className="relative mx-auto max-w-[1200px] border-x border-[#ebeafa]/[0.08] px-4 sm:px-8 pt-6 pb-16">
        <HeroCircuitDiagram />

        {/* Centered Corner-Bracketed Hero Copy (Blackalgo style) */}
        <div className="mx-auto mt-6 max-w-[760px] text-center">
          <div className="bracket-box inline-block px-5 sm:px-8 py-4">
            <CornerBrackets />
            <h1 className="text-[42px] sm:text-[64px] font-medium leading-[1.06] tracking-[-0.025em] text-hero-grad">
              Break Things. Get Paid.
              <br />
              <span className="text-ai-grad">Leak Nothing.</span>
            </h1>
          </div>

          <p className="mx-auto mt-6 max-w-[580px] text-[15px] sm:text-[16px] font-light leading-[1.65] text-[#ededf8]/62">
            <span className="font-normal text-[#ededf8]">Pongo is a confidential bug bounty platform</span> on BNB Smart Chain.
            Bounty pools sit in a Hinkal private balance — payouts to white-hats leave{" "}
            <span className="font-normal text-[#ededf8]">zero on-chain trail</span> linking the protocol treasury to the researcher&apos;s wallet.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <Link href="#programs" className="hbtn hbtn-primary">
              EXPLORE PROGRAMS ↓
            </Link>
            <Link href="/dashboard" className="hbtn">
              OPEN CONSOLE →
            </Link>
          </div>
        </div>

        {/* Editorial Intro Strip with inline BTC + BNB + Hinkal asset chips (inspired by Blackalgo [02/09]) */}
        <div className="relative mx-auto mt-14 max-w-[820px] border-t border-[#ebeafa]/[0.08] pt-10 text-center">
          <Crosshair className="absolute -left-[5px] -top-[5px]" />
          <Crosshair className="absolute -right-[5px] -top-[5px]" />
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#ededf8]/45 mb-4">[ WHAT IS PONGO? ]</p>
          <p className="text-[20px] sm:text-[26px] font-light leading-[1.45] text-[#ededf8]/60">
            Institutional{" "}
            <span className="inline-flex items-center gap-1.5 align-middle font-normal text-ai-grad">
              Hinkal-powered
            </span>{" "}
            bug bounty infrastructure bridging{" "}
            <span className="inline-flex items-center gap-1.5 align-middle border border-[#ff954d]/25 bg-[#ff954d]/[0.06] px-2 py-0.5 text-[18px] font-normal text-btc-grad">
              <BtcLogo className="h-5 w-5" />
              BTC
            </span>{" "}
            &amp;{" "}
            <span className="inline-flex items-center gap-1.5 align-middle border border-[#f3ba2f]/30 bg-[#f3ba2f]/[0.08] px-2 py-0.5 text-[18px] font-normal text-bnb-grad">
              <BnbLogo className="h-5 w-5" />
              BNB
            </span>{" "}
            ecosystems with <span className="font-normal text-[#ededf8]">selective auditability</span>.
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
            <h2 className="mt-4 text-3xl sm:text-[44px] font-medium leading-[1.08] tracking-[-0.02em] text-hero-grad">
              Featured bounty programs
            </h2>
          </div>
          <CreateProgramCta />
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
