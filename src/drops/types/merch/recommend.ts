/**
 * The `merch` recommender (pure: no DOM, no network, runs in node tests and on the server).
 *
 * Given the Drop's config, the fan's current design, the artist's palette and what fans really
 * voted for in this Drop, it ranks one-tap changes the fan can try:
 *   - colourways: garment + colour pairs from the owner's range, with an ink that reads on them;
 *   - placement: where the print sits and how big, from the print's own shape and ratio;
 *   - inks: the inks that pass the contrast rule (≥ 2.2:1) on the chosen colour;
 *   - crowd: "fans in your city picked…", from real votes on real entries (never invented).
 *
 * Every suggestion is scored with the Drop's own checks (model.ts `feedback`), so a suggestion is
 * held to exactly the rules the fan is. The fan's print (their words or art) is never changed.
 */
import { areaBox, type Side } from "./garment";
import { INKS, SIGN_COLORS, inkName } from "./inks";
import { AREA_LABEL, contrast, feedback, isDark, printLines, type Area, type Garment, type MerchColor, type MerchConfig, type MerchEntry, type MerchPrint } from "./model";
import type { Drop } from "@/lib/types";

/** The Drop's "Readable" check: the ink must reach this contrast on the cloth. */
export const READABLE = 2.2;

export type CrowdPick = { payload: MerchEntry; votes: number };
/**
 * Real votes in this Drop. `city` scope: votes from consenting fans of one city (k-anonymous,
 * from the insights RPC); `room` scope: every vote on the Drop's published entries.
 */
export type Crowd = {
  scope: "city" | "room";
  city: string | null;
  /** True when `city` is the viewer's own city. */
  mine: boolean;
  /** Votes in scope (the denominator of every share). */
  votes: number;
  voters: number | null;
  picks: CrowdPick[];
};

export type RecoInput = {
  config: MerchConfig;
  design: MerchEntry;
  /** The artist's palette (the Drop's cover palette, the owner's accent), hex. */
  palette?: readonly string[];
  /** Who the palette belongs to, for the copy ("in Beach, Please!'s palette"). */
  brand?: string | null;
  /** Published entries (the Fresh check). */
  others?: readonly MerchEntry[];
  parent?: MerchEntry | null;
  crowd?: Crowd | null;
};

export type RecoKind = "colourway" | "placement" | "ink" | "crowd";
export type Score = { passing: number; total: number; score: number };
export type Suggestion = {
  id: string;
  kind: RecoKind;
  title: string;
  /** One short line: why this suits the print, the Drop or the crowd. */
  why: string;
  /** What "Try" applies (the fields it changes). */
  patch: Partial<MerchEntry>;
  /** The design once the patch is applied. */
  entry: MerchEntry;
  checks: Score;
  /** The design already is this. */
  current: boolean;
  meta: { ratio?: number; widthCm?: number; share?: number; votes?: number };
  rank: number;
};

export type Recommendations = {
  current: Score;
  colourways: Suggestion[];
  placements: Suggestion[];
  inks: Suggestion[];
  crowd: { scope: Crowd["scope"]; city: string | null; mine: boolean; votes: number; voters: number | null; headline: string | null; picks: Suggestion[] } | null;
};

// ---------- small helpers ----------

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const GARMENT_LABEL: Record<Garment, string> = { tee: "Tee", "oversized tee": "Oversized tee", "tank top": "Tank top", hoodie: "Hoodie" };
export const garmentName = (g: Garment) => GARMENT_LABEL[g] ?? g;
const pct = (share: number) => `${Math.round(share * 100)}%`;
const ratio1 = (r: number) => `${r.toFixed(1)}:1`;
export const sideOf = (area: Area): Side => (area === "back_full" ? "back" : "front");
const hasSleeves = (g: Garment) => g !== "tank top";
const areasFor = (config: MerchConfig, garment: Garment) => config.print_areas.filter((a) => hasSleeves(garment) || !a.startsWith("sleeve"));
const inPalette = (hex: string, palette: readonly string[]) => palette.some((p) => same(p, hex));
const possessive = (brand: string) => (/s$/i.test(brand) ? `${brand}’` : `${brand}’s`);

