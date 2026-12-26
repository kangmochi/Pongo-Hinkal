"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePongo } from "./PongoProvider";
import { apiCall } from "./ui";

const USDT = "0x55d398326f99059fF775485246999027B3197955";

/** "5000" / "5000.5" → wei string (18 decimals) without floats. */
function toUnits(human: string, decimals = 18): string {
  const [w, f = ""] = human.trim().split(".");
  if (!/^[0-9]+$/.test(w || "0") || !/^[0-9]*$/.test(f)) return "";
  const frac = (f + "0".repeat(decimals)).slice(0, decimals);
  return (BigInt(w || "0") * 10n ** BigInt(decimals) + BigInt(frac || "0")).toString();
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

export function CreateProgramModal() {
  const { createOpen, setCreateOpen, address, toast, onProgramCreated } = usePongo();
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [owner, setOwner] = useState("");
  const [scope, setScope] = useState("");
  const [tiers, setTiers] = useState({ CRITICAL: "5000", HIGH: "2000", MEDIUM: "500", LOW: "100" });
  const [budget, setBudget] = useState("25000");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!createOpen) return;
    setErr(null);
    if (address && !owner) setOwner(address);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setCreateOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createOpen]);

  if (!createOpen) return null;

  const submit = async () => {
    setErr(null);
    const scopeItems = scope
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [n, a] = l.split("|").map((x) => x?.trim());
        return /^0x[a-fA-F0-9]{40}$/.test(a ?? "") ? { name: n, address: a } : { name: n || l };
      });
    if (scopeItems.length === 0) return setErr("Scope needs at least 1 line (format: Name | 0xAddress optional)");
    const body = {
      name: name.trim(),
      slug: slug.trim(),
      ownerWallet: owner.trim(),
      scope: scopeItems,
      rewardTiers: {
        CRITICAL: toUnits(tiers.CRITICAL),
        HIGH: toUnits(tiers.HIGH),
        MEDIUM: toUnits(tiers.MEDIUM),
        LOW: toUnits(tiers.LOW),
      },
      allocatedBudget: toUnits(budget),
      tokenAddress: USDT,
    };
    if (!body.ownerWallet) return setErr("Owner wallet is required (or click Connect Wallet first)");
    if (!body.allocatedBudget || Object.values(body.rewardTiers).some((v) => !v)) return setErr("Invalid tier/budget amount");
    setBusy(true);
    try {
      await apiCall("/api/programs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      toast("ok", `Program "${body.name}" created`);
      setCreateOpen(false);
      setName("");
      setSlug("");
      setSlugTouched(false);
      setScope("");
      onProgramCreated?.();
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-ink/40 p-3 overflow-y-auto" onClick={() => setCreateOpen(false)}>
      <div className="zcard w-full max-w-[560px] my-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b-[2.5px] border-ink px-4 py-3 bg-butter">
          <p className="font-display text-lg">+ CREATE BOUNTY PROGRAM</p>
          <button className="zbtn zbtn-sm px-2!" onClick={() => setCreateOpen(false)} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="p-4 grid gap-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <label>
              <span className="zlabel">Program name</span>
              <input
                className="zinput"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!slugTouched) setSlug(slugify(e.target.value));
                }}
                placeholder="CoinSwap DEX"
              />
            </label>
            <label>
              <span className="zlabel">Slug</span>
              <input
                className="zinput font-mono text-[13px]"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                placeholder="coinswap-dex"
              />
            </label>
          </div>
          <label>
            <span className="zlabel">Owner wallet (treasury)</span>
            <input className="zinput font-mono text-[13px]" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="0x…" />
          </label>
          <label>
            <span className="zlabel">Scope — one line per target: Name | 0xAddress (optional)</span>
            <textarea className="zinput min-h-[74px] font-mono text-[12px]" value={scope} onChange={(e) => setScope(e.target.value)} placeholder={"Swap Router | 0x…\nVault | 0x…"} />
          </label>
          <div>
            <span className="zlabel">Reward tiers (USDT)</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const).map((s) => (
                <label key={s}>
                  <span className={`pill mb-1 ${s === "CRITICAL" ? "pill-critical" : s === "HIGH" ? "pill-high" : s === "MEDIUM" ? "pill-medium" : "pill-low"}`}>{s}</span>
                  <input className="zinput font-mono text-[13px]" value={tiers[s]} onChange={(e) => setTiers({ ...tiers, [s]: e.target.value })} inputMode="decimal" />
                </label>
              ))}
            </div>
          </div>
          <label>
            <span className="zlabel">Allocated budget (USDT)</span>
            <input className="zinput font-mono text-[13px]" value={budget} onChange={(e) => setBudget(e.target.value)} inputMode="decimal" />
          </label>
          {err && <p className="text-sm font-bold text-coral border-2 border-ink rounded-md px-2 py-1 bg-coral/20">✕ {err}</p>}
          <div className="flex gap-2 justify-end pt-1">
            <button className="zbtn" onClick={() => setCreateOpen(false)}>
              CANCEL
            </button>
            <button className="zbtn zbtn-lime" disabled={busy} onClick={submit}>
              {busy ? "CREATING…" : "CREATE PROGRAM"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
