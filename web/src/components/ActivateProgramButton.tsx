"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { usePongo } from "./PongoProvider";
import { apiCall } from "./ui";

export function ActivateProgramButton({ programId, ownerWallet }: { programId: string; ownerWallet: string }) {
  const { session, toast } = usePongo();
  const router = useRouter();
  const [tx, setTx] = useState("");
  const [busy, setBusy] = useState(false);

  if (!session || session.address.toLowerCase() !== ownerWallet.toLowerCase()) return null;

  const activate = async () => {
    setBusy(true);
    try {
      const body = tx.trim() ? { fundingTxHash: tx.trim() } : {};
      await apiCall(`/api/programs/${programId}/activate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      toast("ok", "Program activated");
      router.refresh();
    } catch (e) {
      toast("err", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="zcard p-4 mt-5 bg-butter/50">
      <p className="font-display text-lg">ACTIVATE PROGRAM</p>
      <p className="text-[13px] mt-1 leading-snug">
        This program is <b>PENDING_FUNDING</b>. Shield the bounty pool into your Hinkal private balance, then activate with the funding tx hash
        (required on mainnet; optional in mock mode).
      </p>
      <div className="flex flex-wrap gap-2 mt-2">
        <input className="zinput font-mono text-[11px] max-w-[420px] py-1.5!" value={tx} onChange={(e) => setTx(e.target.value)} placeholder="funding tx hash 0x… (optional in mock)" />
        <button className="zbtn zbtn-lime zbtn-sm" disabled={busy} onClick={activate}>{busy ? "ACTIVATING…" : "ACTIVATE →"}</button>
      </div>
    </div>
  );
}
