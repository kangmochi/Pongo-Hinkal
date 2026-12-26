"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { CreateProgramModal } from "./CreateProgramModal";

export type Role = "SECURITY_LEAD" | "FINANCE";
export type ToastKind = "ok" | "err" | "info";
export type Toast = { id: number; kind: ToastKind; text: string };

const DEMO_ADDRESS = "0xDeM0aDdRe5500000000000000000000000000001";

type PongoCtx = {
  address: string | null;
  demoWallet: boolean;
  role: Role;
  setRole: (r: Role) => void;
  connect: () => Promise<void>;
  disconnect: () => void;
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

export function PongoProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [demoWallet, setDemoWallet] = useState(false);
  const [role, setRoleState] = useState<Role>("FINANCE");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [onProgramCreated, setOnProgramCreated] = useState<(() => void) | undefined>(undefined);

  useEffect(() => {
    try {
      const a = localStorage.getItem("pongo_address");
      if (a) setAddress(a);
      const r = localStorage.getItem("pongo_role") as Role | null;
      if (r === "SECURITY_LEAD" || r === "FINANCE") setRoleState(r);
    } catch {}
  }, []);

  const toast = useCallback((kind: ToastKind, text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const setRole = useCallback((r: Role) => {
    setRoleState(r);
    try {
      localStorage.setItem("pongo_role", r);
    } catch {}
  }, []);

  const connect = useCallback(async () => {
    const eth = (window as unknown as { ethereum?: { request: (a: { method: string }) => Promise<unknown> } }).ethereum;
    if (!eth) {
      setAddress(DEMO_ADDRESS);
      setDemoWallet(true);
      toast("info", "No EVM wallet detected — using a demo address");
      return;
    }
    try {
      const accs = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      if (!accs?.[0]) throw new Error("empty accounts");
      setAddress(accs[0]);
      setDemoWallet(false);
      try {
        localStorage.setItem("pongo_address", accs[0]);
      } catch {}
      const chain = (await eth.request({ method: "eth_chainId" })) as string;
      if (chain !== "0x38") toast("info", "Wallet is not on BNB Smart Chain (chain 56) — check your network");
      else toast("ok", "Wallet connected on BNB Smart Chain");
    } catch {
      toast("err", "Wallet connection cancelled");
    }
  }, [toast]);

  const disconnect = useCallback(() => {
    setAddress(null);
    setDemoWallet(false);
    try {
      localStorage.removeItem("pongo_address");
    } catch {}
  }, []);

  return (
    <Ctx.Provider
      value={{
        address,
        demoWallet,
        role,
        setRole,
        connect,
        disconnect,
        toast,
        createOpen,
        setCreateOpen,
        onProgramCreated,
        setOnProgramCreated,
      }}
    >
      {children}
      <CreateProgramModal />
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
