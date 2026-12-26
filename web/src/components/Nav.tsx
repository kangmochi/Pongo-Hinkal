"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { usePongo } from "./PongoProvider";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/#programs", label: "Programs" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/audit", label: "Audit" },
  { href: "/#privacy", label: "Privacy Model" },
];

export function Nav() {
  const pathname = usePathname();
  const { address, demoWallet, connect, disconnect, setCreateOpen } = usePongo();
  const [open, setOpen] = useState(false);

  const short = address ? `${address.slice(0, 5)}…${address.slice(-4)}` : null;

  return (
    <header className="border-b-[2.5px] border-ink bg-card">
      <div className="flex items-center gap-3 px-4 sm:px-6 py-3">
        <Link href="/" className="flex items-center gap-2 shrink-0" onClick={() => setOpen(false)}>
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border-[2.5px] border-ink bg-paper overflow-hidden shadow-hard-xs">
            <Image src="/pongo-logo.png" alt="Pongo logo" width={44} height={44} className="scale-110 mix-blend-multiply" />
          </span>
          <span className="font-display text-2xl sm:text-[26px] tracking-tight leading-none">PONGO</span>
        </Link>

        <nav className="hidden lg:flex items-center gap-1 ml-4 font-mono text-[12px] font-bold tracking-wide">
          {LINKS.map((l) => {
            const active = l.href === pathname || (l.href !== "/" && !l.href.startsWith("/#") && pathname.startsWith(l.href));
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`px-2.5 py-1.5 rounded-md hover:bg-butter/70 transition-colors ${active ? "underline decoration-[3px] underline-offset-4" : ""}`}
              >
                {l.label.toUpperCase()}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {address ? (
            <button
              className="zbtn zbtn-sm font-mono!"
              title={demoWallet ? "Demo address (tidak ada wallet EVM terdeteksi)" : address}
              onClick={disconnect}
            >
              <span className="inline-block h-2 w-2 rounded-full bg-lime border border-ink" />
              {short}
              {demoWallet ? " · DEMO" : ""}
            </button>
          ) : (
            <button className="zbtn zbtn-lime zbtn-sm" onClick={connect}>
              CONNECT WALLET
            </button>
          )}
          <button className="zbtn zbtn-lime zbtn-sm hidden sm:inline-flex" onClick={() => setCreateOpen(true)}>
            + CREATE PROGRAM
          </button>
          <button
            className="zbtn zbtn-sm lg:hidden px-2.5!"
            aria-label="Toggle menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            ☰
          </button>
        </div>
      </div>

      {open && (
        <nav className="lg:hidden border-t-2 border-ink px-4 py-3 flex flex-col gap-1 font-mono text-sm font-bold bg-paper">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="py-2 border-b border-ink/15" onClick={() => setOpen(false)}>
              {l.label.toUpperCase()}
            </Link>
          ))}
          <button
            className="zbtn zbtn-lime zbtn-sm mt-2 sm:hidden"
            onClick={() => {
              setOpen(false);
              setCreateOpen(true);
            }}
          >
            + CREATE PROGRAM
          </button>
        </nav>
      )}
    </header>
  );
}