export function scoreOf(entry: MerchEntry, input: Pick<RecoInput, "config" | "others" | "parent">): Score {
  const drop = { config: input.config } as Drop<MerchConfig>;
  const result = feedback(entry, drop, { others: [...(input.others ?? [])], parent: input.parent ?? null });
  const passing = result.checks.filter((c) => c.ok).length;
  return { passing, total: result.checks.length, score: result.score ?? Math.round((passing / Math.max(1, result.checks.length)) * 100) };
}

/** Structural equality of the fields a suggestion can change. */
export function sameDesign(a: MerchEntry, b: MerchEntry): boolean {
  return a.garment === b.garment && same(a.color.hex, b.color.hex) && a.placement.join() === b.placement.join()
    && Math.abs(a.scale - b.scale) < 0.011 && a.print.colors.map((c) => c.toLowerCase()).join() === b.print.colors.map((c) => c.toLowerCase()).join();
}

// ---------- inks ----------

/** The weakest contrast of the inks that matter for this print (text: every line's ink; pattern: both). */
export function readability(print: MerchPrint, cloth: string): number {
  if (print.kind === "design_entry") return Infinity;
  const used = print.kind === "text" ? print.colors.slice(0, Math.max(1, Math.min(printLines(print).length, print.colors.length))) : print.colors.slice(0, 2);
  return Math.min(...(used.length ? used : ["#111111"]).map((c) => contrast(c, cloth)));
}

/** Inks that read on this cloth, best first: the artist's palette, then a confident margin, then contrast. */
export function readableInks(cloth: string, palette: readonly string[] = []): { hex: string; ratio: number }[] {
  return INKS.filter((i) => !same(i, cloth))
    .map((hex) => ({ hex: hex as string, ratio: contrast(hex, cloth) }))
    .filter((i) => i.ratio >= READABLE)
    .sort((a, b) => inkRank(b, palette) - inkRank(a, palette));
}
const inkRank = (i: { hex: string; ratio: number }, palette: readonly string[]) =>
  (inPalette(i.hex, palette) ? 1 : 0) + (i.ratio >= 4.5 ? 1.5 : i.ratio >= 3 ? 0.8 : 0) + Math.min(i.ratio, 12) / 12;

/** Contrast at which the fan's own ink is kept on a new cloth (a clear margin over the 2.2 rule). */
/** What a suggestion must clear: a margin over the 2.2:1 rule, the tools' "≥ 3:1" bar. */
export const KEEP = 3;

/**
 * The print's inks on a new cloth: keeps every ink that reads with a margin, swaps the ones that
 * fade for the best readable ink. The NIBIRU sign keeps its own three inks.
 */
export function inksOn(print: MerchPrint, cloth: string, palette: readonly string[] = []): MerchPrint {
  if (print.kind === "design_entry") return { ...print, colors: [...SIGN_COLORS] };
  const options = readableInks(cloth, palette);
  const first = print.colors[0] && contrast(print.colors[0], cloth) >= KEEP ? print.colors[0] : options[0]?.hex ?? (isDark(cloth) ? "#F7F5F0" : "#111111");
  const second0 = print.colors[1] ?? first;
  const second = print.kind === "text" && same(second0, print.colors[0] ?? "") ? first
    : contrast(second0, cloth) >= KEEP ? second0 : options.find((o) => !same(o.hex, first))?.hex ?? first;
  return { ...print, colors: [first, second] };
}

