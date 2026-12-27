"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { usePongo } from "./PongoProvider";
import { CornerBrackets } from "./HudPrimitives";

const LINKS = [
  { href: "/#engine", label: "Engine" },
  { href: "/#programs", label: "Programs" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/audit", label: "Audit" },
  { href: "/#privacy", label: "Security" },
];

export function Nav() {
  const pathname = usePathname();
  const { session, setAuthOpen, signOut, setCreateOpen } = usePongo();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const short = session ? `${session.address.slice(0, 5)}…${session.address.slice(-4)}` : null;

  return (
    <header className="fixed inset-x-0 top-0 z-40 transition-all duration-300">
      <div
        className={`mx-auto transition-all duration-300 ${
          scrolled
            ? "mt-3 max-w-[960px] px-3 sm:px-4"
            : "max-w-full border-b border-[#ebeafa]/[0.08] bg-[#01010d]/80 backdrop-blur-md"
        }`}
      >
        <div
          className={`bracket-box relative mx-auto flex h-[72px] items-center gap-3 px-4 sm:px-6 ${
            scrolled ? "hud-header-scrolled" : "max-w-[1200px]"
          }`}
        >
          {scrolled && <CornerBrackets />}

          <Link href="/" className="flex items-center gap-2.5 shrink-0" onClick={() => setOpen(false)}>
            <span className="bracket-box relative inline-flex h-9 w-9 items-center justify-center border border-[#ebeafa]/20 bg-[#0b0b1d] overflow-hidden">
              <CornerBrackets />
              <Image
                src="/pongo-logo.png"
                alt="Pongo logo"
                width={36}
                height={36}
                className="scale-110 invert brightness-110 contrast-125 mix-blend-screen"
              />
            </span>
            <span className="text-[19px] font-medium tracking-[-0.02em] text-[#ededf8]">Pongo</span>
          </Link>

          <nav className="hidden lg:flex items-center gap-1 ml-6">
            {LINKS.map((l) => {
              const active =
                l.href === pathname ||
                (l.href !== "/" && !l.href.startsWith("/#") && pathname.startsWith(l.href));
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className={`px-3 py-1.5 text-[13px] font-light tracking-[0.02em] transition-colors ${
                    active ? "text-[#ededf8] bg-[#ebeafa]/[0.06]" : "text-[#ededf8]/62 hover:text-[#ededf8]"
                  }`}
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {session ? (
              <button
                className="hbtn hbtn-sm"
                title={`${session.address} · ${session.role} — click to sign out`}
                onClick={signOut}
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#00ffd5] shadow-[0_0_8px_#00ffd5]" />
                {short} · {session.role}
              </button>
            ) : (
              <button className="hbtn hbtn-primary hbtn-sm" onClick={() => setAuthOpen(true)}>
                SIGN IN
              </button>
            )}
            <button
              className="hbtn hbtn-bnb hbtn-sm hidden sm:inline-flex"
              onClick={() => (session ? setCreateOpen(true) : setAuthOpen(true))}
            >
              + CREATE PROGRAM
            </button>
            <button
              className="hbtn hbtn-sm px-2.5! lg:hidden"
              aria-label="Toggle menu"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
            >
              {open ? "✕" : "☰"}
            </button>
          </div>
        </div>

        {open && (
          <nav className="lg:hidden hud-glass border-t border-[#ebeafa]/10 px-4 py-3 flex flex-col gap-1 font-mono text-xs uppercase tracking-[0.12em]">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="py-2.5 border-b border-[#ebeafa]/[0.07] text-[#ededf8]/80 hover:text-[#ededf8]"
                onClick={() => setOpen(false)}
              >
                {l.label}
              </Link>
            ))}
            <button
              className="hbtn hbtn-bnb hbtn-sm mt-2 sm:hidden"
              onClick={() => {
                setOpen(false);
                session ? setCreateOpen(true) : setAuthOpen(true);
              }}
            >
              + CREATE PROGRAM
            </button>
          </nav>
        )}
      </div>
    </header>
  );
}
