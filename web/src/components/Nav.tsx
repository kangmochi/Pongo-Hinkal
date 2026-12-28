"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { usePongo } from "./PongoProvider";

const LINKS = [
  { href: "/#console", label: "Console" },
  { href: "/#programs", label: "Programs" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/audit", label: "Audit" },
  { href: "/#faq", label: "FAQ" },
];

export function Nav() {
  const pathname = usePathname();
  const { session, setAuthOpen, signOut, setCreateOpen } = usePongo();
  const [open, setOpen] = useState(false);

  const short = session ? `${session.address.slice(0, 5)}…${session.address.slice(-4)}` : null;

  return (
    <header className="fixed inset-x-0 top-[16px] z-50 px-3 sm:px-6 pointer-events-none">
      <div className="mx-auto max-w-[1040px] pointer-events-auto">
        <nav
          aria-label="Primary navigation"
          className="capsule glass-edge flex items-center justify-between gap-3 py-[7px] pr-[8px] pl-[16px]"
        >
          <Link href="/" className="flex items-center gap-2.5 shrink-0" onClick={() => setOpen(false)}>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#ebae7e]/35 bg-[#060e24] overflow-hidden">
              <Image
                src="/pongo-logo.png"
                alt="Pongo logo"
                width={32}
                height={32}
                className="scale-110 invert brightness-110 contrast-125 mix-blend-screen"
              />
            </span>
            <span className="font-mono text-[12px] tracking-[0.22em] uppercase text-[#f8f1ea]">
              PONGO<b className="font-normal text-[#ebae7e]">/56</b>
            </span>
          </Link>

          <div className="hidden lg:flex items-center gap-1">
            {LINKS.map((l) => {
              const active =
                l.href === pathname ||
                (l.href !== "/" && !l.href.startsWith("/#") && pathname.startsWith(l.href));
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className={`rounded-full px-3.5 py-1.5 text-[13.5px] transition-colors ${
                    active ? "bg-[#1e3d6e]/70 text-[#f8f1ea]" : "text-[#8294a8] hover:text-[#f8f1ea]"
                  }`}
                >
                  {l.label}
                </Link>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {session ? (
              <button
                className="kbtn kbtn-sm"
                title={`${session.address} · ${session.role} — click to sign out`}
                onClick={signOut}
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#6ee7b7] shadow-[0_0_8px_#6ee7b7]" />
                {short} · {session.role}
              </button>
            ) : (
              <button className="kbtn kbtn-sm" onClick={() => setAuthOpen(true)}>
                SIGN IN
              </button>
            )}
            <button
              className="kbtn kbtn-solid kbtn-sm hidden sm:inline-flex"
              onClick={() => (session ? setCreateOpen(true) : setAuthOpen(true))}
            >
              + CREATE PROGRAM
            </button>
            <button
              className="kbtn kbtn-sm px-3! lg:hidden"
              aria-label="Toggle menu"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
            >
              {open ? "✕" : "☰"}
            </button>
          </div>
        </nav>

        {open && (
          <div className="lg:hidden glass mt-2 p-4 flex flex-col gap-1 font-mono text-xs uppercase tracking-[0.12em]">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="py-2.5 border-b border-[#8294a8]/15 text-[#f8f1ea]/85 hover:text-[#ebae7e]"
                onClick={() => setOpen(false)}
              >
                {l.label}
              </Link>
            ))}
            <button
              className="kbtn kbtn-solid kbtn-sm mt-2 sm:hidden"
              onClick={() => {
                setOpen(false);
                session ? setCreateOpen(true) : setAuthOpen(true);
              }}
            >
              + CREATE PROGRAM
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