/** The print with `ink` as its main ink, keeping the second ink if it still reads. */
function withInk(print: MerchPrint, ink: string, cloth: string, palette: readonly string[]): MerchPrint {
  const second0 = print.colors[1] ?? ink;
  const keep = print.kind === "text" ? ink : second0;
  const second = !same(keep, cloth) && contrast(keep, cloth) >= KEEP && !(print.kind === "pattern" && same(keep, ink))
    ? keep
    : print.kind === "text" ? ink : readableInks(cloth, palette).find((o) => !same(o.hex, ink))?.hex ?? ink;
  return { ...print, colors: [ink, second] };
}

// ---------- the print's shape ----------

/** Average glyph width per em of each lettering (Big Shoulders is condensed, Inter Black is wide). */
const GLYPH: Record<string, number> = { "Grotesk Black": 0.64, "Condensed Bold": 0.42, Mono: 0.6, Script: 0.46, "Serif Italic": 0.5 };

export type PrintShape = { kind: MerchPrint["kind"]; lines: number; chars: number; ratio: number };

/** Width ÷ height of the print as drawn (garment.ts): lettering from its lines, art is square, the sign is wide. */
export function printShape(print: MerchPrint): PrintShape {
  if (print.kind === "pattern") return { kind: "pattern", lines: 0, chars: 0, ratio: 1 };
  if (print.kind === "design_entry") return { kind: "design_entry", lines: 0, chars: 0, ratio: 2.4 };
  const lines = printLines(print);
  const chars = Math.max(0, ...lines.map((l) => [...l.trim()].length));
  const n = Math.max(1, lines.length);
  return { kind: "text", lines: lines.length, chars, ratio: chars === 0 ? 1 : (chars * (GLYPH[print.font] ?? 0.58)) / (n * 1.08) };
}

/** The snap sizes per area (the tools' Small / Medium / Large). */
export const SIZES: Record<Area, readonly number[]> = {
  left_chest: [0.25, 0.32, 0.4], front_center: [0.55, 0.7, 0.85], back_full: [0.55, 0.7, 0.85], sleeve_left: [0.6], sleeve_right: [0.6],
};
export type SizeName = "small" | "medium" | "large";
export function sizeScale(area: Area, size: SizeName): number {
  const list = SIZES[area];
  return list[Math.min(list.length - 1, size === "small" ? 0 : size === "medium" ? 1 : 2)];
}

/** Print widths that read well, in mm (screen-printing norms: a chest logo ~9 cm, a full front ~28 cm, a back ~33 cm). */
const TARGET_W: Record<Area, number> = { left_chest: 90, front_center: 280, back_full: 330, sleeve_left: 80, sleeve_right: 80 };

/** How the print fills an area: printed size in mm (garment units are mm), the letter height, and the fill. */
export function fitIn(entry: MerchEntry, area: Area, scale: number) {
  const box = areaBox(entry.garment, area, sideOf(area), scale);
  if (!box) return null;
  const shape = printShape(entry.print);
  const boxRatio = box.w / box.h;
  // The print is fitted inside the box keeping its ratio (garment.ts fitText / the square art / the sign).
  const w = shape.ratio >= boxRatio ? box.w : box.h * shape.ratio;
  const h = shape.ratio >= boxRatio ? box.w / shape.ratio : box.h;
  const fill = Math.min(shape.ratio / boxRatio, boxRatio / shape.ratio);
  const letter = shape.kind === "text" && shape.lines > 0 ? (h / shape.lines / 1.08) * 0.72 : null;
  return { w, h, fill, letter, box };
}

/** The snap size whose printed width is closest to what reads well there. */
export function bestScale(entry: MerchEntry, area: Area): number {
  let best = SIZES[area][0];
  let gap = Infinity;
  for (const s of SIZES[area]) {
    const f = fitIn(entry, area, s);
    if (!f) continue;
    const g = Math.abs(f.w - TARGET_W[area]) + (f.letter !== null && f.letter < 12 ? (12 - f.letter) * 8 : 0);
    if (g < gap) { gap = g; best = s; }
  }
  return best;
}

const cm = (mm: number) => Math.max(1, Math.round(mm / 10));

// ---------- crowd ----------

