"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { CreateProgramModal } from "./CreateProgramModal";

export type Role = "SECURITY_LEAD" | "FINANCE" | "USER";
export type ToastKind = "ok" | "err" | "info";
export type Toast = { id: number; kind: ToastKind; text: string };
export type Session = { address: string; role: Role } | null;

type PongoCtx = {
  session: Session;
  authReady: boolean;
  demoMode: boolean;
  authOpen: boolean;
  setAuthOpen: (v: boolean) => void;
  signInWithWallet: () => Promise<void>;
  demoSignIn: (role: "SECURITY_LEAD" | "FINANCE") => Promise<void>;
  signOut: () => Promise<void>;
  toast: (kind: ToastKind, text: string) => void;
  createOpen: boolean;
  setCreateOpen: (v: boolean) => void;
  onProgramCreated?: () => void;
  setOnProgramCreated: (fn?: () => void) => void;
};

const Ctx = createContext<PongoCtx | null>(null);

export function usePongo(): PongoCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePongo must be used inside PongoProvider");
  return v;
}

type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };

export function PongoProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>(null);
  const [authReady, setAuthReady] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [onProgramCreated, setOnProgramCreated] = useState<(() => void) | undefined>(undefined);

  useEffect(() => {
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((j) => setSession(j?.address ? { address: j.address, role: j.role } : null))
      .catch(() => setSession(null))
      .finally(() => setAuthReady(true));
    fetch("/api/health")
      .then((r) => r.json())
      .then((j) => setDemoMode(!!j.demoMode))
      .catch(() => setDemoMode(false));
  }, []);

  const toast = useCallback((kind: ToastKind, text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const signInWithWallet = useCallback(async () => {
    const eth = (window as unknown as { ethereum?: Eth }).ethereum;
    if (!eth) {
      setAuthOpen(true);
      return;
    }
    try {
      const accs = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      const address = accs?.[0];
      if (!address) throw new Error("no account");
      const chain = (await eth.request({ method: "eth_chainId" })) as string;
      if (chain !== "0x38") toast("info", "Wallet is not on BNB Smart Chain (chain 56) — sign-in still works, payouts use chain 56");
      const nonceRes = await fetch("/api/auth/nonce", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) });
      const nonceJson = await nonceRes.json();
      if (!nonceRes.ok) throw new Error(nonceJson.error ?? "nonce failed");
      const signature = (await eth.request({ method: "personal_sign", params: [nonceJson.message, address] })) as string;
      const verRes = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address, nonce: nonceJson.nonce, signature }),
      });
      const verJson = await verRes.json();
      if (!verRes.ok) throw new Error(verJson.error ?? "verify failed");
      setSession({ address: verJson.address, role: verJson.role });
      setAuthOpen(false);
      toast("ok", `Signed in as ${verJson.role}`);
    } catch (e) {
      toast("err", `Sign-in failed: ${(e as Error).message}`);
    }
  }, [toast]);

  const demoSignIn = useCallback(
    async (role: "SECURITY_LEAD" | "FINANCE") => {
      try {
        const res = await fetch("/api/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role }) });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error ?? "demo sign-in failed");
        setSession({ address: j.address, role: j.role });
        setAuthOpen(false);
        toast("ok", `Demo session: ${j.role}`);
      } catch (e) {
        toast("err", (e as Error).message);
      }
    },
    [toast],
  );

  const signOut = useCallback(async () => {
    await fetch("/api/auth/session", { method: "DELETE" }).catch(() => {});
    setSession(null);
    toast("info", "Signed out");
  }, [toast]);

  return (
    <Ctx.Provider
      value={{ session, authReady, demoMode, authOpen, setAuthOpen, signInWithWallet, demoSignIn, signOut, toast, createOpen, setCreateOpen, onProgramCreated, setOnProgramCreated }}
    >
      {children}
      <CreateProgramModal />
      {authOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-3" onClick={() => setAuthOpen(false)}>
          <div className="zcard w-full max-w-[420px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b-[2.5px] border-ink px-4 py-3 bg-lime">
              <p className="font-display text-lg">SIGN IN TO PONGO</p>
              <button className="zbtn zbtn-sm px-2!" onClick={() => setAuthOpen(false)} aria-label="Close">✕</button>
            </div>
            <div className="p-4 grid gap-3">
              <p className="text-[13px] leading-snug">
                Sign in with your wallet: the server verifies an EIP-191 signature over a one-time nonce and stores your role server-side.
                Roles are never chosen by the browser.
              </p>
              <button className="zbtn zbtn-lime" onClick={signInWithWallet}>CONNECT WALLET &amp; SIGN MESSAGE</button>
              {demoMode && (
                <div className="border-2 border-dashed border-ink rounded-lg p-3 bg-butter/40 grid gap-2">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wide">Demo mode is ON on this server (PONGO_DEMO_MODE=1)</p>
                  <div className="flex gap-2 flex-wrap">
                    <button className="zbtn zbtn-sm" onClick={() => demoSignIn("SECURITY_LEAD")}>DEMO: SECURITY LEAD</button>
                    <button className="zbtn zbtn-sm" onClick={() => demoSignIn("FINANCE")}>DEMO: FINANCE</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-[320px]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`zcard shadow-hard-sm! px-3 py-2 text-xs font-bold ${
              t.kind === "err" ? "bg-coral!" : t.kind === "ok" ? "bg-lime!" : "bg-butter!"
            }`}
          >
            {t.kind === "err" ? "✕ " : t.kind === "ok" ? "✓ " : "i "}
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
