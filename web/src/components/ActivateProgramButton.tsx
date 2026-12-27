"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { usePongo } from "./PongoProvider";
import { apiCall } from "./ui";
import { CornerBrackets } from "./HudPrimitives";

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
    <div className="bracket-box hud-card border-[#f3ba2f]/35 p-4 mt-5">
      <CornerBrackets />
      <p className="font-mono text-xs font-medium uppercase tracking-[0.12em] text-[#ffd86b]">ACTIVATE PROGRAM</p>
      <p className="text-[13px] font-light mt-1.5 leading-relaxed text-[#ededf8]/70">
        This program is <b className="font-medium text-[#ededf8]">PENDING_FUNDING</b>. Shield the bounty pool into your Hinkal private balance, then activate with the funding tx hash
        (required on mainnet; optional in mock mode).
      </p>
      <div className="flex flex-wrap gap-2 mt-3">
        <input
          className="hinput font-mono text-[11px] max-w-[420px] py-1.5!"
          value={tx}
          onChange={(e) => setTx(e.target.value)}
          placeholder="funding tx hash 0x… (optional in mock)"
        />
        <button className="hbtn hbtn-teal hbtn-sm" disabled={busy} onClick={activate}>
          {busy ? "ACTIVATING…" : "ACTIVATE →"}
        </button>
      </div>
    </div>
  );
}
