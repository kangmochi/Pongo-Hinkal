"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CreateProgramModal } from "./CreateProgramModal";

export type Role = "SECURITY_LEAD" | "FINANCE" | "USER";
export type ToastKind = "ok" | "err" | "info";
export type Toast = { id: number; kind: ToastKind; text: string };
export type Session = { address: string; role: Role } | null;

export type EthProvider = {
  request: (a: { method: string; params?: unknown[] }) => Promise<unknown>;
  isMetaMask?: boolean;
  isRabby?: boolean;
  isOkxWallet?: boolean;
  isOKExWallet?: boolean;
  isCoinbaseWallet?: boolean;
  isTrust?: boolean;
  isPhantom?: boolean;
  isBinance?: boolean;
  isBraveWallet?: boolean;
  providers?: EthProvider[];
};

export type DiscoveredWallet = {
  id: string;
  name: string;
  icon?: string;
  rdns?: string;
  provider: EthProvider;
};

type EIP6963ProviderDetail = {
  info?: { uuid?: string; name?: string; icon?: string; rdns?: string };
  provider?: EthProvider;
};

type PongoCtx = {
  session: Session;
  authReady: boolean;
  demoMode: boolean;
  authOpen: boolean;
  setAuthOpen: (v: boolean) => void;
  wallets: DiscoveredWallet[];
  activeProvider: EthProvider | null;
  signInWithWallet: (wallet?: DiscoveredWallet) => Promise<void>;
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

function inferLegacyWalletName(p: EthProvider): string {
  if (p.isRabby) return "Rabby Wallet";
  if (p.isOkxWallet || p.isOKExWallet) return "OKX Wallet";
  if (p.isPhantom) return "Phantom";
  if (p.isBinance) return "Binance Wallet";
  if (p.isTrust) return "Trust Wallet";
  if (p.isCoinbaseWallet) return "Coinbase Wallet";
  if (p.isBraveWallet) return "Brave Wallet";
  if (p.isMetaMask) return "MetaMask";
  return "Browser Wallet";
}

function safeDataIcon(icon?: string): string | undefined {
  if (!icon || typeof icon !== "string") return undefined;
  const trimmed = icon.trim();
  if (!trimmed) return undefined;

  // Some extensions announce raw <svg ...> markup without a data: URI prefix.
  if (/^<svg[\s>]/i.test(trimmed)) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
  }

  // Normalize unencoded inline SVG data URIs (raw '#' hex colors truncate data URIs in browsers).
  const svgInline = trimmed.match(/^data:image\/svg\+xml(?:;charset=[^,;]+|;utf8)?,(.*)$/i);
  if (svgInline && !/;base64,/i.test(trimmed)) {
    const body = svgInline[1];
    if (body.includes("<svg") || body.includes("#")) {
      const encoded = body.includes("<svg") ? encodeURIComponent(body) : body.replace(/#/g, "%23");
      return `data:image/svg+xml;charset=utf-8,${encoded}`;
    }
    return trimmed;
  }

  if (/^data:image\/(png|jpeg|jpg|webp|gif|avif|x-icon|vnd\.microsoft\.icon|svg\+xml)[;,]/i.test(trimmed)) {
    return trimmed;
  }
  if (/^blob:/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function utf8ToHex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return "0x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function formatWalletError(err: unknown, walletName: string): string {
  const e = err as { code?: number; message?: string; shortMessage?: string } | undefined;
  const msg = e?.shortMessage || e?.message || "Unknown wallet error";
  if (e?.code === 4001 || /user rejected|user denied|rejected the request|cancelled|canceled/i.test(msg)) {
    return `Sign-in cancelled in ${walletName}.`;
  }
  if (/must has at least one account|no account|locked|unlock/i.test(msg)) {
    return `Unlock or create an account in ${walletName}, or pick another wallet.`;
  }
  return `Sign-in failed (${walletName}): ${msg}`;
}

export function PongoProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>(null);
  const [authReady, setAuthReady] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [onProgramCreated, setOnProgramCreated] = useState<(() => void) | undefined>(undefined);
  const [eip6963Wallets, setEip6963Wallets] = useState<DiscoveredWallet[]>([]);
  const [legacyWallets, setLegacyWallets] = useState<DiscoveredWallet[]>([]);
  const [activeProvider, setActiveProvider] = useState<EthProvider | null>(null);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [brokenIcons, setBrokenIcons] = useState<Record<string, boolean>>({});
  const connectSeqRef = useRef(0);

  const scanWallets = useCallback(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event("eip6963:requestProvider"));

    const eth = (window as unknown as { ethereum?: EthProvider }).ethereum;
    if (!eth) {
      setLegacyWallets([]);
      return;
    }
    const rawList = Array.isArray(eth.providers) && eth.providers.length > 0 ? eth.providers : [eth];
    const seen = new Set<string>();
    const list: DiscoveredWallet[] = [];
    rawList.forEach((p, idx) => {
      if (!p || typeof p.request !== "function") return;
      const name = inferLegacyWalletName(p);
      const key = `${name}:${idx}`;
      if (seen.has(name)) return;
      seen.add(name);
      list.push({ id: `legacy:${key}`, name, provider: p });
    });
    setLegacyWallets(list);
  }, []);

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

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onAnnounce = (ev: Event) => {
      const detail = (ev as CustomEvent<EIP6963ProviderDetail>).detail;
      const provider = detail?.provider;
      const info = detail?.info;
      if (!provider || typeof provider.request !== "function") return;
      const name = info?.name?.trim() || inferLegacyWalletName(provider);
      const rdns = info?.rdns?.trim() || undefined;
      const id = rdns || info?.uuid || `eip6963:${name.toLowerCase()}`;
      const icon = safeDataIcon(info?.icon);
      setEip6963Wallets((prev) => {
        const existsIdx = prev.findIndex((w) => w.id === id || (rdns && w.rdns === rdns) || w.name.toLowerCase() === name.toLowerCase());
        const nextEntry: DiscoveredWallet = { id, name, icon, rdns, provider };
        if (existsIdx >= 0) {
          const copy = [...prev];
          copy[existsIdx] = nextEntry;
          return copy;
        }
        return [...prev, nextEntry];
      });
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    scanWallets();
    const timer = window.setTimeout(scanWallets, 500);
    return () => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      window.clearTimeout(timer);
    };
  }, [scanWallets]);

  useEffect(() => {
    if (authOpen) {
      // Clear any stale stalled connecting state when reopening the wallet modal (e.g. Switch Wallet).
      connectSeqRef.current += 1;
      setConnectingId(null);
      scanWallets();
    } else {
      connectSeqRef.current += 1;
      setConnectingId(null);
    }
  }, [authOpen, scanWallets]);

  // Prefer EIP-6963 discovered wallets when available (prevents multi-wallet window.ethereum collisions);
  // fall back to legacy window.ethereum(.providers) when no EIP-6963 wallet announced itself.
  const wallets = eip6963Wallets.length > 0 ? eip6963Wallets : legacyWallets;

  const toast = useCallback((kind: ToastKind, text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const signInWithWallet = useCallback(
    async (selected?: DiscoveredWallet) => {
      const fallbackEth = typeof window !== "undefined" ? (window as unknown as { ethereum?: EthProvider }).ethereum : undefined;
      const target: DiscoveredWallet | null =
        selected ??
        wallets[0] ??
        (fallbackEth ? { id: "legacy:default", name: inferLegacyWalletName(fallbackEth), provider: fallbackEth } : null);

      if (!target) {
        setAuthOpen(true);
        toast("err", "No EVM wallet detected. Install MetaMask, Rabby, or Binance Wallet.");
        return;
      }

      // Clicking the currently stalled wallet cancels that attempt immediately.
      if (connectingId === target.id) {
        connectSeqRef.current += 1;
        setConnectingId(null);
        return;
      }

      const seq = ++connectSeqRef.current;
      const isCurrent = () => connectSeqRef.current === seq;

      setConnectingId(target.id);
      try {
        const eth = target.provider;

        // When switching accounts inside the already-active wallet, invite the wallet's account selector if supported.
        if (session && activeProvider && eth === activeProvider) {
          try {
            await eth.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
          } catch (permErr) {
            const pe = permErr as { code?: number; message?: string } | undefined;
            if (pe?.code === 4001 || /user rejected|user denied|cancelled|canceled/i.test(pe?.message ?? "")) {
              throw permErr;
            }
            // Ignore unsupported method errors and continue directly to eth_requestAccounts.
          }
        }
        if (!isCurrent()) return;

        const accs = (await eth.request({ method: "eth_requestAccounts" })) as string[];
        if (!isCurrent()) return;
        const address = accs?.[0];
        if (!address) throw new Error("no account");

        try {
          const chain = (await eth.request({ method: "eth_chainId" })) as string;
          if (isCurrent() && chain && chain.toLowerCase() !== "0x38") {
            toast("info", "Wallet is not on BNB Smart Chain (chain 56) - sign-in still works, payouts use chain 56");
          }
        } catch {
          // Non-blocking: some wallets restrict eth_chainId before unlock; sign-in still proceeds.
        }
        if (!isCurrent()) return;

        const nonceRes = await fetch("/api/auth/nonce", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ address }),
        });
        const nonceJson = await nonceRes.json();
        if (!isCurrent()) return;
        if (!nonceRes.ok) throw new Error(nonceJson.error ?? "nonce failed");

        let signature: string;
        try {
          signature = (await eth.request({ method: "personal_sign", params: [nonceJson.message, address] })) as string;
        } catch (signErr) {
          const se = signErr as { code?: number; message?: string } | undefined;
          if (se?.code === 4001 || /user rejected|user denied|cancelled|canceled/i.test(se?.message ?? "")) {
            throw signErr;
          }
          // Some mobile/injected providers require hex-encoded UTF-8 payloads for personal_sign.
          signature = (await eth.request({ method: "personal_sign", params: [utf8ToHex(nonceJson.message), address] })) as string;
        }
        if (!isCurrent()) return;

        const verRes = await fetch("/api/auth/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ address, nonce: nonceJson.nonce, signature }),
        });
        const verJson = await verRes.json();
        if (!isCurrent()) return;
        if (!verRes.ok) throw new Error(verJson.error ?? "verify failed");

        setActiveProvider(eth);
        setSession({ address: verJson.address, role: verJson.role });
        setAuthOpen(false);
        toast("ok", `Signed in as ${verJson.role} via ${target.name}`);
      } catch (e) {
        if (isCurrent()) {
          toast("err", formatWalletError(e, target.name));
        }
      } finally {
        if (isCurrent()) {
          setConnectingId(null);
        }
      }
    },
    [activeProvider, connectingId, session, toast, wallets],
  );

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
    setActiveProvider(null);
    toast("info", "Signed out");
  }, [toast]);

  const defaultLegacyEth = typeof window !== "undefined" ? (window as unknown as { ethereum?: EthProvider }).ethereum : undefined;

  return (
    <Ctx.Provider
      value={{
        session,
        authReady,
        demoMode,
        authOpen,
        setAuthOpen,
        wallets,
        activeProvider,
        signInWithWallet,
        demoSignIn,
        signOut,
        toast,
        createOpen,
        setCreateOpen,
        onProgramCreated,
        setOnProgramCreated,
      }}
    >
      {children}
      <CreateProgramModal />
      {authOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#040a1a]/80 backdrop-blur-md p-4" onClick={() => setAuthOpen(false)}>
          <div className="w-full max-w-[440px] rounded-[24px] border border-[#ebae7e]/26 bg-[#0a1633]/96 shadow-[0_28px_80px_-16px_rgba(2,6,18,0.95)] overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#8294a8]/20 px-5 py-4">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#ebae7e]">
                {session ? "SWITCH WALLET · PONGO" : "SIGN IN TO PONGO"}
              </p>
              <button
                type="button"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#8294a8]/25 bg-[#12244d]/70 text-xs text-[#8294a8] hover:border-[#ebae7e]/50 hover:text-[#f8f1ea] transition-colors"
                onClick={() => setAuthOpen(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <div className="p-5 grid gap-4">
              <p className="text-[13.5px] font-light leading-relaxed text-[#f8f1ea]/80">
                Choose a wallet to sign an EIP-191 one-time nonce. Your role is verified and stored server-side.
              </p>

              {wallets.length > 0 ? (
                <div className="grid gap-2">
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8294a8]">
                      Detected wallets ({wallets.length})
                    </p>
                    <button
                      type="button"
                      onClick={scanWallets}
                      className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#ebae7e] hover:underline"
                    >
                      Re-scan
                    </button>
                  </div>
                  <div className="grid gap-2 max-h-[260px] overflow-y-auto pr-0.5">
                    {wallets.map((w) => {
                      const busy = connectingId === w.id;
                      const showIcon = !!w.icon && !brokenIcons[w.id];
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => signInWithWallet(w)}
                          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-all ${
                            busy
                              ? "border-[#ebae7e]/65 bg-[#1e3d6e]/65"
                              : "border-[#8294a8]/25 bg-[#0d1c3d]/70 hover:border-[#ebae7e]/60 hover:bg-[#1e3d6e]/45"
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            {showIcon ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={w.icon}
                                alt=""
                                onError={() => setBrokenIcons((b) => ({ ...b, [w.id]: true }))}
                                className="h-6 w-6 rounded-md object-contain shrink-0"
                              />
                            ) : (
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#ebae7e]/40 bg-[#060e24] font-mono text-[11px] font-medium text-[#ebae7e] shrink-0">
                                {w.name.slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            <span className="text-[14px] font-medium text-[#f8f1ea] truncate">{w.name}</span>
                          </span>
                          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#ebae7e] shrink-0">
                            {busy ? "CANCEL" : "CONNECT →"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {eip6963Wallets.length > 0 && defaultLegacyEth && (
                    <button
                      type="button"
                      onClick={() =>
                        signInWithWallet({
                          id: "legacy:default",
                          name: inferLegacyWalletName(defaultLegacyEth),
                          provider: defaultLegacyEth,
                        })
                      }
                      className="mt-1 text-center font-mono text-[10px] uppercase tracking-[0.12em] text-[#8294a8] hover:text-[#ebae7e] transition-colors"
                    >
                      Or use default browser provider (window.ethereum)
                    </button>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-[#8294a8]/25 bg-[#0d1c3d]/60 p-4 grid gap-3">
                  <p className="text-[13px] font-light leading-relaxed text-[#f8f1ea]/80">
                    No EVM browser wallet detected yet. Unlock or install MetaMask, Rabby, Trust Wallet, or Binance Wallet, then re-scan.
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    <button type="button" className="kbtn kbtn-solid kbtn-sm" onClick={scanWallets}>
                      RE-SCAN WALLETS
                    </button>
                  </div>
                </div>
              )}

              {demoMode && (
                <div className="rounded-2xl border border-dashed border-[#ebae7e]/45 bg-[#ebae7e]/[0.06] p-4 grid gap-2.5">
                  <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[#ebae7e]">
                    Demo mode is ON on this server (PONGO_DEMO_MODE=1)
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    <button className="kbtn kbtn-sm" onClick={() => demoSignIn("SECURITY_LEAD")}>DEMO: SECURITY LEAD</button>
                    <button className="kbtn kbtn-sm" onClick={() => demoSignIn("FINANCE")}>DEMO: FINANCE</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <div className="fixed bottom-4 right-4 z-[80] flex flex-col gap-2 max-w-[340px]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-2xl bg-[#0a1633]/96 backdrop-blur-xl px-4 py-2.5 font-mono text-[11px] border shadow-2xl ${
              t.kind === "err"
                ? "border-[#e66c27]/70 text-[#ff9e66]"
                : t.kind === "ok"
                  ? "border-[#6ee7b7]/55 text-[#6ee7b7]"
                  : "border-[#ebae7e]/55 text-[#ebae7e]"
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