type Share = { key: string; votes: number; share: number };
function shares(picks: readonly CrowdPick[], keyOf: (p: MerchEntry) => string, total: number): Map<string, Share> {
  const out = new Map<string, Share>();
  for (const p of picks) {
    const key = keyOf(p.payload);
    const prev = out.get(key)?.votes ?? 0;
    out.set(key, { key, votes: prev + p.votes, share: 0 });
  }
  for (const s of out.values()) s.share = total > 0 ? s.votes / total : 0;
  return out;
}

/** "Bucharest’s votes" or "the votes here". */
const votesOf = (crowd: Crowd) => (crowd.scope === "city" && crowd.city ? `${crowd.city}’s votes` : "the votes here");

// ---------- the recommender ----------

function suggestion(kind: RecoKind, id: string, title: string, why: string, patch: Partial<MerchEntry>, input: RecoInput, meta: Suggestion["meta"], rank: number): Suggestion {
  const entry: MerchEntry = { ...input.design, ...patch, print: patch.print ?? input.design.print };
  return { id, kind, title, why, patch, entry, checks: scoreOf(entry, input), current: sameDesign(entry, input.design), meta, rank };
}

/** Garment + colour pairs from the owner's range, each with an ink that reads on it. */
export function colourways(input: RecoInput, limit = 3): Suggestion[] {
  const { config, design } = input;
  const palette = input.palette ?? [];
  const crowd = input.crowd && input.crowd.votes > 0 ? input.crowd : null;
  const byColour = crowd ? shares(crowd.picks, (p) => p.color.hex.toLowerCase(), crowd.votes) : new Map<string, Share>();
  const byGarment = crowd ? shares(crowd.picks, (p) => p.garment, crowd.votes) : new Map<string, Share>();
  const out: Suggestion[] = [];
  for (const garment of config.garments) {
    for (const color of config.colors_allowed) {
      if (garment === design.garment && same(color.hex, design.color.hex)) continue;
      const print = inksOn(design.print, color.hex, palette);
      const placement = hasSleeves(garment) ? design.placement : design.placement.filter((a) => !a.startsWith("sleeve"));
      const patch: Partial<MerchEntry> = { garment, color, print, placement: (placement.length ? placement : ["front_center"]) as Area[] };
      const read = readability(print, color.hex);
      // A colourway is offered only with a clear margin over the rule (the tools' "≥ 3:1" bar).
      if (read < KEEP) continue;
      const colourShare = byColour.get(color.hex.toLowerCase())?.share ?? 0;
      const garmentShare = byGarment.get(garment)?.share ?? 0;
      const ink = print.colors[0];
      const inkChanged = !same(ink, design.print.colors[0] ?? "");
      const reasons: string[] = [];
      if (design.print.kind === "design_entry") reasons.push(isDark(color.hex) ? "The sign’s inks glow on a dark cloth" : "The sign’s inks pop on a light cloth");
      else {
        const used = [...new Set(print.colors.slice(0, print.kind === "text" ? Math.max(1, printLines(print).length) : 2).map((c) => c.toLowerCase()))];
        const names = used.map((c) => inkName(c)).join(" and ");
        reasons.push(used.length > 1 ? `${names} inks read ${ratio1(read)} or more on ${color.name}`
          : `${inkChanged ? `${inkName(ink)} ink` : "Your ink"} reads ${ratio1(read)} on ${color.name}`);
      }
      if (inPalette(color.hex, palette) && input.brand) reasons.push(`${color.name} is in ${possessive(input.brand)} palette`);
      if (crowd && colourShare >= 0.15) reasons.push(`${color.name} got ${pct(colourShare)} of ${votesOf(crowd)}`);
      const rank = (Number.isFinite(read) ? Math.min(read, 10) / 10 : 0.6) * 0.8
        + (inPalette(color.hex, palette) ? 0.35 : 0) + (inPalette(ink, palette) ? 0.1 : 0)
        + colourShare * 0.9 + garmentShare * 0.3 - (garment !== design.garment ? 0.25 : 0) - (read < READABLE ? 2 : 0);
      out.push(suggestion("colourway", `colourway:${garment}:${color.hex}`,
        `${color.name} ${garmentName(garment).toLowerCase()}${design.print.kind === "design_entry" ? "" : ` · ${inkName(ink).toLowerCase()} ink`}`,
        reasons.slice(0, 2).join(" · "), patch, input, { ratio: Number.isFinite(read) ? read : undefined, share: colourShare || undefined }, rank));
    }
  }
  // Diverse: one per colour first, garments other than the fan's only when they earn it.
  out.sort((a, b) => b.checks.passing - a.checks.passing || b.rank - a.rank);
  const picked: Suggestion[] = [];
  const colours = new Set<string>();
  for (const s of out) {
    const key = s.entry.color.hex.toLowerCase();
    if (colours.has(key)) continue;
    colours.add(key);
    picked.push(s);
    if (picked.length === limit) break;
  }
  return picked;
}

