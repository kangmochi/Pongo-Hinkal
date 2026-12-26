"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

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
    <footer className="border-t-[3px] border-ink bg-paper2">
      <div className="grid gap-8 px-5 sm:px-8 py-8 sm:py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="font-display text-2xl">PONGO</p>
          <p className="text-sm mt-2 max-w-[240px]">
            Confidential bug bounty &amp; security payouts on BNB Smart Chain, powered by Hinkal.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="stamp stamp-lime">POWERED BY HINKAL</span>
            <span className="stamp">BNB CHAIN · 56</span>
          </div>
        </div>

        <div>
          <p className="font-mono text-[11px] font-bold tracking-[0.12em] uppercase mb-3">Platform</p>
          <ul className="space-y-2 text-sm">
            <li><Link className="underline decoration-2 underline-offset-4 hover:bg-butter" href="/#programs">Explore Programs</Link></li>
            <li><Link className="underline decoration-2 underline-offset-4 hover:bg-butter" href="/dashboard">Protocol Console</Link></li>
            <li><Link className="underline decoration-2 underline-offset-4 hover:bg-butter" href="/audit">Audit Verifier</Link></li>
            <li><Link className="underline decoration-2 underline-offset-4 hover:bg-butter" href="/#privacy">Privacy Model</Link></li>
          </ul>
        </div>

        <div>
          <p className="font-mono text-[11px] font-bold tracking-[0.12em] uppercase mb-3">Resources</p>
          <ul className="space-y-2 text-sm font-mono text-[13px]">
            <li><a className="underline decoration-2 underline-offset-4 hover:bg-butter" href="https://github.com" target="_blank" rel="noreferrer">GitHub Repo ↗</a></li>
            <li><a className="underline decoration-2 underline-offset-4 hover:bg-butter" href="https://docs.hinkal.io" target="_blank" rel="noreferrer">Hinkal Docs ↗</a></li>
            <li><span className="text-ink/60">Privacy Design &amp; Limits (README)</span></li>
            <li><span className="text-ink/60">Scope Rules</span></li>
          </ul>
        </div>

        <div>
          <p className="font-mono text-[11px] font-bold tracking-[0.12em] uppercase mb-3">Network status</p>
          <div className="zcard shadow-hard-xs! p-3">
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-bold">
              <span>ADAPTER</span>
              <span className={`pill ${health?.hinkalAdapter === "sdk" ? "pill-ready" : health ? "pill-triaging" : "pill-rejected"}`}>
                {health?.hinkalAdapter ? health.hinkalAdapter.toUpperCase() : "…"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-bold mt-2">
              <span>CHAIN</span>
              <span className="pill pill-low">BNB 56</span>
            </div>
            <p className="text-[11px] mt-2 text-ink/70 leading-snug">
              {health?.hinkalAdapter === "mock"
                ? "Mock adapter active: fundless demo. Live payouts need HINKAL_ADAPTER=sdk + a funded treasury."
                : "Hinkal SDK adapter active (BNB mainnet)."}
            </p>
          </div>
        </div>
      </div>

      <div className="border-t-2 border-ink px-5 sm:px-8 py-3 flex flex-col sm:flex-row gap-2 items-start sm:items-center justify-between">
        <p className="font-mono text-[11px] font-bold tracking-wide">© 2026 PONGO // BUILT ON BNB CHAIN × HINKAL</p>
        <span className="pill pill-ready">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-ink" />
          {operational ? "API OPERATIONAL" : health === null ? "CHECKING API…" : "API DOWN"}
        </span>
      </div>
    </footer>
  );
}
