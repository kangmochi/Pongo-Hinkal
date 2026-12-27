import { ShieldLockIcon, CrossbonesIcon } from "./Doodles";

const HIDDEN = [
  "The on-chain link (sender ↔ recipient graph) between the protocol treasury and the white-hat wallet.",
  "Per-recipient payout amounts inside a batch - public APIs never expose splits or recipient amounts.",
  "The recipient's final balance when they choose Payout Mode B (private_transfer / depositForOther).",
];

const LIMITS = [
  "Embargo (releaseAt) is an app-layer queue + role approval gate - not a trustless timelock.",
  "txCompletionTime is only the relayer's completion deadline, not a post-date claim lock.",
  "Mode A (private_send): funds land at a public BNB address - always use a fresh address.",
  "Program budget figures are app-layer allocations; the protocol's actual Hinkal private balance is never published.",
  "The initial top-up / shield is still recorded on-chain when it happens.",
];

export function PrivacyModel() {
  return (
    <section id="privacy" className="px-4 sm:px-6 py-10 border-b-[2.5px] border-ink">
      <div className="flex items-end justify-between gap-3 mb-5">
        <div>
          <p className="font-mono text-[11px] font-bold tracking-[0.15em] uppercase text-ink/60">Trust model</p>
          <h2 className="font-display text-3xl sm:text-4xl">Privacy Model &amp; Limits</h2>
        </div>
        <span className="stamp stamp-butter hidden sm:inline-block">honest by design</span>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        <div className="zcard p-5 bg-lime/40! rotate-[-0.4deg]">
          <div className="flex items-center gap-2 mb-3">
            <ShieldLockIcon size={32} />
            <h3 className="font-display text-xl">WHAT&apos;S HIDDEN</h3>
          </div>
          <ul className="space-y-2.5 text-[15px] leading-snug">
            {HIDDEN.map((t) => (
              <li key={t} className="flex gap-2">
                <span className="font-mono font-bold">✓</span>
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="zcard p-5 bg-coral/25! rotate-[0.4deg]">
          <div className="flex items-center gap-2 mb-3">
            <CrossbonesIcon size={30} />
            <h3 className="font-display text-xl">HONEST LIMITS</h3>
          </div>
          <ul className="space-y-2.5 text-[15px] leading-snug">
            {LIMITS.map((t) => (
              <li key={t} className="flex gap-2">
                <span className="font-mono font-bold">!</span>
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
