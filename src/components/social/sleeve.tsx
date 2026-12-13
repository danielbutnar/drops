import type { CSSProperties } from "react";
import type { Syllable } from "@/drops/types/shared/text";
import type { DropWithOwner } from "@/lib/types";

const SLEEVES = ["spot", "horizon", "beam", "split", "halo"] as const;
const A = "var(--art-a)", B = "var(--art-b)", G = "var(--art-glow)";
const g = (pct: number) => `color-mix(in srgb, var(--art-glow) ${pct}%, transparent)`;

/** The entry's sleeve: its type's jewel family only (PALETTE §5), composed one of five ways and lit from a
 *  place, both fixed by hash(entry.id). The same entry always wears the same sleeve. */
export function sleeveStyle(seed: number): CSSProperties {
  const s = seed >>> 0;
  const gx = 12 + (s % 76), gy = 6 + ((s >>> 8) % 40), ang = 115 + ((s >>> 16) % 120);
  const base = `linear-gradient(${ang}deg, ${A} 0%, ${B} 100%)`;
  switch (SLEEVES[(s >>> 3) % SLEEVES.length]) {
    case "horizon": { const y = 30 + ((s >>> 11) % 34); return { background: `radial-gradient(90% 22% at ${gx}% ${y}%, ${G} 0%, transparent 72%), linear-gradient(180deg, ${A} 0%, ${B} ${y}%, ${A} 100%)` }; }
    case "beam": { const p = 28 + ((s >>> 13) % 40); return { background: `linear-gradient(${ang - 90}deg, transparent ${p - 14}%, ${g(67)} ${p}%, transparent ${p + 12}%), linear-gradient(${ang - 90}deg, transparent ${p + 10}%, ${g(33)} ${p + 18}%, transparent ${p + 26}%), radial-gradient(50% 40% at ${gx}% 0%, ${g(53)} 0%, transparent 70%), ${base}` }; }
    case "split": { const p = 38 + ((s >>> 9) % 26); return { background: `radial-gradient(48% 36% at ${gx}% ${gy}%, ${g(80)} 0%, transparent 70%), linear-gradient(${ang}deg, ${A} 0 ${p}%, ${B} ${p}% 100%)` }; }
    case "halo": return { background: `repeating-radial-gradient(circle at ${gx}% ${gy + 10}%, transparent 0 18px, ${g(25)} 19px 20px, transparent 21px 34px), radial-gradient(46% 36% at ${gx}% ${gy + 10}%, ${G} 0%, transparent 70%), ${base}` };
    default: return { background: `radial-gradient(58% 44% at ${gx}% ${gy}%, ${G} 0%, transparent 70%), radial-gradient(42% 34% at ${100 - gx}% ${62 + ((s >>> 4) % 30)}%, ${g(40)} 0%, transparent 72%), ${base}` };
  }
}

/** The line's own rhythm: one bar per syllable (max 24), longer syllables taller, the stressed one
 *  (penultimate of its word) tallest, a wider gap between words. Unique to the words. */
export function Rhythm({ syllables, className }: { syllables: Syllable[]; className?: string }) {
  const H = 28, BW = 4, GAP = 2.5, WGAP = 7;
  const syl = syllables.slice(0, 24);
  if (syl.length === 0) return null;
  const byWord = new Map<number, number[]>();
  syl.forEach((x, i) => byWord.set(x.word, [...(byWord.get(x.word) ?? []), i]));
  const bars: { x: number; y: number; h: number }[] = [];
  let x = 0;
  for (let i = 0; i < syl.length; i += 1) {
    const s = syl[i];
    if (i > 0 && syl[i - 1].word !== s.word) x += WGAP - GAP;
    const letters = s.text.replace(/[^\p{L}]/gu, "").length;
    const idx = byWord.get(s.word) ?? [i];
    const stressed = idx.length > 1 ? idx.indexOf(i) === idx.length - 2 : letters > 2;
    const h = Math.max(BW, Math.min(1, 0.26 + 0.1 * Math.min(5, letters) + (stressed ? 0.24 : 0)) * H);
    bars.push({ x, y: (H - h) / 2, h });
    x += BW + GAP;
  }
  const W = x - GAP;
  return (
    <svg aria-hidden viewBox={`0 0 ${W} ${H}`} width={W} height={H} fill="currentColor" className={className}>
      {bars.map((b, i) => <rect key={i} x={b.x} y={b.y} width={BW} height={b.h} rx={BW / 2} />)}
    </svg>
  );
}

/** Length tier: the words set as large as their length allows. */
export const tierOf = (text: string) => { const n = [...text].length; return n <= 22 ? 0 : n <= 32 ? 1 : n <= 44 ? 2 : 3; };
export const FAN_SIZE = ["text-[length:clamp(19px,11.4cqw,33px)]", "text-[length:clamp(17px,9.6cqw,28px)]", "text-[length:clamp(16px,8.3cqw,24px)]", "text-[length:clamp(15px,7.3cqw,21px)]"];
export const REAL_SIZE = ["text-[length:clamp(22px,13cqw,38px)]", "text-[length:clamp(20px,11cqw,32px)]", "text-[length:clamp(18px,9.6cqw,28px)]", "text-[length:clamp(17px,8.6cqw,25px)]"];

const strip = (v: string) => v.replace(/\s*\(.*\)\s*/g, "").trim();
/** Where the entry comes from, in the owner's voice: the song, the production, the festival, else the Drop title. */
export function sourceOf(drop: DropWithOwner): string {
  const c = drop.config as { mode?: string; song?: string; production?: string; festival?: string };
  if (drop.type === "line") return strip((c.mode === "script" ? c.production : c.song) ?? "") || drop.title;
  if (drop.type === "lineup") return c.festival?.trim() || drop.title;
  return drop.title;
}

/** G2: most-loved order, but no Drop twice within `window` places. Falls back to plain order when it must. */
export function spreadByDrop<T extends { drop: { id: string } }>(items: T[], window = 2): T[] {
  const rest = [...items];
  const out: T[] = [];
  while (rest.length > 0) {
    const recent = out.slice(-window).map((e) => e.drop.id);
    const i = rest.findIndex((e) => !recent.includes(e.drop.id));
    out.push(...rest.splice(i === -1 ? 0 : i, 1));
  }
  return out;
}
