import clsx from "clsx";

const STAMP_FONT = { fontFamily: "var(--font-anton), Impact, sans-serif", fontWeight: 900 } as const;

/**
 * The MADE REAL stamp (DESIGN §8), cream by default (seal = cream, approved 12 Dec). Only on
 * owner-confirmed made-real results; pass a text-* class to recolour it. Under 40 px the
 * words drop and the two rings keep a check.
 */
export function Stamp({ size = 96, animate = false, className }: { size?: number; animate?: boolean; className?: string }) {
  const small = size < 40;
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label="Made real"
      className={clsx("shrink-0 text-cream", animate ? "animate-stamp" : "-rotate-6", className)}>
      <circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" strokeWidth={small ? 8 : 4} />
      <circle cx="60" cy="60" r="47" fill="none" stroke="currentColor" strokeWidth={small ? 3 : 1.5} />
      {small ? (
        <path d="M38 62l15 15 30-34" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <>
          {/* var() does not work in SVG presentation attributes: the font goes through style. */}
          <text x="60" y="51" textAnchor="middle" fill="currentColor" style={STAMP_FONT} fontSize="19" letterSpacing="3">MADE</text>
          <path d="M30 59h60" stroke="currentColor" strokeWidth="1.5" />
          <text x="60" y="88" textAnchor="middle" fill="currentColor" style={STAMP_FONT} fontSize="28" letterSpacing="2">REAL</text>
        </>
      )}
    </svg>
  );
}
