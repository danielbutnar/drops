/**
 * A Drop's own art, made with no designer (Daniel 13 Dec 03:21: every artist and brand gets a For
 * You card as good as the seeded ones). /open derives it from the owner's mark (its colours), the
 * Drop's type and the ask, and stores it in drops.cover.art. Every surface draws a Drop through the
 * same `art` utility (globals.css) via artProps(): a seeded Drop without cover.art keeps its type
 * palette and owner photo; a new one gets its palette, its photo or its owner's mark, and a motion.
 *
 * Pure and client-safe: the wizard derives, the cards read.
 */

export type ArtMotion = "drift" | "pulse" | "still";
export type CoverArt = {
  v: 1;
  /** The gradient: deep start, mid, and the light leak (hex). */
  a: string;
  b: string;
  glow: string;
  motion: ArtMotion;
  /** Where the palette came from: the owner's mark, an uploaded photo, or the ask and type. */
  from: "mark" | "photo" | "ask";
  /** A photo in the owner's own avatars folder ("<owner id>/cover-….webp"), cropped at `focus`. */
  photo?: string;
  /** The photo's point of interest, in % of its width and height (the card crops around it). */
  focus?: [number, number];
  /** No photo and the owner has no mark: their name drawn as a wordmark in the art. */
  wordmark?: boolean;
};

const HEX = /^#[0-9a-f]{6}$/i;
const PHOTO = /^[0-9a-f-]{36}\/[\w.-]+\.(webp|jpe?g|png)$/i;
const clampPct = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(Math.max(n, 0), 100) : 50);

/** drops.cover.art, validated; a photo must sit in the owner's own folder. Null when absent or bad. */
export function coverArtOf(drop: { cover?: unknown; owner_id?: string | null; owner?: { id?: string } | null }): CoverArt | null {
  const cover = drop.cover && typeof drop.cover === "object" ? (drop.cover as Record<string, unknown>) : null;
  const raw = cover?.art && typeof cover.art === "object" ? (cover.art as Record<string, unknown>) : null;
  if (!raw || raw.v !== 1) return null;
  const { a, b, glow } = raw;
  if (typeof a !== "string" || typeof b !== "string" || typeof glow !== "string" || !HEX.test(a) || !HEX.test(b) || !HEX.test(glow)) return null;
  const owner = drop.owner_id ?? drop.owner?.id ?? "";
  const photo = typeof raw.photo === "string" && PHOTO.test(raw.photo) && owner !== "" && raw.photo.startsWith(`${owner}/`) ? raw.photo : undefined;
  const focus = Array.isArray(raw.focus) ? ([clampPct(raw.focus[0]), clampPct(raw.focus[1])] as [number, number]) : undefined;
  const motion: ArtMotion = raw.motion === "pulse" || raw.motion === "still" ? raw.motion : "drift";
  const from = raw.from === "mark" || raw.from === "photo" ? raw.from : "ask";
  return { v: 1, a, b, glow, motion, from, ...(photo ? { photo, ...(focus ? { focus } : {}) } : {}), ...(raw.wordmark === true ? { wordmark: true } : {}) };
}

// --- colour -------------------------------------------------------------------------------------------

type Hsl = { h: number; s: number; l: number };

