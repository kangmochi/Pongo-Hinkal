import { CornerBrackets, MonoBadge } from "./HudPrimitives";

/** Clean upright (0-degree) symmetrical Bitcoin logo */
export function BtcLogo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-label="Bitcoin logo">
      <defs>
        <linearGradient id="btcGrad" x1="16" y1="3" x2="16" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFB878" />
          <stop offset="1" stopColor="#FF822E" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="13.5" stroke="url(#btcGrad)" strokeWidth="1.2" fill="rgba(255,149,77,0.08)" />
      {/* Upright top & bottom bars */}
      <path d="M13.5 7.2V10M17.5 7.2V10M13.5 22V24.8M17.5 22V24.8" stroke="url(#btcGrad)" strokeWidth="1.6" strokeLinecap="round" />
      {/* Upright B glyph */}
      <path
        d="M11.5 10H17.6C19.6 10 21 11.1 21 12.9C21 14.3 20.1 15.2 18.8 15.6C20.4 16 21.6 17.1 21.6 18.8C21.6 20.8 20 22 17.7 22H11.5V10ZM13.6 14.9H17.1C18.2 14.9 18.9 14.3 18.9 13.3C18.9 12.3 18.2 11.7 17.1 11.7H13.6V14.9ZM13.6 20.3H17.4C18.7 20.3 19.5 19.6 19.5 18.5C19.5 17.4 18.7 16.6 17.4 16.6H13.6V20.3Z"
        fill="url(#btcGrad)"
      />
    </svg>
  );
}

/** Crisp, canonical single-path symmetrical BNB diamond logo */
export function BnbLogo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-label="BNB Chain logo">
      <defs>
        <linearGradient id="bnbGrad" x1="16" y1="3" x2="16" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFE17D" />
          <stop offset="1" stopColor="#F3BA2F" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="13.5" stroke="url(#bnbGrad)" strokeWidth="1.2" fill="rgba(243,186,47,0.08)" />
      {/* Top chevron */}
      <path d="M16 8.2L20.5 12.7L18.8 14.4L16 11.6L13.2 14.4L11.5 12.7L16 8.2Z" fill="url(#bnbGrad)" />
      {/* Bottom chevron */}
      <path d="M16 23.8L11.5 19.3L13.2 17.6L16 20.4L18.8 17.6L20.5 19.3L16 23.8Z" fill="url(#bnbGrad)" />
      {/* Left diamond */}
      <path d="M9.9 14.3L11.6 16L9.9 17.7L8.2 16L9.9 14.3Z" fill="url(#bnbGrad)" />
      {/* Right diamond */}
      <path d="M22.1 14.3L23.8 16L22.1 17.7L20.4 16L22.1 14.3Z" fill="url(#bnbGrad)" />
      {/* Center diamond */}
      <path d="M16 14.1L17.9 16L16 17.9L14.1 16L16 14.1Z" fill="url(#bnbGrad)" />
    </svg>
  );
}

function MicrochipPins({ count = 6, color = "rgba(235,234,250,0.22)" }: { count?: number; color?: string }) {
  const dots = Array.from({ length: count });
  return (
    <>
      <div className="pointer-events-none absolute -top-[4px] inset-x-3 flex justify-between" aria-hidden="true">
        {dots.map((_, i) => (
          <span key={`t${i}`} className="h-[4px] w-[1px]" style={{ background: color }} />
        ))}
      </div>
      <div className="pointer-events-none absolute -bottom-[4px] inset-x-3 flex justify-between" aria-hidden="true">
        {dots.map((_, i) => (
          <span key={`b${i}`} className="h-[4px] w-[1px]" style={{ background: color }} />
        ))}
      </div>
      <div className="pointer-events-none absolute -left-[4px] inset-y-3 flex flex-col justify-between" aria-hidden="true">
        {dots.map((_, i) => (
          <span key={`l${i}`} className="w-[4px] h-[1px]" style={{ background: color }} />
        ))}
      </div>
      <div className="pointer-events-none absolute -right-[4px] inset-y-3 flex flex-col justify-between" aria-hidden="true">
        {dots.map((_, i) => (
          <span key={`r${i}`} className="w-[4px] h-[1px]" style={{ background: color }} />
        ))}
      </div>
    </>
  );
}

