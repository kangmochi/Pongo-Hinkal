import type { ReactNode } from "react";

export function CornerBrackets() {
  return (
    <>
      <span className="bracket-corner bracket-tl" aria-hidden="true" />
      <span className="bracket-corner bracket-tr" aria-hidden="true" />
      <span className="bracket-corner bracket-bl" aria-hidden="true" />
      <span className="bracket-corner bracket-br" aria-hidden="true" />
    </>
  );
}

export function CornerFrame({
  children,
  className = "",
  interactive = false,
}: {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  return (
    <div className={`bracket-box ${interactive ? "bracket-interactive" : ""} ${className}`}>
      <CornerBrackets />
      {children}
    </div>
  );
}

export function Crosshair({ className = "" }: { className?: string }) {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 11 11"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none text-[#ededfa]/65 ${className}`}
    >
      <path d="M5.5 0V11M0 5.5H11" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

export function MonoBadge({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={`bracket-box inline-flex items-center gap-2.5 border border-[#ebeafa]/12 bg-[#ebeafa]/[0.03] px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#ededf8]/80 ${className}`}
    >
      <CornerBrackets />
      <span className="h-2.5 w-[2px] bg-[#ededfa] shadow-[0_0_8px_rgba(237,237,250,0.9)]" aria-hidden="true" />
      <span>{children}</span>
      <span className="h-2.5 w-[2px] bg-[#ededfa] shadow-[0_0_8px_rgba(237,237,250,0.9)]" aria-hidden="true" />
    </span>
  );
}

export function SectionRail({
  index,
  total = "05",
  label,
}: {
  index: string;
  total?: string;
  label: string;
}) {
  return (
    <div className="border-y border-[#ebeafa]/[0.08] bg-[#01010d]/70">
      <div className="relative mx-auto flex max-w-[1200px] items-center justify-between px-4 sm:px-6 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-[#ededf8]/48">
        <Crosshair className="absolute -left-[5px] -top-[5px] hidden xl:block" />
        <Crosshair className="absolute -right-[5px] -top-[5px] hidden xl:block" />
        <span>
          [ {index} / {total} ]
        </span>
        <span>[ {label} ]</span>
      </div>
    </div>
  );
}
