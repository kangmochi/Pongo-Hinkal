"use client";

import { useEffect, useRef, useState } from "react";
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
  const { session, setAuthOpen, signOut, setCreateOpen, toast } = usePongo();
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const navWrapRef = useRef<HTMLDivElement>(null);

  const short = session ? `${session.address.slice(0, 5)}…${session.address.slice(-4)}` : null;

  useEffect(() => {
    if (!accountOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (navWrapRef.current && !navWrapRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [accountOpen]);

  useEffect(() => {
    setAccountOpen(false);
    setOpen(false);
  }, [pathname, session]);

  const copyAddress = async () => {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(session.address);
      toast("ok", "Wallet address copied");
    } catch {
      toast("info", session.address);
    }
    setAccountOpen(false);
  };

  return (
    <header className="fixed inset-x-0 top-[16px] z-50 px-3 sm:px-6 pointer-events-none">
      <div ref={navWrapRef} className="mx-auto max-w-[1040px] pointer-events-auto relative">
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
            <span className="font-mono text-[13px] font-medium tracking-[0.24em] uppercase text-[#f8f1ea]">
              PONGO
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
                type="button"
                className="kbtn kbtn-sm"
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                title={`${session.address} · ${session.role} — open wallet menu`}
                onClick={() => {
                  setOpen(false);
                  setAccountOpen((v) => !v);
                }}
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#6ee7b7] shadow-[0_0_8px_#6ee7b7]" />
                {short} · {session.role}
                <span className="text-[9px] text-[#8294a8] ml-0.5">{accountOpen ? "▴" : "▾"}</span>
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
              onClick={() => {
                setAccountOpen(false);
                setOpen((o) => !o);
              }}
            >
              {open ? "✕" : "☰"}
            </button>
          </div>
        </nav>

        {session && accountOpen && (
          <div
            role="menu"
            className="glass glass-edge absolute right-0 mt-2.5 w-[280px] p-3.5 grid gap-2.5 z-50 shadow-2xl"
          >
            <div className="border-b border-[#8294a8]/20 pb-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#8294a8]">
                  Connected wallet
                </span>
                <span className="rounded-full border border-[#6ee7b7]/40 bg-[#6ee7b7]/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-[#6ee7b7]">
                  {session.role}
                </span>
              </div>
              <p className="mt-1.5 font-mono text-[11px] text-[#f8f1ea] break-all leading-snug">
                {session.address}
              </p>
            </div>

            <div className="grid gap-1">
              <button
                type="button"
                role="menuitem"
                onClick={copyAddress}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-left font-mono text-[11px] text-[#f8f1ea]/90 hover:bg-[#1e3d6e]/50 transition-colors"
              >
                <span>Copy Address</span>
                <span className="text-[#8294a8]">⧉</span>
              </button>
              <a
                role="menuitem"
                href={`https://bscscan.com/address/${session.address}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setAccountOpen(false)}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-left font-mono text-[11px] text-[#f8f1ea]/90 hover:bg-[#1e3d6e]/50 transition-colors"
              >
                <span>View on BscScan</span>
                <span className="text-[#8294a8]">↗</span>
              </a>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountOpen(false);
                  setAuthOpen(true);
                }}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-left font-mono text-[11px] text-[#ebae7e] hover:bg-[#1e3d6e]/50 transition-colors"
              >
                <span>Switch Wallet</span>
                <span>⇄</span>
              </button>
              <button
                type="button"
                role="menuitem"
                title="click to sign out"
                onClick={() => {
                  setAccountOpen(false);
                  void signOut();
                }}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-left font-mono text-[11px] text-[#ff9e66] hover:bg-[#e66c27]/15 transition-colors border-t border-[#8294a8]/15 mt-1 pt-2.5"
              >
                <span>Sign Out</span>
                <span>⎋</span>
              </button>
            </div>
          </div>
        )}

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
