import { CornerBrackets, Crosshair, MonoBadge } from "./HudPrimitives";

export function BtcLogo({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-label="Bitcoin logo">
      <defs>
        <linearGradient id="btcGrad" x1="20" y1="2" x2="20" y2="38" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFB375" />
          <stop offset="1" stopColor="#FF7A26" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="17" stroke="url(#btcGrad)" strokeWidth="1.2" fill="rgba(255,149,77,0.08)" />
      <path
        d="M24.2 17.8c.5-1.9-1.1-2.9-3.1-3.6l.6-2.5-1.5-.4-.6 2.4c-.4-.1-.8-.2-1.2-.3l.6-2.4-1.5-.4-.6 2.5c-.3-.1-.7-.2-1-.2l-2.1-.5-.4 1.6s1.1.3 1.1.3c.6.2.7.6.7.9l-.7 2.9c.1 0 .1 0 .2.1h-.2l-1 4.1c-.1.2-.3.5-.8.4 0 0-1.1-.3-1.1-.3l-.7 1.7 2 .5c.4.1.7.2 1.1.3l-.6 2.5 1.5.4.6-2.5c.4.1.8.2 1.2.3l-.6 2.5 1.5.4.6-2.5c2.6.5 4.5.3 5.3-2 .6-1.9 0-3-1.4-3.7 1-.2 1.7-.9 1.9-2.2Zm-3.4 4.8c-.5 1.9-3.6.9-4.6.6l.8-3.3c1 .3 4.3.7 3.8 2.7Zm.5-4.8c-.4 1.7-3.1.8-3.9.6l.7-3c.9.2 3.6.6 3.2 2.4Z"
        fill="url(#btcGrad)"
      />
    </svg>
  );
}

export function BnbLogo({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-label="BNB Chain logo">
      <defs>
        <linearGradient id="bnbGrad" x1="20" y1="2" x2="20" y2="38" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFE17D" />
          <stop offset="1" stopColor="#F3BA2F" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="17" stroke="url(#bnbGrad)" strokeWidth="1.2" fill="rgba(243,186,47,0.09)" />
      <path
        d="M20 10.6l3.4 3.4-1.7 1.7-1.7-1.7-1.7 1.7-1.7-1.7L20 10.6Zm-6 6l1.7 1.7-1.7 1.7-1.7-1.7 1.7-1.7Zm12 0l1.7 1.7-1.7 1.7-1.7-1.7 1.7-1.7Zm-6 1.7l1.7 1.7-1.7 1.7-1.7-1.7 1.7-1.7Zm-3.4 4.3l1.7-1.7 1.7 1.7 1.7-1.7 1.7 1.7L20 29.4l-3.4-3.4Z"
        fill="url(#bnbGrad)"
      />
      <path
        d="M15.4 18.3L20 13.7l4.6 4.6 1.8-1.8L20 10.1l-6.4 6.4 1.8 1.8Zm-3.5 1.7l1.8-1.8 1.8 1.8-1.8 1.8-1.8-1.8Zm3.5 1.7L20 26.3l4.6-4.6 1.8 1.8L20 29.9l-6.4-6.4 1.8-1.8Zm9.1-1.7l1.8-1.8 1.8 1.8-1.8 1.8-1.8-1.8Zm-2.7 0L20 18.2 18.2 20 20 21.8l1.8-1.8Z"
        fill="url(#bnbGrad)"
      />
    </svg>
  );
}

const QUADRANTS = [
  { label: "PRIVATE BALANCE", sub: "SHIELDED POOL" },
  { label: "BATCH ROUTING", sub: "MODE A · RELAYER" },
  { label: "APP EMBARGO", sub: "PATCH WINDOW" },
  { label: "VIEWING KEY", sub: "READ-ONLY AUDIT" },
];

