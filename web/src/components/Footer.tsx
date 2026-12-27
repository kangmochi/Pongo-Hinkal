"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CornerBrackets, Crosshair, SectionRail } from "./HudPrimitives";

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
      <div className="mx-auto max-w-[1200px] border-x border-[#ebeafa]/[0.08]">
        <div className="grid gap-8 px-5 sm:px-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xl font-medium tracking-[-0.02em] text-[#ededf8]">Pongo</p>
            <p className="mt-2.5 text-[13px] font-light leading-relaxed text-[#ededf8]/56 max-w-[250px]">
              Confidential Web3 bug bounty &amp; security payouts on BNB Smart Chain, powered by Hinkal Protocol.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="pill pill-medium">HINKAL SDK 0.4.2</span>
              <span className="pill pill-triaging">BNB CHAIN · 56</span>
            </div>
          </div>

          <div>
            <p className="font-mono text-[10px] font-medium tracking-[0.14em] uppercase text-[#ededf8]/45 mb-3">Platform</p>
            <ul className="space-y-2 text-[13px] font-light text-[#ededf8]/70">
              <li><Link className="hover:text-[#ededf8] transition-colors" href="/#programs">Explore Programs</Link></li>
              <li><Link className="hover:text-[#ededf8] transition-colors" href="/dashboard">Protocol Console</Link></li>
              <li><Link className="hover:text-[#ededf8] transition-colors" href="/audit">Audit Verifier</Link></li>
              <li><Link className="hover:text-[#ededf8] transition-colors" href="/#privacy">Privacy Model</Link></li>
            </ul>
          </div>

          <div>
            <p className="font-mono text-[10px] font-medium tracking-[0.14em] uppercase text-[#ededf8]/45 mb-3">Resources</p>
            <ul className="space-y-2 font-mono text-[12px] text-[#ededf8]/70">
              <li>
                <a className="hover:text-[#ededf8] transition-colors" href="https://github.com/kangmochi/Pongo-Hinkal" target="_blank" rel="noreferrer">
                  GitHub Repo ↗
                </a>
              </li>
              <li>
                <a className="hover:text-[#ededf8] transition-colors" href="https://hinkal.io/docs/hinkal-sdk-hinkal-sdk" target="_blank" rel="noreferrer">
                  Hinkal Docs ↗
                </a>
              </li>
              <li>
                <a className="hover:text-[#ededf8] transition-colors" href="https://bscscan.com/address/0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4" target="_blank" rel="noreferrer">
                  Hinkal BSC Core ↗
                </a>
              </li>
              <li><span className="text-[#ededf8]/40">Privacy Design &amp; Limits</span></li>
            </ul>
          </div>

          <div>
            <p className="font-mono text-[10px] font-medium tracking-[0.14em] uppercase text-[#ededf8]/45 mb-3">Network status</p>
            <div className="bracket-box hud-card p-3.5">
              <CornerBrackets />
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[#ededf8]/65">
                <span>ADAPTER</span>
                <span className={`pill ${health?.hinkalAdapter === "sdk" ? "pill-ready" : health ? "pill-mock" : "pill-rejected"}`}>
                  {health?.hinkalAdapter ? health.hinkalAdapter.toUpperCase() : "…"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[#ededf8]/65 mt-2">
                <span>CHAIN</span>
                <span className="pill pill-triaging">BNB 56</span>
              </div>
              <p className="text-[11px] font-light mt-2.5 text-[#ededf8]/52 leading-snug">
                {health?.hinkalAdapter === "mock"
                  ? "Mock adapter active: fundless preview. Live payouts use HINKAL_ADAPTER=sdk + funded treasury."
                  : "Hinkal SDK adapter active (BNB Smart Chain mainnet)."}
              </p>
            </div>
          </div>
        </div>

        <div className="relative border-t border-[#ebeafa]/[0.08] px-5 sm:px-8 py-4 flex flex-col sm:flex-row gap-2 items-start sm:items-center justify-between">
          <Crosshair className="absolute -left-[5px] -top-[5px]" />
          <Crosshair className="absolute -right-[5px] -top-[5px]" />
          <p className="font-mono text-[10px] tracking-[0.14em] uppercase text-[#ededf8]/45">
            © 2026 PONGO // CONFIDENTIAL BUG BOUNTY // BNB CHAIN 56 × HINKAL
          </p>
          <span className={`pill ${operational ? "pill-ready" : "pill-triaging"}`}>
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${operational ? "bg-[#00ffd5] shadow-[0_0_8px_#00ffd5]" : "bg-[#ffd86b]"}`} />
            {operational ? "API OPERATIONAL" : health === null ? "CHECKING API…" : "API DOWN"}
          </span>
        </div>
      </div>
    </footer>
  );
}
