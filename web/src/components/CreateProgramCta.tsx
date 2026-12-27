"use client";

import { usePongo } from "./PongoProvider";

export function CreateProgramCta({ className = "", label = "+ CREATE PROGRAM" }: { className?: string; label?: string }) {
  const { setCreateOpen } = usePongo();
  return (
    <button className={`hbtn hbtn-bnb ${className}`} onClick={() => setCreateOpen(true)}>
      {label}
    </button>
  );
}
