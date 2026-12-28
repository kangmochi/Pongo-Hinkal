"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";

type Health = {
  ok: boolean;
  pongoMode?: string;
  hinkalAdapter: string;
  chainId?: number;
  chainVerified?: boolean;
};

export function Footer() {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((j) =>
        setHealth({
          ok: !!j.ok,
          pongoMode: j.pongoMode,
          hinkalAdapter: j.hinkalAdapter ?? "?",
          chainId: j.chainId,
          chainVerified: j.chainVerified === true,
        }),
      )
      .catch(() => setHealth(null));
  }, []);

  const operational = health?.ok === true;
  const liveMainnet =
    operational &&
    health?.pongoMode === "production" &&
    health?.hinkalAdapter === "sdk" &&
    health?.chainVerified === true &&
    health?.chainId === 56;

  return (
    <footer className="relative z-10 mt-auto border-t border-[#ebae7e]/25 bg-gradient-to-b from-[#0d1c40] via-[#07112b] to-[#050c1f]">
      {/* Illuminated Kyoto sunset top hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#ebae7e]/70 to-transparent"
      />

      <div className="wrap py-16">
        {/* Final CTA Strip */}
        <div className="glass glass-edge p-8 sm:p-10 mb-14 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div>
            <span className="demo-tag">BNB PRIVACY HACKATHON · HINKAL TRACK</span>
            <h2 className="font-editorial text-[30px] sm:text-[40px] leading-[1.12] text-[#f8f1ea] mt-2">
              Ready to ship <em className="font-editorial-italic text-[#ebae7e]">zero-trail</em> bounties?
            </h2>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link href="/dashboard" className="kbtn kbtn-solid">
              Open Protocol Console →
            </Link>
            <Link href="/audit" className="kbtn">
              Verify Viewing Key
            </Link>
          </div>
        </div>

        {/* 4-Column Clean Kyoto Footer (no dot-matrix/braille wordmark) */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-10 pb-12 border-b border-[#8294a8]/20">
          <div>
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#ebae7e]/35 bg-[#060e24] overflow-hidden">
                <Image
                  src="/pongo-logo.png"
                  alt="Pongo logo"
                  width={36}
                  height={36}
                  className="scale-110 invert brightness-110 contrast-125 mix-blend-screen"
                />
              </span>
              <span className="font-editorial text-2xl text-[#f8f1ea]">Pongo</span>
            </Link>
            <p className="mt-3 text-[13.5px] font-light leading-relaxed text-[#8294a8] max-w-[250px]">
              Confidential Web3 bug bounty &amp; security payouts on BNB Smart Chain, powered by Hinkal Protocol.
            </p>
            <div className="mt-4 flex flex-wrap gap-1.5">
              <span className="pill pill-medium">HINKAL SDK 0.4.2</span>
              <span className="pill pill-high">BNB · 56</span>
            </div>
          </div>

          <div>
            <p className="font-mono text-[10.5px] font-medium tracking-[0.16em] uppercase text-[#ebae7e] mb-4">Platform</p>
            <ul className="space-y-2.5 text-[14px] font-light text-[#f8f1ea]/80">
              <li><Link className="hover:text-[#ebae7e] transition-colors" href="/#console">Settlement Console</Link></li>
              <li><Link className="hover:text-[#ebae7e] transition-colors" href="/#programs">Explore Programs</Link></li>
              <li><Link className="hover:text-[#ebae7e] transition-colors" href="/dashboard">Protocol Console</Link></li>
              <li><Link className="hover:text-[#ebae7e] transition-colors" href="/audit">Viewing Key Verifier</Link></li>
              <li><Link className="hover:text-[#ebae7e] transition-colors" href="/#privacy">Privacy Model &amp; Limits</Link></li>
            </ul>
          </div>

          <div>
            <p className="font-mono text-[10.5px] font-medium tracking-[0.16em] uppercase text-[#ebae7e] mb-4">Resources</p>
            <ul className="space-y-2.5 font-mono text-[12px] text-[#f8f1ea]/80">
              <li><a className="hover:text-[#ebae7e] transition-colors" href="https://github.com/kangmochi/Pongo-Hinkal" target="_blank" rel="noreferrer">GitHub Repository ↗</a></li>
              <li><a className="hover:text-[#ebae7e] transition-colors" href="https://hinkal.io/docs/hinkal-sdk-hinkal-sdk" target="_blank" rel="noreferrer">Hinkal SDK Docs ↗</a></li>
              <li><a className="hover:text-[#ebae7e] transition-colors" href="https://bscscan.com/address/0x7cb60446d7635C68EDf1c568cac74A1f98c1Cfa4" target="_blank" rel="noreferrer">Hinkal BSC Core ↗</a></li>
              <li><a className="hover:text-[#ebae7e] transition-colors" href="https://github.com/kangmochi/Pongo-Hinkal/blob/main/SECURITY.md" target="_blank" rel="noreferrer">Security Policy ↗</a></li>
            </ul>
          </div>

          <div>
            <p className="font-mono text-[10.5px] font-medium tracking-[0.16em] uppercase text-[#ebae7e] mb-4">Network Status</p>
            <div className="rounded-2xl border border-[#8294a8]/25 bg-[#060e24]/80 p-4">
              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#8294a8]">
                <span>SETTLEMENT</span>
                <span className={`pill ${liveMainnet ? "pill-ready" : health ? "pill-triaging" : "pill-rejected"}`}>
                  {liveMainnet ? "MAINNET LIVE" : health ? "SIGNER STANDBY" : "…"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[#8294a8] mt-2.5">
                <span>CHAIN</span>
                <span className="pill pill-high">BNB {health?.chainId ?? 56}</span>
              </div>
              <p className="text-[11.5px] font-light mt-3 text-[#8294a8] leading-snug">
                {liveMainnet
                  ? "Hinkal SDK signer active with RPC-verified BNB Smart Chain mainnet (chain 56)."
                  : "Preview mode: no RPC-verified mainnet signer attached. Requires PONGO_MODE=production, HINKAL_ADAPTER=sdk, and verified chain 56."}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Copyright & Operational Badge */}
        <div className="pt-6 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div>
            <p className="font-mono text-[11px] tracking-[0.14em] uppercase text-[#f8f1ea]/70">
              © 2026 PONGO // BNB SMART CHAIN 56 × HINKAL PROTOCOL
            </p>
            <p className="mt-1 text-[12px] font-light text-[#8294a8]">
              Non-custodial settlement via canonical Hinkal contracts. Embargo &amp; budget accounting are app-layer controls.
            </p>
          </div>
          <span className={`pill shrink-0 ${operational ? "pill-ready" : "pill-triaging"}`}>
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${operational ? "bg-[#6ee7b7] shadow-[0_0_8px_#6ee7b7]" : "bg-[#ebae7e]"}`} />
            {operational ? "API OPERATIONAL" : health === null ? "CHECKING API…" : "API DOWN"}
          </span>
        </div>
      </div>
    </footer>
  );
}
