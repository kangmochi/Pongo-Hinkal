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
    <div className="glass p-5 mt-6 border-[#ebae7e]/40!">
      <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#ebae7e]">ACTIVATE PROGRAM</p>
      <p className="text-[13.5px] font-light mt-1.5 leading-relaxed text-[#f8f1ea]/80">
        This program is <b className="font-medium text-[#f8f1ea]">PENDING_FUNDING</b>. Shield the bounty pool into your Hinkal private balance, then activate with the funding tx hash
        (required on mainnet; optional in mock mode).
      </p>
      <div className="flex flex-wrap gap-2.5 mt-3.5">
        <input
          className="kinput font-mono text-[11px] max-w-[420px] py-2!"
          value={tx}
          onChange={(e) => setTx(e.target.value)}
          placeholder="funding tx hash 0x… (optional in mock)"
        />
        <button className="kbtn kbtn-solid kbtn-sm" disabled={busy} onClick={activate}>
          {busy ? "ACTIVATING…" : "ACTIVATE →"}
        </button>
      </div>
    </div>
  );
}