/** Where the print should sit and how big, from its shape (lines, length, ratio) and the garment. */
export function placements(input: RecoInput, limit = 3): Suggestion[] {
  const { config, design } = input;
  const shape = printShape(design.print);
  const crowd = input.crowd && input.crowd.votes > 0 ? input.crowd : null;
  const byArea = crowd ? shares(crowd.picks, (p) => p.placement[0], crowd.votes) : new Map<string, Share>();
  const hasPrint = shape.kind !== "text" || shape.lines > 0;
  const out: Suggestion[] = [];
  for (const area of areasFor(config, design.garment)) {
    const scale = bestScale(design, area);
    const fit = fitIn(design, area, scale);
    if (!fit) continue;
    const reasons: string[] = [];
    let prior = 0;
    if (shape.kind === "design_entry") {
      prior = area === "left_chest" ? 0.6 : area === "front_center" ? 0.3 : area === "back_full" ? 0.15 : -0.3;
      if (area === "left_chest") reasons.push("A sign reads best small on the chest");
    } else if (shape.kind === "pattern") {
      prior = area === "front_center" ? 0.5 : area === "back_full" ? 0.45 : area === "left_chest" ? 0.1 : -0.4;
      if (area === "front_center" || area === "back_full") reasons.push(`Square art fills the ${AREA_LABEL[area].toLowerCase()}`);
    } else if (hasPrint) {
      const long = shape.chars > 14;
      if (shape.lines >= 2) prior = area === "back_full" ? 0.55 : area === "front_center" ? 0.45 : area === "left_chest" ? 0 : -0.5;
      else if (shape.chars <= 10) prior = area === "left_chest" ? 0.45 : area.startsWith("sleeve") ? 0.35 : area === "front_center" ? 0.3 : 0.2;
      else prior = area === "front_center" ? 0.45 : area === "back_full" ? 0.4 : area === "left_chest" ? (long ? -0.2 : 0.15) : long ? -0.4 : 0.05;
      if (shape.lines >= 2 && (area === "back_full" || area === "front_center")) reasons.push(`Your ${shape.lines} lines stack into a block that fills the ${AREA_LABEL[area].toLowerCase()}`);
      else if (shape.lines === 1 && area.startsWith("sleeve") && shape.chars <= 10) reasons.push("A short word runs down the sleeve like a stripe");
      else if (shape.lines === 1 && area === "left_chest" && shape.chars <= 10) reasons.push("A short word sits neatly on the chest");
    }
    if (!reasons.length) reasons.push(AREA_WHY[area] ?? "Another spot from the owner's list");
    // The width is in the title; the letter height is what tells you if it reads.
    if (fit.letter !== null) reasons.push(`letters ${cm(fit.letter)} cm tall`);
    const share = byArea.get(area)?.share ?? 0;
    if (crowd && share >= 0.2) reasons.push(`${area === "left_chest" ? "chest" : AREA_LABEL[area].toLowerCase()} prints got ${pct(share)} of ${votesOf(crowd)}`);
    // Letters under 1 cm don't read from a metre away: such a spot is only offered if nothing else fits.
    const tooSmall = fit.letter !== null && fit.letter < 10;
    const rank = prior + fit.fill * 0.6 + share * 0.5 - (tooSmall ? 2 : 0);
    const label = area === "left_chest" ? "Chest" : AREA_LABEL[area];
    out.push(suggestion("placement", `placement:${area}:${scale}`, `${label}, ${cm(fit.w)} cm wide`,
      reasons.slice(0, 2).join(" · ").replace(/^./, (c) => c.toUpperCase()), { placement: [area], scale }, input,
      { widthCm: cm(fit.w), share: share || undefined }, rank));
  }
  out.sort((a, b) => b.rank - a.rank);
  const readable = out.filter((s) => s.rank > -1);
  return (readable.length ? readable : out).slice(0, limit);
}

