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
    <section id="privacy" className="landing-sec pt-0!">
      <div className="wrap relative">
        <span className="ghost-num" aria-hidden="true">06</span>
        <div className="rail reveal">
          <span className="ix">06</span>
          <span>CHARTER — PRIVACY MODEL &amp; LIMITS</span>
          <span className="hidden sm:inline">AUDITED · F-01…F-18</span>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4 mb-10 reveal">
          <div className="max-w-[640px]">
            <h2 className="font-editorial text-[36px] sm:text-[50px] leading-[1.1] tracking-[-0.02em]">
              Privacy Model &amp; <em className="font-editorial-italic text-[#ebae7e]">Honest Limits</em>.
            </h2>
            <p className="mt-3 text-[15px] font-light text-[#8294a8]">
              Every cryptographic guarantee and every operational trust boundary is stated plainly — zero overstated claims.
            </p>
          </div>
          <span className="pill pill-ready">HINKAL CORE · 0x7cb6…1Cfa4</span>
        </div>

        <div className="grid md:grid-cols-2 gap-6 reveal">
          <div className="glass glass-edge p-7 sm:p-8">
            <div className="flex items-center gap-2.5 mb-5">
              <span className="h-2 w-2 rounded-full bg-[#6ee7b7] shadow-[0_0_10px_#6ee7b7]" />
              <h3 className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#6ee7b7]">WHAT&apos;S HIDDEN</h3>
            </div>
            <ul className="space-y-3.5 text-[14.5px] font-light leading-relaxed text-[#f8f1ea]/86">
              {HIDDEN.map((t) => (
                <li key={t} className="flex gap-3">
                  <span className="font-mono text-[#6ee7b7]">✓</span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="glass glass-edge p-7 sm:p-8">
            <div className="flex items-center gap-2.5 mb-5">
              <span className="h-2 w-2 rounded-full bg-[#e66c27] shadow-[0_0_10px_#e66c27]" />
              <h3 className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#ebae7e]">HONEST LIMITS</h3>
            </div>
            <ul className="space-y-3 text-[14.5px] font-light leading-relaxed text-[#f8f1ea]/78">
              {LIMITS.map((t) => (
                <li key={t} className="flex gap-3">
                  <span className="font-mono text-[#e66c27]">!</span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
