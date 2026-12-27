import { CornerBrackets, Crosshair, MonoBadge } from "./HudPrimitives";

const HIDDEN = [
  "The on-chain link (sender ↔ recipient graph) between the protocol treasury and the white-hat wallet.",
  "Per-recipient payout amounts inside a batch — public APIs never expose splits or recipient amounts.",
  "The recipient's final balance when they choose Payout Mode B (private_transfer / depositForOther).",
];

const LIMITS = [
  "Embargo (releaseAt) is an app-layer queue + role approval gate — not a trustless timelock.",
  "txCompletionTime is only the relayer's completion deadline, not a post-date claim lock.",
  "Mode A (private_send): funds land at a public BNB address — always use a fresh address.",
  "Program budget figures are app-layer allocations; the protocol's actual Hinkal private balance is never published.",
  "The initial top-up / shield is still recorded on-chain when it happens.",
];

export function PrivacyModel() {
  return (
    <section id="privacy" className="mx-auto max-w-[1200px] border-x border-[#ebeafa]/[0.08]">
      {/* Section Header */}
      <div className="px-5 sm:px-8 pt-14 pb-10 flex flex-wrap items-end justify-between gap-4 border-b border-[#ebeafa]/[0.08]">
        <div>
          <MonoBadge>TRUST &amp; THREAT MODEL</MonoBadge>
          <h2 className="mt-4 text-3xl sm:text-[44px] font-medium leading-[1.08] tracking-[-0.02em] text-hero-grad">
            Privacy Model &amp; Limits
          </h2>
          <p className="mt-2.5 max-w-[560px] text-[15px] font-light text-[#ededf8]/60">
            <span className="font-normal text-[#ededf8]">Honest by design.</span> Every cryptographic guarantee and every operational trust boundary is stated explicitly.
          </p>
        </div>
        <span className="pill pill-ready">AUDITED · F-01…F-18</span>
      </div>

      {/* 2x2 Blackalgo Security Bento Grid */}
      <div className="grid md:grid-cols-2">
        {/* Card 1: What's Hidden (binary matrix motif) */}
        <div className="relative overflow-hidden p-6 sm:p-8 border-b md:border-r border-[#ebeafa]/[0.08]">
          <Crosshair className="absolute -left-[5px] -top-[5px]" />
          <Crosshair className="absolute -right-[5px] -top-[5px]" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-4 top-4 font-mono text-[9px] leading-4 text-[#00ffd5]/[0.14] select-none text-right"
          >
            <div>01101000 01101001 01101110</div>
            <div>01101011 01100001 01101100</div>
            <div>10110010 00101101 11001010</div>
          </div>
          <div className="flex items-center gap-2.5 mb-4">
            <span className="h-2 w-2 rounded-full bg-[#00ffd5] shadow-[0_0_8px_#00ffd5]" />
            <h3 className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#00ffd5]">WHAT&apos;S HIDDEN</h3>
          </div>
          <ul className="space-y-3 text-[14px] font-light leading-relaxed text-[#ededf8]/78">
            {HIDDEN.map((t) => (
              <li key={t} className="flex gap-2.5">
                <span className="font-mono text-[#00ffd5]">✓</span>
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Card 2: Honest Limits (crimson radar sweep motif) */}
        <div className="relative overflow-hidden p-6 sm:p-8 border-b border-[#ebeafa]/[0.08]">
          <Crosshair className="absolute -right-[5px] -top-[5px]" />
          {/* Subtle radar reticle */}
          <svg
            viewBox="0 0 120 120"
            fill="none"
            aria-hidden="true"
            className="pointer-events-none absolute right-4 top-4 h-24 w-24 opacity-45"
          >
            <circle cx="60" cy="60" r="52" stroke="rgba(235,234,250,0.12)" strokeWidth="1" />
            <circle cx="60" cy="60" r="34" stroke="rgba(235,234,250,0.1)" strokeWidth="1" />
            <circle cx="60" cy="60" r="16" stroke="rgba(235,234,250,0.1)" strokeWidth="1" />
            <line x1="60" y1="8" x2="60" y2="112" stroke="rgba(235,234,250,0.08)" />
            <line x1="8" y1="60" x2="112" y2="60" stroke="rgba(235,234,250,0.08)" />
            <g className="radar-sweep">
              <path d="M60 60 L60 8 A52 52 0 0 1 105 34 Z" fill="rgba(255,46,88,0.16)" />
            </g>
            <circle cx="82" cy="38" r="3" fill="#FF2E58" />
          </svg>

          <div className="flex items-center gap-2.5 mb-4">
            <span className="h-2 w-2 rounded-full bg-[#ff2e58] shadow-[0_0_8px_#ff2e58]" />
            <h3 className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#ff6b8b]">HONEST LIMITS</h3>
          </div>
          <ul className="space-y-2.5 text-[14px] font-light leading-relaxed text-[#ededf8]/72">
            {LIMITS.map((t) => (
              <li key={t} className="flex gap-2.5">
                <span className="font-mono text-[#ff6b8b]">!</span>
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Card 3: Multi-Layered Auth & Audit Trail */}
        <div className="relative p-6 sm:p-8 border-b md:border-b-0 md:border-r border-[#ebeafa]/[0.08]">
          <Crosshair className="absolute -left-[5px] -top-[5px]" />
          <Crosshair className="absolute -right-[5px] -top-[5px]" />
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[17px] font-medium text-[#ededf8]">Wallet-Signed RBAC &amp; Hash-Chained Trail</h3>
            <span className="pill pill-medium">EIP-191</span>
          </div>
          <p className="text-[14px] font-light leading-relaxed text-[#ededf8]/62">
            Every triage transition, allocation split, and payout dispatch requires a verified server-side session signed via one-time EIP-191 nonce.
            Roles come strictly from server allowlists and every action appends to a SHA-256 hash-chained <code className="font-mono text-xs text-[#ededf8]/85">ApprovalLog</code>.
          </p>
        </div>

        {/* Card 4: Canonical Hinkal Contracts */}
        <div className="relative p-6 sm:p-8">
          <Crosshair className="absolute -right-[5px] -top-[5px]" />
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[17px] font-medium text-[#ededf8]">Canonical Hinkal Contracts · BSC 56</h3>
            <span className="pill pill-triaging">NON-CUSTODIAL</span>
          </div>
          <p className="text-[14px] font-light leading-relaxed text-[#ededf8]/62">
            Zero custom fund-holding smart contracts. All private balances, batch relays, and shielded transfers run directly on audited Hinkal contracts on BNB Smart Chain mainnet.
          </p>
          <div className="bracket-box mt-4 inline-flex items-center gap-2 border border-[#ebeafa]/12 bg-[#040414] px-3 py-1.5 font-mono text-[10px] text-[#ffd86b]">
            <CornerBrackets />
            <span>HINKAL CORE: 0x7cb60446…98c1Cfa4</span>
          </div>
        </div>
      </div>
    </section>
  );
}