/** Inks that pass the contrast rule on the chosen colour, best first. */
/** Why a spot, when the print's shape gives no sharper reason. */
const AREA_WHY: Partial<Record<Area, string>> = {
  front_center: "The front is what people see first",
  back_full: "In a crowd, the back is what people read",
  left_chest: "A small crest over the heart",
  sleeve_left: "A detail people catch side-on",
  sleeve_right: "A detail people catch side-on",
};

export function inks(input: RecoInput, limit = 3): Suggestion[] {
  const { design } = input;
  if (design.print.kind === "design_entry") return [];
  const palette = input.palette ?? [];
  const cloth = design.color.hex;
  // Offered with a margin over the 2.2:1 rule, like the colourways.
  return readableInks(cloth, palette)
    .filter((i) => i.ratio >= KEEP && !same(i.hex, design.print.colors[0] ?? ""))
    .slice(0, limit)
    .map((i, n) => {
      const print = withInk(design.print, i.hex, cloth, palette);
      const reasons = [`Reads ${ratio1(i.ratio)} on ${design.color.name}`];
      if (inPalette(i.hex, palette) && input.brand) reasons.push(`in ${possessive(input.brand)} palette`);
      else if (i.ratio >= 7) reasons.push("sharp from across the field");
      return suggestion("ink", `ink:${i.hex}`, `${inkName(i.hex)} ink`, reasons.join(" · "), { print }, input, { ratio: i.ratio }, -n);
    });
}

/** "Fans in your city picked…": the looks real votes went to, put on the fan's own print. */
export function crowdPicks(input: RecoInput, limit = 3): Recommendations["crowd"] {
  const crowd = input.crowd;
  if (!crowd) return null;
  const { config, design } = input;
  const palette = input.palette ?? [];
  const seen = new Set<string>();
  const picks: Suggestion[] = [];
  const sorted = [...crowd.picks].sort((a, b) => b.votes - a.votes);
  for (const p of sorted) {
    const area = (p.payload.placement[0] ?? "front_center") as Area;
    const allowedColour = config.colors_allowed.find((c) => same(c.hex, p.payload.color.hex));
    if (!config.garments.includes(p.payload.garment) || !allowedColour || !config.print_areas.includes(area)) continue;
    if (!hasSleeves(p.payload.garment) && area.startsWith("sleeve")) continue;
    const key = `${p.payload.garment}|${allowedColour.hex.toLowerCase()}|${area}`;
    if (seen.has(key)) {
      const prev = picks.find((s) => s.id === `crowd:${key}`);
      if (prev) prev.meta.votes = (prev.meta.votes ?? 0) + p.votes;
      continue;
    }
    seen.add(key);
    const color: MerchColor = allowedColour;
    const print = inksOn(design.print, color.hex, palette);
    const patch: Partial<MerchEntry> = { garment: p.payload.garment, color, print, placement: [area], scale: p.payload.scale };
    picks.push(suggestion("crowd", `crowd:${key}`,
      `${color.name} ${garmentName(p.payload.garment).toLowerCase()}, ${area === "left_chest" ? "chest" : AREA_LABEL[area].toLowerCase()} print`,
      "", patch, input, { votes: p.votes }, p.votes));
  }
  for (const s of picks) {
    const share = crowd.votes > 0 ? (s.meta.votes ?? 0) / crowd.votes : 0;
    s.meta.share = share;
    s.why = `${pct(share)} of ${crowd.scope === "city" && crowd.city ? `${crowd.city}’s` : "the"} votes went to this look`;
    s.rank = share;
  }
  picks.sort((a, b) => b.rank - a.rank);
  return { scope: crowd.scope, city: crowd.city, mine: crowd.mine, votes: crowd.votes, voters: crowd.voters, headline: crowdHeadline(crowd), picks: picks.slice(0, limit) };
}