export function HeroCircuitDiagram() {
  return (
    <div className="relative mx-auto w-full max-w-[1060px] pt-6 pb-8">
      {/* Top status badge */}
      <div className="mb-8 flex justify-center">
        <MonoBadge>CONFIDENTIAL PAYOUTS · BNB MAINNET 56</MonoBadge>
      </div>

      {/* Main 3-node PCB stage */}
      <div className="relative grid grid-cols-1 lg:grid-cols-[200px_1fr_200px] items-center gap-8 lg:gap-0 px-2">
        {/* Background animated PCB trace SVG (desktop) */}
        <svg
          viewBox="0 0 1040 240"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block"
          preserveAspectRatio="none"
        >
          {/* Left traces (BTC -> Hub) */}
          <path d="M180 92 H265 L295 112 H355" stroke="rgba(255,149,77,0.22)" strokeWidth="1" />
          <path d="M180 120 H355" stroke="rgba(235,234,250,0.16)" strokeWidth="1" />
          <path d="M180 148 H265 L295 128 H355" stroke="rgba(158,183,248,0.22)" strokeWidth="1" />
          <path d="M180 92 H265 L295 112 H355" stroke="#FF954D" strokeWidth="1.5" className="pcb-pulse" />
          <path d="M180 120 H355" stroke="#D0CEFD" strokeWidth="1.5" className="pcb-pulse" />

          {/* Right traces (Hub -> BNB) */}
          <path d="M685 112 H745 L775 92 H860" stroke="rgba(243,186,47,0.28)" strokeWidth="1" />
          <path d="M685 120 H860" stroke="rgba(235,234,250,0.16)" strokeWidth="1" />
          <path d="M685 128 H745 L775 148 H860" stroke="rgba(0,255,213,0.22)" strokeWidth="1" />
          <path d="M685 112 H745 L775 92 H860" stroke="#F3BA2F" strokeWidth="1.6" className="pcb-pulse-rev" />
          <path d="M685 128 H745 L775 148 H860" stroke="#00FFD5" strokeWidth="1.4" className="pcb-pulse-rev" />

          {/* Circuit nodes */}
          <circle cx="265" cy="92" r="2.5" fill="#FF954D" opacity="0.7" />
          <circle cx="265" cy="148" r="2.5" fill="#9EB7F8" opacity="0.7" />
          <circle cx="775" cy="92" r="2.5" fill="#F3BA2F" opacity="0.85" />
          <circle cx="775" cy="148" r="2.5" fill="#00FFD5" opacity="0.75" />
        </svg>

        {/* Floating telemetry hash pills (desktop) */}
        <span className="pointer-events-none absolute left-[21%] top-[16%] hidden border border-[#ebeafa]/12 bg-[#040414]/90 px-2 py-0.5 font-mono text-[9px] tracking-[0.12em] text-[#ff954d]/80 lg:inline-block">
          ZK-COMMIT · 0X9F2A…E81C
        </span>
        <span className="pointer-events-none absolute right-[21%] bottom-[14%] hidden border border-[#f3ba2f]/25 bg-[#040414]/90 px-2 py-0.5 font-mono text-[9px] tracking-[0.12em] text-[#ffd86b]/85 lg:inline-block">
          BSC-56 · 0X7CB6…1CFA4
        </span>

        {/* LEFT ASSET NODE: BTC */}
        <div className="relative z-10 flex flex-col items-center">
          <div className="bracket-box bracket-interactive relative flex h-[112px] w-[112px] flex-col items-center justify-center border border-[#ff954d]/25 bg-[#070716]/90 shadow-[0_0_45px_rgba(255,149,77,0.14)]">
            <CornerBrackets />
            <BtcLogo className="h-12 w-12" />
            <span className="mt-1.5 font-mono text-[10px] font-medium tracking-[0.16em] text-btc-grad">BITCOIN</span>
          </div>
          <span className="mt-2 font-mono text-[9px] uppercase tracking-[0.14em] text-[#ededf8]/45">BTC · ASSET RAIL</span>
        </div>

        {/* CENTER HUB: PONGO × HINKAL CORE */}
        <div className="relative z-10 mx-auto w-full max-w-[350px]">
          <div className="bracket-box hud-glass p-3.5 shadow-[0_0_60px_rgba(133,127,255,0.14)]">
            <CornerBrackets />
            <Crosshair className="absolute -left-[5px] top-1/2 -translate-y-1/2" />
            <Crosshair className="absolute -right-[5px] top-1/2 -translate-y-1/2" />

            {/* Hub header chip */}
            <div className="mb-3 flex items-center justify-between border-b border-[#ebeafa]/10 pb-2">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#00ffd5] shadow-[0_0_8px_#00ffd5]" />
                <span className="font-mono text-[10px] font-medium uppercase tracking-[0.15em] text-[#ededf8]">
                  Pongo × Hinkal Core
                </span>
              </div>
              <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#9eb7f8]">SDK 0.4.2</span>
            </div>

            {/* 4 quadrants + center orb */}
            <div className="relative grid grid-cols-2 gap-2">
              {QUADRANTS.map((q) => (
                <div
                  key={q.label}
                  className="border border-[#ebeafa]/10 bg-[#030311]/90 px-2.5 py-3 text-center transition-colors hover:border-[#9eb7f8]/35"
                >
                  <p className="font-mono text-[9px] font-medium uppercase tracking-[0.12em] text-[#ededf8]/90">{q.label}</p>
                  <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.1em] text-[#ededf8]/45">{q.sub}</p>
                </div>
              ))}

              {/* Center glowing shield reticle */}
              <div className="pointer-events-none absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#d0cefd]/45 bg-[#07071b] shadow-[0_0_26px_rgba(158,183,248,0.45)]">
                <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#d0cefd]" fill="none">
                  <path
                    d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3Z"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    fill="rgba(158,183,248,0.16)"
                  />
                  <path d="M9.5 12.2l1.7 1.7 3.6-3.8" stroke="#00FFD5" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT ASSET NODE: BNB (replaced ETH) */}
        <div className="relative z-10 flex flex-col items-center">
          <div className="bracket-box bracket-interactive relative flex h-[112px] w-[112px] flex-col items-center justify-center border border-[#f3ba2f]/35 bg-[#070716]/90 shadow-[0_0_48px_rgba(243,186,47,0.18)]">
            <CornerBrackets />
            <BnbLogo className="h-12 w-12" />
            <span className="mt-1.5 font-mono text-[10px] font-medium tracking-[0.16em] text-bnb-grad">BNB CHAIN</span>
          </div>
          <span className="mt-2 font-mono text-[9px] uppercase tracking-[0.14em] text-[#ffd86b]/70">BNB · MAINNET 56</span>
        </div>
      </div>
    </div>
  );
}
