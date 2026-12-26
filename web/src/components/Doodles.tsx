import type { CSSProperties } from "react";

const ink = "#111111";

/** Ikon bug garis tinta kecil (dipakai di badge/langkah). */
export function BugIcon({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round" className={className}>
      <ellipse cx="16" cy="18" rx="6.5" ry="8" fill="#FFD93D" />
      <path d="M16 10v16M10.5 15.5h11" />
      <circle cx="16" cy="8" r="3" fill="#FBF8F1" />
      <path d="M13 6.2 10.5 4M19 6.2 21.5 4M9.5 13 5.5 11.5M22.5 13 26.5 11.5M9.5 19 5 20M22.5 19 27 20M10.5 24 7 26.5M21.5 24 25 26.5" />
    </svg>
  );
}

/** Stiker starburst komik. */
export function Starburst({
  label,
  bg = "#FFD93D",
  rotate = -8,
  className = "",
  size = 120,
}: {
  label: string;
  bg?: string;
  rotate?: number;
  className?: string;
  size?: number;
}) {
  const points = Array.from({ length: 24 }, (_, i) => {
    const r = i % 2 === 0 ? 50 : 39;
    const a = (Math.PI * 2 * i) / 24 - Math.PI / 2;
    return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`;
  }).join(" ");
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} style={{ transform: `rotate(${rotate}deg)` }} aria-hidden>
      <polygon points={points} fill={bg} stroke={ink} strokeWidth="3" strokeLinejoin="round" />
      <polygon points={points} fill="none" stroke={ink} strokeWidth="1" strokeLinejoin="round" transform="scale(0.86) translate(8 8)" />
      <text
        x="50"
        y="52"
        textAnchor="middle"
        dominantBaseline="middle"
        fontFamily="var(--font-mono, monospace)"
        fontWeight="800"
        fontSize={label.length > 9 ? "10" : "12"}
        fill={ink}
        letterSpacing="0.5"
      >
        {label}
      </text>
    </svg>
  );
}

/** Ilustrasi hero: CRT retro + kaca pembesar di atas bug + halftone. */
export function HeroArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 420 300" className={className} role="img" aria-label="Retro computer with a magnifying glass over a bug" fill="none">
      <defs>
        <pattern id="dots" width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.3" fill={ink} opacity="0.55" />
        </pattern>
      </defs>
      {/* burst rays */}
      <g stroke={ink} strokeWidth="2.5" strokeLinecap="round">
        <path d="M60 40 46 26M96 26 92 8M150 22 158 6M320 46l16-14M362 86l18-4M36 108l-20-2" />
      </g>
      {/* monitor body */}
      <g transform="rotate(-3 190 150)">
        <rect x="48" y="58" width="270" height="176" rx="14" fill="#FBF8F1" stroke={ink} strokeWidth="3.5" />
        <rect x="66" y="76" width="234" height="120" rx="8" fill="#EDE7DA" stroke={ink} strokeWidth="3" />
        <rect x="66" y="76" width="234" height="120" rx="8" fill="url(#dots)" opacity="0.35" />
        {/* screen lines */}
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" opacity="0.85">
          <path d="M82 96h120M82 110h86M82 124h104M82 138h64M82 152h96M82 166h48" />
        </g>
        {/* cursor block */}
        <rect x="136" y="161" width="10" height="10" fill="#B8FF57" stroke={ink} strokeWidth="1.5" />
        {/* stand */}
        <path d="M150 234h64l14 26h-92l14-26Z" fill="#FBF8F1" stroke={ink} strokeWidth="3.5" strokeLinejoin="round" />
        <path d="M110 262h150" stroke={ink} strokeWidth="3.5" strokeLinecap="round" />
        {/* side vents */}
        <path d="M314 96h30M314 112h30M314 128h22" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
      </g>
      {/* magnifier */}
      <g transform="rotate(14 282 150)">
        <circle cx="282" cy="150" r="54" fill="#FBF8F1" stroke={ink} strokeWidth="4" />
        <circle cx="282" cy="150" r="42" fill="#FFD93D" stroke={ink} strokeWidth="2.5" />
        <circle cx="282" cy="150" r="42" fill="url(#dots)" opacity="0.5" />
        {/* bug inside */}
        <g transform="translate(282 150)">
          <ellipse cx="0" cy="4" rx="13" ry="16" fill="#FBF8F1" stroke={ink} strokeWidth="2.8" />
          <path d="M0-12v32M-13-2h26" stroke={ink} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="0" cy="-16" r="7" fill="#FF5E5B" stroke={ink} strokeWidth="2.6" />
          <path d="M-7-20l-6-5M7-20l6-5M-13 0l-9-2M13 0l9-2M-12 12l-8 6M12 12l8 6M-8 20l-5 8M8 20l5 8" stroke={ink} strokeWidth="2.4" strokeLinecap="round" />
        </g>
        {/* handle */}
        <path d="M320 190l56 54" stroke={ink} strokeWidth="6" strokeLinecap="round" />
      </g>
      {/* starburst sticker */}
      <g transform="translate(250 214) rotate(-9)">
        <Starburst label="BUG FOUND!" bg="#FF5E5B" rotate={0} size={112} />
      </g>
      {/* small stars */}
      <g stroke={ink} strokeWidth="2.4" strokeLinecap="round">
        <path d="M30 176l4 10 10 4-10 4-4 10-4-10-10-4 10-4 4-10Z" fill="#B8FF57" />
        <path d="M396 186l3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7Z" fill="#FFD93D" />
      </g>
    </svg>
  );
}

export function MiniTrend({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 130 60" className={className} fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 50 28 38l14 6 20-20 16 8 24-22 16 4" />
      <path d="M136 16l-14-2 4 14" />
      <path d="M6 56h128" strokeWidth="2" opacity="0.4" />
    </svg>
  );
}

export function ArrowCurl({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 60" className={className} fill="none" stroke={ink} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 12c34-8 60 4 76 30" />
      <path d="M66 40l18 4 2-18" />
    </svg>
  );
}

export function StarDoodle({ size = 22, className, style }: { size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={style} fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M12 2.5l2.6 6.4 6.9.5-5.3 4.4 1.7 6.7L12 16.8l-5.9 3.7 1.7-6.7L2.5 9.4l6.9-.5L12 2.5Z" fill="#FBF8F1" />
    </svg>
  );
}

export function TargetIcon({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" aria-hidden>
      <circle cx="18" cy="18" r="12" fill="#FBF8F1" />
      <circle cx="18" cy="18" r="6" fill="#B8FF57" />
      <circle cx="18" cy="18" r="1.6" fill={ink} />
      <path d="M18 2v6M18 28v6M2 18h6M28 18h6" />
    </svg>
  );
}

export function CoinBagIcon({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M13 6h10l-2 5h-6l-2-5Z" fill="#FBF8F1" />
      <path d="M12 11h12c5 4 7 9 6 14-1 4-5 6-12 6s-11-2-12-6c-1-5 1-10 6-14Z" fill="#FFD93D" />
      <path d="M18 15v12M14.5 19h7M14.5 23h7" />
    </svg>
  );
}

export function ShieldLockIcon({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M18 3l12 4v10c0 8-6 13-12 16C12 30 6 25 6 17V7l12-4Z" fill="#B8FF57" />
      <rect x="13" y="17" width="10" height="8" rx="2" fill="#FBF8F1" />
      <path d="M15 17v-3a3 3 0 0 1 6 0v3" />
    </svg>
  );
}

export function KeyIcon({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="10" cy="12" r="6" fill="#FFD93D" />
      <path d="M14.5 16.5 27 29M21 23l4-4M25 27l4-4" />
    </svg>
  );
}

export function TrophyIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 6h16v8a8 8 0 0 1-16 0V6Z" fill="#FFD93D" />
      <path d="M12 8H6c0 5 2 8 6 9M28 8h6c0 5-2 8-6 9M20 22v7M13 34h14M16 29h8" />
    </svg>
  );
}

export function CrownIcon({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 26 3 11l8 6 7-10 7 10 8-6-2 15H5Z" fill="#FFD93D" />
      <path d="M6 30h24" />
      <circle cx="3" cy="10" r="1.6" fill={ink} />
      <circle cx="18" cy="6" r="1.6" fill={ink} />
      <circle cx="33" cy="10" r="1.6" fill={ink} />
    </svg>
  );
}

export function CrossbonesIcon({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" aria-hidden>
      <path d="M7 5l18 20M25 5 7 25" />
      <path d="M5 7l3 2M8 5 7 8M24 5l3 2M27 7l-2 3M5 24l3-2M8 27l-1-3M24 27l3-2M27 25l-2-3" />
    </svg>
  );
}

export function DocumentBugIcon({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 4h14l6 6v22H8V4Z" fill="#FBF8F1" />
      <path d="M22 4v6h6M12 14h10M12 18h6" />
      <circle cx="22" cy="25" r="5" fill="#FFD93D" />
      <path d="M22 20v10M17 25h10" strokeWidth="1.8" />
    </svg>
  );
}

export function CoinIcon({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="18" cy="18" r="13" fill="#FFD93D" />
      <circle cx="18" cy="18" r="9" fill="none" strokeWidth="1.6" strokeDasharray="3 3" />
      <path d="M18 11v14M14.5 14.5h6a3 3 0 0 1 0 6h-6" />
    </svg>
  );
}