export function hexToHsl(hex: string): Hsl {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

export function hslToHex({ h, s, l }: Hsl): string {
  const hue = ((h % 360) + 360) % 360;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return `#${[f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

/** The type's own hue (globals.css [data-type]): a new Drop keeps its family when nothing else speaks. */
const TYPE_HUE: Record<string, number> = { song_title: 258, lineup: 175, choice: 312, design: 140, merch: 40, video_moment: 200, line: 220 };

/** Words in the ask (English and Romanian) that set the mood's hue and motion. */
const ASK_MOODS: { re: RegExp; hue: number; motion: ArtMotion }[] = [
  { re: /\b(night|neon|club|party|rave|techno|dance|noapte|petrecere|dans)/i, hue: 276, motion: "pulse" },
  { re: /\b(summer|sun|sunset|beach|tropical|vara|vară|soare|plaj|apus)/i, hue: 16, motion: "drift" },
  { re: /\b(sea|ocean|wave|water|surf|blue|mare|val|apă|apa|albastr)/i, hue: 205, motion: "drift" },
  { re: /\b(forest|green|nature|eco|garden|mint|pădur|padur|verde|natur)/i, hue: 148, motion: "drift" },
  { re: /\b(love|heart|fire|red|cherry|berry|strawberr|iubire|inim|foc|roș|ros|cireș|capsun|căpșun)/i, hue: 348, motion: "pulse" },
  { re: /\b(gold|luxury|premium|coffee|caramel|honey|aur|cafea|miere)/i, hue: 38, motion: "still" },
  { re: /\b(winter|ice|snow|frost|christmas|iarn|gheaț|gheat|zăpad|zapad|crăciun|craciun)/i, hue: 208, motion: "still" },
  { re: /\b(lemon|citrus|lime|yuzu|lămâi|lamai)/i, hue: 62, motion: "drift" },
  { re: /\b(festival|stage|live|concert|tour|derby|stadium|match|scen|turneu|meci)/i, hue: 262, motion: "pulse" },
];

function hashHue(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  return (h >>> 0) % 360;
}

/** A colour that can carry a palette: saturated enough and not near white or black. */
function usable(c: Hsl): boolean {
  return c.s >= 0.28 && c.l >= 0.12 && c.l <= 0.85;
}

/**
 * The art from what we know. Mark colours (the owner's logo or photo, sampled by the browser) lead;
 * then the ask's mood words; then the type's hue turned by the owner's handle, so two brands on the
 * same type still differ. Tones stay deep (as the seeded palettes) so bone text reads on them.
 */
export function deriveArt(input: { type: string; title: string; brief: string; handle: string; markColors?: string[]; photoColors?: string[]; accent?: string | null }): Omit<CoverArt, "photo" | "focus" | "wordmark"> {
  const ask = `${input.title} ${input.brief}`;
  const mood = ASK_MOODS.find((m) => m.re.test(ask));
  const pick = (colors?: string[]) => (colors ?? []).filter((c) => HEX.test(c)).map(hexToHsl).find(usable) ?? null;
  const photo = pick(input.photoColors);
  const mark = pick(input.markColors) ?? (input.accent && HEX.test(input.accent) && usable(hexToHsl(input.accent)) ? hexToHsl(input.accent) : null);
  const typeHue = TYPE_HUE[input.type] ?? 258;
  const hue = photo ? photo.h : mark ? mark.h : mood ? mood.hue : typeHue + ((hashHue(input.handle) % 70) - 35);
  const from: CoverArt["from"] = photo ? "photo" : mark ? "mark" : "ask";
  // A warm yellow goes muddy when deep: lean it to amber.
  const h = hue > 48 && hue < 75 ? hue - 10 : hue;
  return {
    v: 1,
    a: readable({ h, s: 0.68, l: 0.1 }, 12),
    b: readable({ h: h + 8, s: 0.52, l: 0.3 }, 5),
    glow: readable({ h: h + 18, s: 0.48, l: 0.44 }, 2.6),
    motion: mood?.motion ?? "drift",
    from,
  };
}

/** WCAG relative luminance of a hex colour. */
function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const CREAM_LUMINANCE = luminance("#F4F1EA");

/** The colour, darkened until bone text on it reaches `min`:1 (yellows and greens are bright). */
function readable(c: Hsl, min: number): string {
  let hex = hslToHex(c);
  for (let l = c.l; (CREAM_LUMINANCE + 0.05) / (luminance(hex) + 0.05) < min && l > 0.04; l -= 0.02) hex = hslToHex({ ...c, l });
  return hex;
}

/** The art's CSS variables, inline (they win over the [data-type] palette on the same element). */
export function artStyleVars(art: Pick<CoverArt, "a" | "b" | "glow">): Record<string, string> {
  return { "--art-a": art.a, "--art-b": art.b, "--art-glow": art.glow };
}

/**
 * The owner's name as a mark, for an owner with no logo or photo: cream capitals on black (the
 * art's logo layer screens the black away), fitted to the tile whatever the font.
 */
export function wordmarkUrl(name: string): string {
  const words = name.trim().toUpperCase().replace(/[^\p{L}\p{N}&' .-]/gu, "").split(/\s+/).filter(Boolean);
  const text = words.join(" ") || "DROPS";
  const lines = text.length > 11 && words.length > 1
    ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")]
    : [text];
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/'/g, "&apos;");
  const rows = lines.map((line, i) => {
    const y = lines.length === 1 ? 118 : 96 + i * 62;
    const size = lines.length === 1 ? 70 : 54;
    const width = Math.min(176, Math.max(60, line.length * size * 0.56));
    return `<text x='100' y='${y}' text-anchor='middle' font-family='Anton, Impact, Arial Narrow, Arial Black, sans-serif' font-weight='700' font-size='${size}' letter-spacing='1' textLength='${width}' lengthAdjust='spacingAndGlyphs' fill='%23F4F1EA'>${esc(line)}</text>`;
  }).join("");
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><rect width='200' height='200' fill='%23000'/>${rows}<path d='M70 ${lines.length === 1 ? 140 : 150}h60' stroke='%23F4F1EA' stroke-width='3'/></svg>`;
  return `url("data:image/svg+xml,${svg.replace(/"/g, "'").replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/\s+/g, " ")}")`;
}
