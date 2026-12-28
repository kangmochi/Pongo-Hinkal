"use client";

import { usePongo } from "./PongoProvider";

export function CreateProgramCta({ className = "", label = "+ CREATE PROGRAM" }: { className?: string; label?: string }) {
  const { setCreateOpen } = usePongo();
  return (
    <button className={`kbtn kbtn-solid kbtn-sm ${className}`} onClick={() => setCreateOpen(true)}>
      {label}
    </button>
  );
}
