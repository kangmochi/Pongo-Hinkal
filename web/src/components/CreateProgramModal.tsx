"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePongo } from "./PongoProvider";
import { apiCall } from "./ui";
import { parseUnitsStrict } from "@/lib/money";
import { CornerBrackets } from "./HudPrimitives";

const USDT = "0x55d398326f99059fF775485246999027B3197955";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

export function CreateProgramModal() {
  const { createOpen, setCreateOpen, session, setAuthOpen, toast, onProgramCreated } = usePongo();
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [scope, setScope] = useState("");
  const [tiers, setTiers] = useState({ CRITICAL: "5000", HIGH: "2000", MEDIUM: "500", LOW: "100" });
  const [budget, setBudget] = useState("25000");
  const [fundingTx, setFundingTx] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!createOpen) return;
    setErr(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setCreateOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [createOpen, setCreateOpen]);

  if (!createOpen) return null;

  const submit = async () => {
    setErr(null);
    if (!session) {
      setCreateOpen(false);
      setAuthOpen(true);
      return;
    }
    const scopeItems = scope
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [n, a] = l.split("|").map((x) => x?.trim());
        return /^0x[a-fA-F0-9]{40}$/.test(a ?? "") ? { name: n, address: a } : { name: n || l };
      });
    if (scopeItems.length === 0) return setErr("Scope needs at least 1 line (format: Name | 0xAddress optional)");
    const tierWei: Record<string, string | null> = {};
    for (const s of ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const) {
      tierWei[s] = parseUnitsStrict(tiers[s], 18);
      if (!tierWei[s]) return setErr(`Invalid ${s} reward: use a positive decimal with at most 18 fraction digits`);
    }
    const budgetWei = parseUnitsStrict(budget, 18);
    if (!budgetWei) return setErr("Invalid budget: use a positive decimal with at most 18 fraction digits");
    if (fundingTx && !/^0x[a-fA-F0-9]{64}$/.test(fundingTx)) return setErr("Funding tx hash must be 0x + 64 hex chars");

    setBusy(true);
    try {
      const body = {
        name: name.trim(),
        slug: slug.trim(),
        scope: scopeItems,
        rewardTiers: tierWei,
        allocatedBudget: budgetWei,
        tokenAddress: USDT,
      };
      const res = await apiCall<{ program: { id: string } }>("/api/programs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (fundingTx) {
        await apiCall(`/api/programs/${res.program.id}/activate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fundingTxHash: fundingTx }) });
        toast("ok", `Program "${body.name}" created & activated`);
      } else {
        toast("ok", `Program "${body.name}" created — activate it from its page`);
      }
      setCreateOpen(false);
      setName("");
      setSlug("");
      setSlugTouched(false);
      setScope("");
      setFundingTx("");
      onProgramCreated?.();
      router.push(`/programs/${res.program.id}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-[#01010d]/80 backdrop-blur-md p-3 overflow-y-auto" onClick={() => setCreateOpen(false)}>
      <div className="bracket-box hud-glass w-full max-w-[580px] my-6" onClick={(e) => e.stopPropagation()}>
        <CornerBrackets />
        <div className="flex items-center justify-between border-b border-[#ebeafa]/12 px-5 py-3.5">
          <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#ffd86b]">+ CREATE BOUNTY PROGRAM</p>
          <button className="hbtn hbtn-sm px-2.5!" onClick={() => setCreateOpen(false)} aria-label="Close">✕</button>
        </div>
        <div className="p-5 grid gap-3.5">
          <p className="font-mono text-[11px] text-[#ededf8]/58">
            owner (your signed wallet): <span className="text-[#ededf8]">{session?.address ?? "—"}</span>
          </p>
          <div className="grid sm:grid-cols-2 gap-3">
            <label>
              <span className="hlabel">Program name</span>
              <input className="hinput" value={name} onChange={(e) => { setName(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} placeholder="CoinSwap DEX" />
            </label>
            <label>
              <span className="hlabel">Slug</span>
              <input className="hinput font-mono text-[13px]" value={slug} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value); }} placeholder="coinswap-dex" />
            </label>
          </div>
          <label>
            <span className="hlabel">Scope — one line per target: Name | 0xAddress (optional)</span>
            <textarea className="hinput min-h-[76px] font-mono text-[12px]" value={scope} onChange={(e) => setScope(e.target.value)} placeholder={"Swap Router | 0x…\nVault | 0x…"} />
          </label>
          <div>
            <span className="hlabel">Reward tiers (USDT, max 18 decimals)</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const).map((s) => (
                <label key={s}>
                  <span className={`pill mb-1.5 ${s === "CRITICAL" ? "pill-critical" : s === "HIGH" ? "pill-high" : s === "MEDIUM" ? "pill-medium" : "pill-low"}`}>{s}</span>
                  <input className="hinput font-mono text-[13px]" value={tiers[s]} onChange={(e) => setTiers({ ...tiers, [s]: e.target.value })} inputMode="decimal" />
                </label>
              ))}
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <label>
              <span className="hlabel">Allocated budget (USDT)</span>
              <input className="hinput font-mono text-[13px]" value={budget} onChange={(e) => setBudget(e.target.value)} inputMode="decimal" />
            </label>
            <label>
              <span className="hlabel">Funding tx hash (optional; required on mainnet)</span>
              <input className="hinput font-mono text-[11px]" value={fundingTx} onChange={(e) => setFundingTx(e.target.value)} placeholder="0x…" />
            </label>
          </div>
          <p className="text-[12px] font-light text-[#ededf8]/58 leading-snug">
            New programs start as <b className="font-medium text-[#ededf8]">PENDING_FUNDING</b>. Activate the program (with the shield tx hash on mainnet) before accepting reports.
          </p>
          {err && <p className="font-mono text-xs border border-[#ff2e58]/50 bg-[#ff2e58]/10 px-3 py-2 text-[#ff8aa1]">✕ {err}</p>}
          <div className="flex gap-2 justify-end pt-1">
            <button className="hbtn" onClick={() => setCreateOpen(false)}>CANCEL</button>
            <button className="hbtn hbtn-bnb" disabled={busy} onClick={submit}>{busy ? "CREATING…" : "CREATE PROGRAM"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