/** One sentence of what the crowd leans to: cloth and placement, as shares of every vote in scope. */
export function crowdHeadline(crowd: Crowd): string | null {
  if (crowd.votes <= 0 || crowd.picks.length === 0) return null;
  const who = crowd.scope === "city" && crowd.city ? `Fans in ${crowd.city}` : "Fans in this Drop";
  // Shares are taken over the votes we can see. A city's list is its top looks only (Insights
  // returns 5), so then the headline says so instead of dividing a part by the whole.
  const counted = crowd.picks.reduce((n, p) => n + p.votes, 0);
  if (counted <= 0) return null;
  const whole = counted >= crowd.votes * 0.98;
  const dark = crowd.picks.filter((p) => isDark(p.payload.color.hex)).reduce((n, p) => n + p.votes, 0);
  const cloth = dark * 2 >= counted ? { word: "dark", votes: dark } : { word: "light", votes: counted - dark };
  const area = [...shares(crowd.picks, (p) => p.placement[0], counted).values()].sort((a, b) => b.votes - a.votes)[0];
  const where = area ? (area.key === "left_chest" ? "chest" : AREA_LABEL[area.key]?.toLowerCase() ?? area.key) : null;
  const tail = `${pct(cloth.votes / counted)} on ${cloth.word} cloth${where && area.share >= 0.25 ? `, ${pct(area.share)} ${where} prints` : ""}`;
  if (whole) return `${who}: of their ${counted} vote${counted === 1 ? "" : "s"}, ${tail}.`;
  return `${who}: their ${crowd.picks.length} most-voted looks hold ${counted} of ${crowd.votes} votes, ${tail}.`;
}

export function recommend(input: RecoInput): Recommendations {
  return {
    current: scoreOf(input.design, input),
    colourways: colourways(input),
    placements: placements(input),
    inks: inks(input),
    crowd: crowdPicks(input),
  };
}

// ---------- the rules fallback for Spark ----------

export type RuleVariant = Suggestion & { variant: true };

/**
 * When the AI is off: a critique from the Drop's checks and 3 variants from the rules above
 * (the best colourway, the best placement, and what the crowd picked or a bolder colourway).
 * Labelled as rules in the UI; nothing here pretends to be the model.
 */
