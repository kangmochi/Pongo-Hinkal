"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { CornerBrackets, Crosshair, MonoBadge, SectionRail } from "./HudPrimitives";

type Health = { ok: boolean; hinkalAdapter: string };

export function Footer() {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((j) => setHealth({ ok: !!j.ok, hinkalAdapter: j.hinkalAdapter ?? "?" }))
      .catch(() => setHealth(null));
  }, []);

  const operational = health?.ok === true;

  return (
    <footer className="mt-auto">
      <SectionRail index="05" total="05" label="FOOTER" />

      {/* Pre-footer CTA Band */}
      <div className="mx-auto max-w-[1200px] border-x border-[#ebeafa]/[0.08]">
        <div className="relative overflow-hidden px-5 sm:px-8 py-14 text-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(52% 75% at 50% 100%, rgba(133, 127, 255, 0.16), rgba(1, 1, 13, 0) 75%)",
            }}
          />
          <Crosshair className="absolute -left-[5px] -top-[5px]" />
          <Crosshair className="absolute -right-[5px] -top-[5px]" />

          <div className="relative z-10 mx-auto flex max-w-[640px] flex-col items-center">
            <MonoBadge>BNB PRIVACY HACKATHON · HINKAL TRACK</MonoBadge>
            <h2 className="mt-5 text-3xl sm:text-[42px] font-medium leading-[1.18] pb-1 tracking-[-0.02em] text-hero-grad">
              Ready to ship <span className="text-ai-grad">zero-trail</span> bounties?
            </h2>
            <p className="mt-3 text-[14px] sm:text-[15px] font-light leading-relaxed text-[#ededf8]/68">
              Launch a confidential bounty pool on BNB Smart Chain, triage PoCs behind an app-layer embargo, and settle privately via Hinkal.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link href="/dashboard" className="hbtn hbtn-primary">
                Open Protocol Console →
              </Link>
              <Link href="/audit" className="hbtn">
                Verify Viewing Key
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Distinct Elevated Footer Surface */}
      <div className="relative border-t border-[#9eb7f8]/30 bg-gradient-to-b from-[#0b0b22] via-[#060615] to-[#02020c] shadow-[0_-24px_60px_rgba(95,105,255,0.10)]">
        {/* Top illuminated center glow hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#9eb7f8]/70 to-transparent"
        />

        <div className="relative mx-auto max-w-[1200px] border-x border-[#ebeafa]/12">
          {/* 4-Column Architectural Footer Grid */}
          <div className="relative grid sm:grid-cols-2 lg:grid-cols-4 border-b border-[#ebeafa]/12">
            <Crosshair className="absolute -left-[5px] -top-[5px]" />
            <Crosshair className="absolute -right-[5px] -top-[5px]" />

            {/* Col 1: Brand */}
            <div className="p-6 sm:p-8 border-b lg:border-b-0 sm:border-r border-[#ebeafa]/12">
              <Link href="/" className="inline-flex items-center gap-2.5">
                <span className="bracket-box relative inline-flex h-9 w-9 items-center justify-center border border-[#ebeafa]/28 bg-[#0f0f26] overflow-hidden">
                  <CornerBrackets />
                  <Image
                    src="/pongo-logo.png"
                    alt="Pongo logo"
                    width={36}
                    height={36}
                    className="scale-110 invert brightness-110 contrast-125 mix-blend-screen"
                  />
                </span>
                <span className="text-xl font-medium tracking-[-0.02em] text-[#ededf8]">Pongo</span>
              </Link>
              <p className="mt-3 text-[13px] font-light leading-relaxed text-[#ededf8]/72 max-w-[240px]">
                Confidential Web3 bug bounty &amp; security payouts on BNB Smart Chain, powered by Hinkal Protocol.
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                <span className="pill pill-medium">HINKAL SDK 0.4.2</span>
                <span className="pill pill-triaging">BNB · 56</span>
              </div>
            </div>

            {/* Col 2: Platform */}
            <div className="p-6 sm:p-8 border-b lg:border-b-0 lg:border-r border-[#ebeafa]/12">
              <p className="font-mono text-[10px] font-medium tracking-[0.16em] uppercase text-[#9eb7f8] mb-4">PLATFORM</p>
              <ul className="space-y-2.5 text-[13.5px] font-light text-[#ededf8]/82">
                <li><Link className="hover:text-[#00ffd5] transition-colors" href="/#engine">Privacy Engine</Link></li>
                <li><Link className="hover:text-[#00ffd5] transition-colors" href="/#programs">Explore Programs</Link></li>
                <li><Link className="hover:text-[#00ffd5] transition-colors" href="/dashboard">Protocol Console</Link></li>
                <li><Link className="hover:text-[#00ffd5] transition-colors" href="/audit">Viewing Key Verifier</Link></li>
                <li><Link className="hover:text-[#00ffd5] transition-colors" href="/#privacy">Privacy Model &amp; Limits</Link></li>
              </ul>
            </div>

            {/* Col 3: Resources */}
            <div className="p-6 sm:p-8 border-b sm:border-b-0 sm:border-r border-[#ebeafa]/12">
              <p className="font-mono text-[10px] font-medium tracking-[0.16em] uppercase text-[#9eb7f8] mb-4">RESOURCES</p>
              <ul className="space-y-2.5 font-mono text-[12px] text-[#ededf8]/82">
                <li>
                  <a className="hover:text-[#ffd86b] transition-colors" href="https://github.com/kangmochi/Pongo-Hinkal" target="_blank" rel="noreferrer">
                    GitHub Repository ↗
                  </a>
                </li>
                <li>
                  <a className="hover:text-[#ffd86b] transition-colors" href="https://hinkal.io/docs/hinkal-sdk-hinkal-sdk" target="_blank" rel="noreferrer">
                    Hinkal SDK Docs ↗
                  </a>
                </li>
                <li>
                  <a className="hover:text-[#ffd86b] transition-colors" href="https://bscscan.com/address/0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4" target="_blank" rel="noreferrer">
                    Hinkal BSC Core ↗
                  </a>
                </li>
                <li>
                  <a className="hover:text-[#ffd86b] transition-colors" href="https://github.com/kangmochi/Pongo-Hinkal/blob/main/SECURITY.md" target="_blank" rel="noreferrer">
                    Security Policy ↗
                  </a>
                </li>
              </ul>
            </div>

            {/* Col 4: Network Status */}
            <div className="p-6 sm:p-8">
              <p className="font-mono text-[10px] font-medium tracking-[0.16em] uppercase text-[#9eb7f8] mb-4">NETWORK STATUS</p>
              <div className="bracket-box bg-[#040412] border border-[#ebeafa]/18 p-3.5">
                <CornerBrackets />
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[#ededf8]/75">
                  <span>ADAPTER</span>
                  <span className={`pill ${health?.hinkalAdapter === "sdk" ? "pill-ready" : health ? "pill-mock" : "pill-rejected"}`}>
                    {health?.hinkalAdapter ? health.hinkalAdapter.toUpperCase() : "…"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[#ededf8]/75 mt-2">
                  <span>CHAIN</span>
                  <span className="pill pill-triaging">BNB 56</span>
                </div>
                <p className="text-[11px] font-light mt-2.5 text-[#ededf8]/62 leading-snug">
                  {health?.hinkalAdapter === "mock"
                    ? "Mock adapter active: fundless preview. Live payouts use HINKAL_ADAPTER=sdk."
                    : "Hinkal SDK adapter active on BNB Smart Chain mainnet."}
                </p>
              </div>
            </div>
          </div>

          {/* Bottom Legal / Telemetry Strip */}
          <div className="relative px-5 sm:px-8 py-5 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
            <Crosshair className="absolute -left-[5px] -top-[5px]" />
            <Crosshair className="absolute -right-[5px] -top-[5px]" />
            <div>
              <p className="font-mono text-[10.5px] tracking-[0.14em] uppercase text-[#ededf8]/70">
                © 2026 PONGO // BUILT ON BNB SMART CHAIN 56 × HINKAL PROTOCOL
              </p>
              <p className="mt-1 text-[11.5px] font-light text-[#ededf8]/50">
                Non-custodial settlement via canonical Hinkal contracts. Embargo &amp; budget accounting are app-layer controls.
              </p>
            </div>
            <span className={`pill shrink-0 ${operational ? "pill-ready" : "pill-triaging"}`}>
              <span className={`inline-block h-1.5 w-1.5 rounded-full ${operational ? "bg-[#00ffd5] shadow-[0_0_8px_#00ffd5]" : "bg-[#ffd86b]"}`} />
              {operational ? "API OPERATIONAL" : health === null ? "CHECKING API…" : "API DOWN"}
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
