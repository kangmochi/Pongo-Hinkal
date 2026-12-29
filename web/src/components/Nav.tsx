"use client";

import { useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { usePongo } from "./PongoProvider";

const LINKS = [
  { href: "/#console", hash: "console", label: "Console" },
  { href: "/#programs", hash: "programs", label: "Programs" },
  { href: "/dashboard", hash: null, label: "Dashboard" },
  { href: "/audit", hash: null, label: "Audit" },
  { href: "/#faq", hash: "faq", label: "FAQ" },
] as const;

export function Nav() {
  const pathname = usePathname();
  const { session, setAuthOpen, signOut, setCreateOpen, toast } = usePongo();
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeHash, setActiveHash] = useState<string>("");
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const short = session ? `${session.address.slice(0, 6)}…${session.address.slice(-4)}` : null;

  useEffect(() => {
    setAccountOpen(false);
    setOpen(false);
    setPendingHref(null);
    if (typeof window !== "undefined") {
      setActiveHash(window.location.hash.replace(/^#/, ""));
    }
  }, [pathname]);

  useEffect(() => {
    setAccountOpen(false);
    setCopied(false);
  }, [session]);

  useEffect(() => {
    if (!accountOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [accountOpen]);

  const handleNavClick = (
    e: ReactMouseEvent<HTMLAnchorElement>,
    link: (typeof LINKS)[number],
  ) => {
    setOpen(false);
    setAccountOpen(false);

    // Same-page hash jump: smooth scroll immediately with 0ms router overhead
    if (link.hash && pathname === "/") {
      e.preventDefault();
      setActiveHash(link.hash);
      setPendingHref(null);
      window.history.replaceState(null, "", `/#${link.hash}`);
      const target = document.getElementById(link.hash);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }

    // Immediate visual feedback on cross-route transitions
    if (link.href !== pathname) {
      setPendingHref(link.href);
    }
  };

  const copyAddress = async () => {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(session.address);
      setCopied(true);
      toast("ok", "Wallet address copied");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("info", session.address);
    }
  };

  return (
    <>
      <header className="fixed inset-x-0 top-[16px] z-50 px-3 sm:px-6 pointer-events-none">
        <div className="mx-auto max-w-[1040px] pointer-events-auto">
          <nav
            aria-label="Primary navigation"
            className="capsule glass-edge flex items-center justify-between gap-3 py-[7px] pr-[8px] pl-[16px]"
          >
            <Link
              href="/"
              prefetch={true}
              className="flex items-center gap-2.5 shrink-0"
              onClick={() => {
                setOpen(false);
                setActiveHash("");
                if (pathname === "/") {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                } else {
                  setPendingHref("/");
                }
              }}
            >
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
                const isTarget =
                  pendingHref === l.href ||
                  (!pendingHref &&
                    (l.hash
                      ? pathname === "/" && activeHash === l.hash
                      : pathname.startsWith(l.href)));
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    prefetch={true}
                    onClick={(e) => handleNavClick(e, l)}
                    className={`rounded-full px-3.5 py-1.5 text-[13.5px] transition-colors duration-150 ${
                      isTarget ? "bg-[#1e3d6e]/75 text-[#f8f1ea]" : "text-[#8294a8] hover:text-[#f8f1ea]"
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
                  aria-haspopup="dialog"
                  aria-expanded={accountOpen}
                  title={`${session.address} · ${session.role} — open wallet menu`}
                  onClick={() => {
                    setOpen(false);
                    setAccountOpen(true);
                  }}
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
                onClick={() => {
                  setAccountOpen(false);
                  setOpen((o) => !o);
                }}
              >
                {open ? "✕" : "☰"}
              </button>
            </div>
          </nav>

          {open && (
            <div className="lg:hidden mt-2 rounded-[20px] border border-[#ebae7e]/25 bg-[#09142e]/96 backdrop-blur-xl p-4 flex flex-col gap-1 font-mono text-xs uppercase tracking-[0.12em] shadow-2xl">
              {LINKS.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  prefetch={true}
                  className="py-2.5 border-b border-[#8294a8]/15 text-[#f8f1ea]/85 hover:text-[#ebae7e]"
                  onClick={(e) => handleNavClick(e, l)}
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

      {/* Centered Web3 Frontier Wallet Account Modal (RainbowKit / Morpho style) */}
      {session && accountOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Wallet account"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#040a1a]/80 backdrop-blur-md p-4"
          onClick={() => setAccountOpen(false)}
        >
          <div
            className="w-full max-w-[390px] rounded-[24px] border border-[#ebae7e]/26 bg-[#0a1633]/96 shadow-[0_28px_80px_-16px_rgba(2,6,18,0.95)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#8294a8]/18 px-5 py-4">
              <div className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 rounded-full bg-[#6ee7b7] shadow-[0_0_10px_#6ee7b7]" />
                <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.16em] text-[#ebae7e]">
                  BNB MAINNET · 56
                </span>
              </div>
              <button
                type="button"
                aria-label="Close wallet dialog"
                onClick={() => setAccountOpen(false)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#8294a8]/25 bg-[#12244d]/70 text-xs text-[#8294a8] hover:border-[#ebae7e]/50 hover:text-[#f8f1ea] transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="p-5 grid gap-5">
              {/* Identity header */}
              <div className="flex flex-col items-center text-center gap-2.5 pt-1">
                <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-[#ebae7e]/40 bg-gradient-to-br from-[#1e3d6e] via-[#132954] to-[#e66c27]/40 shadow-[0_0_28px_rgba(235,174,126,0.22)]">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ebae7e" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
                    <path d="M21 12H9" />
                    <rect x="15" y="9" width="6" height="6" rx="1.5" fill="#0a1633" />
                  </svg>
                </div>

                <div>
                  <p className="font-mono text-[18px] font-medium tracking-[0.04em] text-[#f8f1ea]">
                    {short}
                  </p>
                  <div className="mt-1.5 flex items-center justify-center gap-2">
                    <span className="rounded-full border border-[#6ee7b7]/35 bg-[#6ee7b7]/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#6ee7b7]">
                      {session.role}
                    </span>
                    <span className="rounded-full border border-[#8294a8]/25 bg-[#12244d]/60 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#8294a8]">
                      EIP-191 VERIFIED
                    </span>
                  </div>
                </div>

                <p className="w-full rounded-xl border border-[#8294a8]/16 bg-[#060f26]/80 px-3 py-2 font-mono text-[10.5px] text-[#8294a8] break-all select-all">
                  {session.address}
                </p>
              </div>

              {/* 2 side-by-side quick actions */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={copyAddress}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#8294a8]/22 bg-[#112247]/75 px-3 py-3 text-[#f8f1ea] hover:border-[#ebae7e]/50 hover:bg-[#1a3363]/80 transition-all"
                >
                  {copied ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6ee7b7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ebae7e" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="9" width="13" height="13" rx="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                  )}
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.12em]">
                    {copied ? "Copied" : "Copy Address"}
                  </span>
                </button>

                <a
                  href={`https://bscscan.com/address/${session.address}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setAccountOpen(false)}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#8294a8]/22 bg-[#112247]/75 px-3 py-3 text-[#f8f1ea] hover:border-[#ebae7e]/50 hover:bg-[#1a3363]/80 transition-all"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ebae7e" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" y1="14" x2="21" y2="3" />
                  </svg>
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.12em]">BscScan</span>
                </a>
              </div>

              {/* Switch wallet & Disconnect */}
              <div className="grid gap-2 pt-1 border-t border-[#8294a8]/16">
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    setAuthOpen(true);
                  }}
                  className="flex items-center justify-center gap-2 rounded-full border border-[#ebae7e]/32 bg-[#162b58]/80 px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[#ebae7e] hover:border-[#ebae7e]/65 hover:bg-[#1e3d6e]/85 transition-all"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="17 1 21 5 17 9" />
                    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                    <polyline points="7 23 3 19 7 15" />
                    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
                  </svg>
                  <span>Switch Wallet</span>
                </button>

                <button
                  type="button"
                  title="click to sign out"
                  onClick={() => {
                    setAccountOpen(false);
                    void signOut();
                  }}
                  className="flex items-center justify-center gap-2 rounded-full border border-[#e66c27]/35 bg-[#e66c27]/10 px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[#ff9e66] hover:border-[#e66c27]/70 hover:bg-[#e66c27]/20 transition-all"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  <span>Disconnect</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