export function rulesFallback(input: RecoInput): { critique: string; variants: Suggestion[] } {
  const recs = recommend(input);
  const drop = { config: input.config } as Drop<MerchConfig>;
  const checks = feedback(input.design, drop, { others: [...(input.others ?? [])], parent: input.parent ?? null }).checks;
  const failing = checks.filter((c) => !c.ok);
  const shape = printShape(input.design.print);
  const fit = fitIn(input.design, input.design.placement[0], input.design.scale);
  const parts: string[] = [];
  if (failing.length) parts.push(`${failing.length} of ${checks.length} checks still to pass: ${failing.map((c) => `${c.label.toLowerCase()} (${c.hint.replace(/\.$/, "").toLowerCase()})`).join("; ")}.`);
  else parts.push(`All ${checks.length} checks pass.`);
  if (input.design.print.kind !== "design_entry") {
    const read = readability(input.design.print, input.design.color.hex);
    const on = input.design.color.name;
    // Lettering is what the Readable check measures; for art, say how its palest colour carries.
    if (!Number.isFinite(read)) { /* nothing to measure */ } else if (input.design.print.kind === "text") {
      parts.push(read >= 4.5 ? `Your ink reads ${ratio1(read)} on ${on}, sharp.` : read >= READABLE ? `Your ink reads ${ratio1(read)} on ${on}: just enough.` : `Your ink reads only ${ratio1(read)} on ${on}.`);
    } else {
      parts.push(read >= KEEP ? `The art’s colours read at least ${ratio1(read)} on ${on}.` : `The art’s palest colour reads only ${ratio1(read)} on ${on}: a cloth with more contrast makes it carry further.`);
    }
  }
  if (fit && shape.kind === "text" && fit.letter !== null) parts.push(`On the ${AREA_LABEL[input.design.placement[0]].toLowerCase()} it prints ${cm(fit.w)} cm wide with letters ${cm(fit.letter)} cm tall.`);
  const variants: Suggestion[] = [];
  const add = (s: Suggestion | undefined) => {
    if (!s || s.current || variants.some((v) => sameDesign(v.entry, s.entry))) return;
    variants.push(s);
  };
  // The best colourway, then the best placement it doesn't already have, then the crowd's look.
  add(recs.colourways.find((s) => s.checks.passing === s.checks.total) ?? recs.colourways[0]);
  add(recs.placements.find((s) => !s.current));
  add(recs.crowd?.picks.find((s) => !s.current));
  for (const s of [...recs.colourways, ...recs.placements, ...recs.inks]) if (variants.length < 3) add(s);
  return { critique: parts.join(" "), variants: variants.slice(0, 3) };
}

// ---------- applying an AI variant ----------

export type VariantChoice = { garment: string; colour: string; placement: string; size: SizeName; ink: string };

/**
 * Builds the design for one variant the model chose (garment, colour, placement, size, ink: names
 * from the enums it was given) on the fan's own print. Null when a choice is outside the owner's
 * range (the route drops that variant rather than "fixing" what the model said).
 */
export function applyChoice(design: MerchEntry, config: MerchConfig, choice: VariantChoice, inkHex: string | null, palette: readonly string[] = []): MerchEntry | null {
  const garment = config.garments.find((g) => g === choice.garment);
  const color = config.colors_allowed.find((c) => c.name.toLowerCase() === choice.colour.trim().toLowerCase());
  const area = config.print_areas.find((a) => a === choice.placement);
  if (!garment || !color || !area || (!hasSleeves(garment) && area.startsWith("sleeve"))) return null;
  const print = design.print.kind === "design_entry" || !inkHex ? inksOn(design.print, color.hex, palette) : withInk(design.print, inkHex, color.hex, palette);
  return { ...design, garment, color, print, placement: [area], scale: sizeScale(area, choice.size) };
}

/** The design in words, for the model and for screen readers. */
export function describeDesign(design: MerchEntry): string {
  const area = design.placement[0];
  const fit = fitIn(design, area, design.scale);
  const what = design.print.kind === "text"
    ? (printLines(design.print).length ? `the lettering “${printLines(design.print).join(" / ")}” in ${design.print.font}` : "no lettering yet")
    : design.print.kind === "pattern" ? `the poster art “${design.print.pattern ?? "Sunburst"}”` : "the fans’ NIBIRU sign";
  const inkText = design.print.kind === "design_entry" ? "in its own three inks" : `in ${inkName(design.print.colors[0] ?? "#111111")} ink${design.print.colors[1] && !same(design.print.colors[1], design.print.colors[0] ?? "") ? ` with ${inkName(design.print.colors[1])}` : ""}`;
  return `${design.color.name} ${garmentName(design.garment).toLowerCase()}, ${what} ${inkText}, on the ${AREA_LABEL[area].toLowerCase()}${fit ? ` at ${cm(fit.w)} cm wide` : ""}`;
}