export function HeroCircuitDiagram() {
  return (
    <div className="relative mx-auto w-full max-w-[1060px] pt-2 pb-4">
      {/* Volumetric atmospheric diagonal glow beams (matching Blackalgo hero light flare) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-16 -top-12 -bottom-6 opacity-90"
        style={{
          background:
            "radial-gradient(28% 36% at 64% 30%, rgba(133, 127, 255, 0.22), transparent 72%), radial-gradient(24% 30% at 36% 64%, rgba(105, 118, 245, 0.14), transparent 72%)",
        }}
      />

      {/* Top status badge */}
      <div className="relative z-10 mb-6 flex justify-center">
        <MonoBadge>HINKAL PRIVACY WORKING IN THE BACKGROUND</MonoBadge>
      </div>

      {/* Main Motherboard PCB Stage (Staggered Blackalgo layout: Center Core upper-middle, BTC lower-left, BNB lower-right) */}
      <div className="relative mx-auto w-full max-w-[960px] min-h-[340px] lg:h-[365px] flex flex-col lg:block items-center gap-6">
        {/* Background Motherboard PCB Traces & Architectural Rings (desktop) */}
        <svg
          viewBox="0 0 960 365"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block"
        >
          {/* Subtle architectural blueprint circles & rails */}
          <circle cx="148" cy="54" r="18" stroke="rgba(235,234,250,0.06)" strokeWidth="1" />
          <circle cx="812" cy="54" r="18" stroke="rgba(235,234,250,0.06)" strokeWidth="1" />
          <circle cx="888" cy="148" r="46" stroke="rgba(235,234,250,0.04)" strokeWidth="1" />
          <circle cx="72" cy="152" r="46" stroke="rgba(235,234,250,0.04)" strokeWidth="1" />
          <line x1="20" y1="184" x2="940" y2="184" stroke="rgba(235,234,250,0.045)" strokeWidth="1" />
          <line x1="20" y1="274" x2="940" y2="274" stroke="rgba(235,234,250,0.045)" strokeWidth="1" />

          {/* Side decorative micro-boxes */}
          <rect x="44" y="138" width="22" height="44" fill="rgba(235,234,250,0.02)" stroke="rgba(235,234,250,0.05)" />
          <rect x="894" y="138" width="22" height="44" fill="rgba(235,234,250,0.02)" stroke="rgba(235,234,250,0.05)" />

          {/* Left PCB traces: Center Core left-bottom <-> BTC socket (centered around x=200, y=268) */}
          <path d="M312 146 H244 L200 190 V218" stroke="rgba(158,183,248,0.2)" strokeWidth="1" />
          <path d="M312 162 H252 L212 202 V218" stroke="rgba(255,149,77,0.22)" strokeWidth="1" />
          <path d="M312 178 H264 L224 218" stroke="rgba(235,234,250,0.14)" strokeWidth="1" />
          <path d="M312 162 H252 L212 202 V218" stroke="#FF954D" strokeWidth="1.4" className="pcb-pulse" />
          <path d="M312 146 H244 L200 190 V218" stroke="#D0CEFD" strokeWidth="1.2" className="pcb-pulse" />

          {/* Right PCB traces: Center Core right-bottom <-> BNB socket (centered around x=760, y=268) */}
          <path d="M648 146 H716 L760 190 V218" stroke="rgba(158,183,248,0.2)" strokeWidth="1" />
          <path d="M648 162 H708 L748 202 V218" stroke="rgba(243,186,47,0.26)" strokeWidth="1" />
          <path d="M648 178 H696 L736 218" stroke="rgba(0,255,213,0.16)" strokeWidth="1" />
          <path d="M648 162 H708 L748 202 V218" stroke="#F3BA2F" strokeWidth="1.5" className="pcb-pulse-rev" />
          <path d="M648 146 H716 L760 190 V218" stroke="#D0CEFD" strokeWidth="1.2" className="pcb-pulse-rev" />

          {/* Bottom horizontal bus between BTC & BNB sockets */}
          <path d="M254 274 H438 L452 260 H508 L522 274 H706" stroke="rgba(235,234,250,0.1)" strokeWidth="1" />
          <path d="M254 274 H438 L452 260 H508 L522 274 H706" stroke="#9EB7F8" strokeWidth="1.2" className="pcb-pulse" />

          {/* Solder via nodes */}
          <circle cx="244" cy="146" r="2" fill="#D0CEFD" opacity="0.6" />
          <circle cx="716" cy="146" r="2" fill="#D0CEFD" opacity="0.6" />
          <circle cx="252" cy="162" r="2" fill="#FF954D" opacity="0.7" />
          <circle cx="708" cy="162" r="2" fill="#F3BA2F" opacity="0.8" />
        </svg>

        {/* Subtle far-right floating code tag like Blackalgo ([ UWTIZ99DM ]) */}
        <span className="pointer-events-none absolute right-2 top-[56%] hidden font-mono text-[9px] tracking-[0.16em] text-[#ededf8]/25 lg:inline-block">
          [ 0X7CB6…1CFA4 ]
        </span>
        <span className="pointer-events-none absolute left-2 top-[56%] hidden font-mono text-[9px] tracking-[0.16em] text-[#ededf8]/25 lg:inline-block">
          [ BSC · CHAIN 56 ]
        </span>

        {/* CENTER MOTHERBOARD CORE (Exact 3-column Blackalgo Core architecture) */}
        <div className="relative z-10 w-full max-w-[366px] lg:absolute lg:left-1/2 lg:top-[14px] lg:-translate-x-1/2">
          {/* Outer corner-bracketed frame */}
          <div className="bracket-box border border-[#ebeafa]/16 bg-[#07071a]/88 backdrop-blur-md p-2.5 shadow-[0_0_65px_rgba(133,127,255,0.18)]">
            <CornerBrackets />

            {/* Top Core Header Strip */}
            <div className="mb-2 flex items-center justify-center border border-[#ebeafa]/10 bg-[#ebeafa]/[0.03] py-1">
              <span className="font-mono text-[8.5px] font-medium uppercase tracking-[0.18em] text-[#ededf8]/65">
                PONGO HINKAL CORE <span className="text-[#ededf8]">0.4.2</span>
              </span>
            </div>

            {/* 3-Column Internal Module Layout: [Left 2 stacked] [Center Orb Box] [Right 2 stacked] */}
            <div className="grid grid-cols-[1fr_1.48fr_1fr] gap-2">
              {/* Left 2 micro-panels */}
              <div className="grid grid-rows-2 gap-2">
                <div className="border border-[#ebeafa]/10 bg-[#040413]/90 px-2 py-2.5 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-[7.5px] leading-[1.35] uppercase tracking-[0.1em] text-[#ededf8]/58">
                    PRIVATE
                    <br />
                    BALANCE
                  </span>
                </div>
                <div className="border border-[#ebeafa]/10 bg-[#040413]/90 px-2 py-2.5 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-[7.5px] leading-[1.35] uppercase tracking-[0.1em] text-[#ededf8]/58">
                    BATCH
                    <br />
                    ROUTING
                  </span>
                </div>
              </div>

              {/* Center Featured Processor Socket */}
              <div className="bracket-box relative border border-[#d0cefd]/25 bg-[#090922]/95 p-2 flex flex-col items-center justify-between shadow-[0_0_28px_rgba(158,183,248,0.16)_inset]">
                <CornerBrackets />
                <div className="w-full border border-[#ebeafa]/14 bg-[#ebeafa]/[0.05] py-1 text-center">
                  <span className="text-[10.5px] font-medium tracking-[-0.01em] text-[#ededf8]">
                    Pongo <span className="text-ai-grad">× Hinkal</span>
                  </span>
                </div>

                {/* Glowing central orb/plasma reticle (mirrors Blackalgo's video reticle) */}
                <div className="relative my-2 flex h-[78px] w-[78px] items-center justify-center">
                  <svg viewBox="0 0 88 88" className="h-full w-full" fill="none" aria-hidden="true">
                    <defs>
                      <radialGradient id="corePlasma" cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="rgba(208,206,253,0.45)" />
                        <stop offset="55%" stopColor="rgba(133,127,255,0.18)" />
                        <stop offset="100%" stopColor="rgba(9,9,34,0)" />
                      </radialGradient>
                    </defs>
                    <circle cx="44" cy="44" r="38" fill="url(#corePlasma)" />
                    <rect x="11" y="11" width="66" height="66" rx="14" stroke="rgba(208,206,253,0.34)" strokeWidth="1" />
                    <path
                      d="M22 22 C35 30, 53 30, 66 22 C58 35, 58 53, 66 66 C53 58, 35 58, 22 66 C30 53, 30 35, 22 22 Z"
                      stroke="rgba(237,237,250,0.68)"
                      strokeWidth="1.2"
                      fill="rgba(158,183,248,0.08)"
                    />
                    <circle cx="44" cy="44" r="22" stroke="rgba(235,234,250,0.22)" strokeWidth="0.9" strokeDasharray="3 4" />
                    {/* Center white crosshair star */}
                    <path d="M44 37V51M37 44H51" stroke="#EDEDFA" strokeWidth="1.2" />
                    <circle cx="44" cy="44" r="2" fill="#00FFD5" />
                  </svg>
                </div>

                <div className="h-[2px] w-10 bg-gradient-to-r from-transparent via-[#9eb7f8]/70 to-transparent" />
              </div>

              {/* Right 2 micro-panels */}
              <div className="grid grid-rows-2 gap-2">
                <div className="border border-[#ebeafa]/10 bg-[#040413]/90 px-2 py-2.5 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-[7.5px] leading-[1.35] uppercase tracking-[0.1em] text-[#ededf8]/58">
                    APP
                    <br />
                    EMBARGO
                  </span>
                </div>
                <div className="border border-[#ebeafa]/10 bg-[#040413]/90 px-2 py-2.5 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-[7.5px] leading-[1.35] uppercase tracking-[0.1em] text-[#ededf8]/58">
                    VIEWING
                    <br />
                    KEY
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* LOWER-LEFT & LOWER-RIGHT MICROCHIP SOCKETS (BTC & BNB) */}
        <div className="flex w-full items-center justify-center gap-8 lg:block">
          {/* LOWER-LEFT CHIP SOCKET: BITCOIN */}
          <div className="relative z-10 lg:absolute lg:left-[146px] lg:top-[218px]">
            <div className="bracket-box bracket-interactive relative p-2.5">
              <CornerBrackets />
              <div className="relative flex h-[88px] w-[88px] flex-col items-center justify-center border border-[#ebeafa]/18 bg-[#08081b]/95 shadow-[0_0_40px_rgba(255,149,77,0.14)]">
                <MicrochipPins count={5} color="rgba(255,149,77,0.34)" />
                <BtcLogo className="h-9 w-9" />
                <span className="mt-1.5 font-mono text-[8.5px] font-medium uppercase tracking-[0.16em] text-[#ededf8]/80">
                  BITCOIN
                </span>
              </div>
            </div>
          </div>

          {/* LOWER-RIGHT CHIP SOCKET: BNB (replacing ETH) */}
          <div className="relative z-10 lg:absolute lg:right-[146px] lg:top-[218px]">
            <div className="bracket-box bracket-interactive relative p-2.5">
              <CornerBrackets />
              <div className="relative flex h-[88px] w-[88px] flex-col items-center justify-center border border-[#ebeafa]/18 bg-[#08081b]/95 shadow-[0_0_40px_rgba(243,186,47,0.16)]">
                <MicrochipPins count={5} color="rgba(243,186,47,0.4)" />
                <BnbLogo className="h-9 w-9" />
                <span className="mt-1.5 font-mono text-[8.5px] font-medium uppercase tracking-[0.16em] text-[#ededf8]/80">
                  BNB CHAIN
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
