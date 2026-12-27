import { CornerBrackets, Crosshair, MonoBadge } from "./HudPrimitives";

const PILLARS = [
  {
    code: "01",
    title: "Triage & Embargo",
    body: "Security lead validates PoCs, locks final severity, sets Finder/Triager splits, and holds releaseAt in an app-layer embargo queue until the patch ships.",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#9eb7f8]" fill="none">
        <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3Z" stroke="currentColor" strokeWidth="1.4" />
        <path d="M12 8v4l2.5 1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    code: "02",
    title: "Private Send Batch",
    body: "Finance triggers Mode A (depositAndWithdraw) to pay multiple researchers to fresh public BNB addresses with zero treasury link and live scheduleId polling.",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#ffd86b]" fill="none">
        <rect x="3" y="5" width="7" height="5" stroke="currentColor" strokeWidth="1.4" />
        <rect x="14" y="5" width="7" height="5" stroke="currentColor" strokeWidth="1.4" />
        <rect x="14" y="14" width="7" height="5" stroke="currentColor" strokeWidth="1.4" />
        <path d="M10 7.5h4M6.5 10v6.5H14" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    ),
  },
  {
    code: "03",
    title: "Shielded & Auditable",
    body: "Researchers choosing Mode B receive directly into their Hinkal shielded balance (transfer / depositForOther). Auditors verify read-only via viewing keys.",
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#00ffd5]" fill="none">
        <circle cx="9" cy="12" r="4" stroke="currentColor" strokeWidth="1.4" />
        <path d="M13 12h8M18 12v3M21 12v2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    ),
  },
];

export function PrivacyEngineStage() {
  return (
    <section id="engine" className="relative overflow-hidden">
      {/* Arched glowing particle wireframe header (inspired by blackalgo #engine) */}
      <div className="relative mx-auto max-w-[1200px] border-x border-[#ebeafa]/[0.08] px-4 sm:px-8 pt-16 pb-14 text-center">
        {/* Background glowing torus/arch SVG */}
        <svg
          viewBox="0 0 1100 420"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 mx-auto h-[380px] w-full max-w-[1040px] opacity-85"
        >
          <defs>
            <radialGradient id="archHalo" cx="50%" cy="28%" r="52%">
              <stop offset="0%" stopColor="rgba(158,183,248,0.22)" />
              <stop offset="55%" stopColor="rgba(133,127,255,0.06)" />
              <stop offset="100%" stopColor="rgba(1,1,13,0)" />
            </radialGradient>
            <linearGradient id="archFade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(208,206,253,0.45)" />
              <stop offset="68%" stopColor="rgba(158,183,248,0.16)" />
              <stop offset="100%" stopColor="rgba(1,1,13,0)" />
            </linearGradient>
          </defs>
          <rect width="1100" height="420" fill="url(#archHalo)" />
          {/* Concentric mesh arches */}
          {[0, 14, 28, 42, 56].map((offset, idx) => (
            <path
              key={offset}
              d={`M ${190 + offset} 410 C ${190 + offset} ${90 + offset * 0.7}, ${910 - offset} ${90 + offset * 0.7}, ${910 - offset} 410`}
              stroke="url(#archFade)"
              strokeWidth={idx === 0 ? "1.2" : "0.7"}
              strokeDasharray={idx % 2 === 1 ? "2 6" : undefined}
              opacity={0.75 - idx * 0.11}
            />
          ))}
          {/* Horizontal crosshair rail */}
          <line x1="90" y1="112" x2="1010" y2="112" stroke="rgba(235,234,250,0.08)" strokeWidth="1" />
          {/* Diagonal tick marks */}
          <path d="M275 132 L292 148 M275 164 L292 148" stroke="rgba(237,237,250,0.45)" strokeWidth="1.2" />
          <path d="M825 132 L808 148 M825 164 L808 148" stroke="rgba(237,237,250,0.45)" strokeWidth="1.2" />
        </svg>

        {/* Centered glowing CPU/Shield reticle */}
        <div className="relative z-10 mx-auto mb-8 flex h-[68px] w-[68px] items-center justify-center border border-[#d0cefd]/35 bg-[#060618]/90 shadow-[0_0_38px_rgba(158,183,248,0.28)]">
          <CornerBrackets />
          <svg viewBox="0 0 32 32" className="h-8 w-8 text-[#ededfa]" fill="none">
            <rect x="8" y="8" width="16" height="16" stroke="currentColor" strokeWidth="1.3" fill="rgba(158,183,248,0.1)" />
            <path d="M16 12v8M12 16h8" stroke="#00FFD5" strokeWidth="1.5" />
            <path d="M12 4v4M16 4v4M20 4v4M12 24v4M16 24v4M20 24v4M4 12h4M4 16h4M4 20h4M24 12h4M24 16h4M24 20h4" stroke="currentColor" strokeWidth="1.1" opacity="0.6" />
          </svg>
        </div>

        {/* Copy stack */}
        <div className="relative z-10 mx-auto max-w-[680px]">
          <MonoBadge>NEXT-GEN PRIVACY ENGINE</MonoBadge>
          <h2 className="mt-5 text-4xl sm:text-[52px] font-medium leading-[1.06] tracking-[-0.02em] text-hero-grad">
            <span className="text-ai-grad">Zero-trail</span> payouts,
            <br />
            perfected.
          </h2>
          <p className="mt-5 text-[15px] sm:text-[16px] font-light leading-relaxed text-[#ededf8]/62">
            <span className="font-normal text-[#ededf8]">Protect both protocol and white-hat.</span>{" "}
            Pongo runs the familiar Web3 bug bounty workflow while executing settlements through{" "}
            <span className="font-normal text-[#ededf8]">Hinkal Protocol on BNB Mainnet</span> — severing the on-chain link without sacrificing auditability.
          </p>

          {/* 3 inline capability pills */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 font-mono text-[11px] text-[#ededf8]/75">
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#9eb7f8]" />
              Zero treasury-to-researcher link
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#f3ba2f]" />
              Wallet-signed RBAC + embargo
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#00ffd5]" />
              Read-only viewing keys
            </span>
          </div>
        </div>
      </div>

      {/* 3-Column Feature Grid with + crosshairs */}
      <div className="border-t border-[#ebeafa]/[0.08]">
        <div className="relative mx-auto grid max-w-[1200px] grid-cols-1 md:grid-cols-3 border-x border-[#ebeafa]/[0.08]">
          {PILLARS.map((p, idx) => (
            <div
              key={p.code}
              className={`relative p-6 sm:p-8 ${idx < 2 ? "border-b md:border-b-0 md:border-r border-[#ebeafa]/[0.08]" : ""}`}
            >
              <Crosshair className="absolute -left-[5px] -top-[5px]" />
              <Crosshair className="absolute -right-[5px] -top-[5px]" />
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center border border-[#ebeafa]/12 bg-[#ebeafa]/[0.03]">
                  {p.icon}
                </div>
                <span className="font-mono text-[10px] tracking-[0.14em] text-[#ededf8]/40">[ {p.code} ]</span>
              </div>
              <h3 className="text-lg font-medium text-[#ededf8]">{p.title}</h3>
              <p className="mt-2 text-[14px] font-light leading-relaxed text-[#ededf8]/62">{p.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
