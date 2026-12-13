/**
 * `design` data: a parametric design for a physical object (the NIBIRU entrance sign). The
 * owner locks some dimensions (the text, the aspect) and opens others (shape, colours,
 * lettering, pattern, animation). Entries are parameters, never files. Shapes from seed/content.json.
 */
import { z } from "zod";
import { creditRoll, isDemoConcept } from "@/drops/types/shared/credits";
import { hash, squash } from "@/drops/types/shared/text";
import type { ChainLink, ClipKind, ClipScene, FeedbackCheck, FeedbackContext, FeedbackResult } from "@/drops/types/types";
import type { Drop, Entry } from "@/lib/types";

const text = (max: number) => z.string().trim().max(max);
const HEX = /^#[0-9a-f]{6}$/i;
const hex = (fallback: string) => z.string().regex(HEX).catch(fallback).default(fallback);

export const DIMENSIONS = ["shape", "colors", "lettering", "pattern", "animation"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export const SHAPES = ["ellipse_ring", "wave_line", "arrow", "none"] as const;
export const LETTERING = ["wide_geometric", "neon_tube", "grotesk", "stencil_custom", "rounded", "retro_script"] as const;
export const PATTERNS = ["starfield", "sound_wave", "concentric_waves", "bulbs", "none"] as const;
export const ANIMATIONS = ["none", "pulse", "orbit", "scan", "wave", "bpm_sync"] as const;

/** The real object a design dresses: one design language, many objects (the entry stays the same JSON). */
export const OBJECT_MODELS = ["sign", "globe", "stage"] as const;
export type ObjectModel = (typeof OBJECT_MODELS)[number];

export const configSchema = z.object({
  object: text(120).default("Entrance sign"),
  model: z.enum(OBJECT_MODELS).catch("sign").default("sign"),
  locked: z.object({ text: text(24).default("NIBIRU"), aspect: text(8).default("5:1") }).catch({ text: "NIBIRU", aspect: "5:1" }).default({ text: "NIBIRU", aspect: "5:1" }),
  open: z.array(z.string()).catch([...DIMENSIONS]).default([...DIMENSIONS])
    .transform((list) => DIMENSIONS.filter((d) => list.includes(d))),
  palette_limit: z.number().int().min(2).max(4).catch(4).default(4),
  animation_options: z.array(z.string()).catch([...ANIMATIONS]).default([...ANIMATIONS])
    .transform((list) => { const ok = ANIMATIONS.filter((a) => list.includes(a)); return ok.length ? ok : ["none" as const]; }),
  mockups: z.array(text(60)).catch([]).default(["entrance sign at dusk", "festival wristband", "poster"]),
});
export type DesignConfig = z.infer<typeof configSchema>;

export const entrySchema = z.object({
  name: text(40).min(1),
  shape: z.object({
    kind: text(24).catch("ellipse_ring").default("ellipse_ring"),
    tilt_deg: z.number().min(-45).max(45).catch(18).default(18),
    stroke: z.number().min(1).max(14).catch(6).default(6),
    ring_over_letters: z.boolean().catch(false).default(false),
  }).catch({ kind: "ellipse_ring", tilt_deg: 18, stroke: 6, ring_over_letters: false }),
  colors: z.object({
    background: hex("#0B0B2B"), primary: hex("#7A5CFF"), accent: hex("#FFD166"), glow: hex("#B9A8FF"),
    /** Letters run from primary to glow, e.g. "sea to sunrise, left to right". */
    gradient: text(80).nullish().catch(null),
  }).catch({ background: "#0B0B2B", primary: "#7A5CFF", accent: "#FFD166", glow: "#B9A8FF", gradient: null }),
  lettering: z.object({
    style: text(24).catch("wide_geometric").default("wide_geometric"),
    weight: z.number().min(300).max(900).catch(800).default(800),
    tracking: z.number().min(-0.1).max(0.5).catch(0.16).default(0.16),
    case: text(8).catch("upper").default("upper"),
    outline: z.boolean().catch(false).default(false),
    /** The ring cuts through the letters, e.g. "letters open where the ring passes". */
    cut: text(120).nullish().catch(null),
  }).catch({ style: "wide_geometric", weight: 800, tracking: 0.16, case: "upper", outline: false, cut: null }),
  pattern: z.object({ kind: text(24).catch("starfield").default("starfield"), density: z.number().min(0).max(1).catch(0.35).default(0.35) })
    .catch({ kind: "starfield", density: 0.35 }),
  animation: z.preprocess((raw) => {
    if (raw && typeof raw === "object" && (raw as { bpm?: unknown }).bpm === "live") return { ...raw, bpm: null, audio_reactive: true };
    return raw;
  }, z.object({
    kind: text(24).catch("none").default("none"),
    speed_s: z.number().min(1).max(60).nullish().catch(null),
    bpm: z.number().min(60).max(200).nullish().catch(null),
    effect: text(160).nullish().catch(null),
    /** Follows the music playing on site (microphone in the sign controller). */
    audio_reactive: z.boolean().catch(false).default(false),
  })).catch({ kind: "none", speed_s: null, bpm: null, effect: null, audio_reactive: false }),
});
export type DesignEntry = z.infer<typeof entrySchema>;

/** Curated night palettes: background, primary, accent, glow. No green or lime (DESIGN §10.2). */
export const PALETTES: { name: string; colors: Omit<DesignEntry["colors"], "gradient"> }[] = [
  { name: "Planet night", colors: { background: "#0B0B2B", primary: "#7A5CFF", accent: "#FFD166", glow: "#B9A8FF" } },
  { name: "Sunset", colors: { background: "#1A1033", primary: "#FF6B3D", accent: "#FFD166", glow: "#FF9E7A" } },
  { name: "Neon pink", colors: { background: "#12061F", primary: "#FF2E7E", accent: "#2EE6D6", glow: "#FF8FBF" } },
  { name: "Ice", colors: { background: "#061226", primary: "#2EE6D6", accent: "#F6F6F1", glow: "#9AF4EC" } },
  { name: "Gold", colors: { background: "#140B05", primary: "#FFB224", accent: "#FF2E7E", glow: "#FFD98A" } },
  { name: "Mono", colors: { background: "#050507", primary: "#F6F6F1", accent: "#FF2E7E", glow: "#FFFFFF" } },
];

export function designFor(seed: string, salt = 0): DesignEntry {
  const h = hash(`${seed}#${salt}`);
  return {
    name: "",
    shape: { kind: SHAPES[h % 3], tilt_deg: 18, stroke: 6, ring_over_letters: false },
    colors: { ...PALETTES[(h >>> 3) % PALETTES.length].colors, gradient: null },
    lettering: { style: LETTERING[(h >>> 6) % LETTERING.length], weight: 800, tracking: 0.16, case: "upper", outline: false, cut: null },
    pattern: { kind: PATTERNS[(h >>> 9) % 4], density: 0.35 },
    animation: { kind: "none", speed_s: null, bpm: null, effect: null, audio_reactive: false },
  };
}

const sig = (e: DesignEntry) => [e.shape.kind, e.colors.background, e.colors.primary, e.colors.accent, e.lettering.style, e.lettering.outline, e.pattern.kind, e.animation.kind].join("|").toLowerCase();

/** Which dimensions differ between two designs. */
export function changed(a: DesignEntry, b: DesignEntry): Dimension[] {
  const out: Dimension[] = [];
  if (a.shape.kind !== b.shape.kind || a.shape.tilt_deg !== b.shape.tilt_deg || a.shape.stroke !== b.shape.stroke) out.push("shape");
  if ((["background", "primary", "accent", "glow"] as const).some((k) => a.colors[k].toLowerCase() !== b.colors[k].toLowerCase()) || (a.colors.gradient ?? "") !== (b.colors.gradient ?? "")) out.push("colors");
  if (a.lettering.style !== b.lettering.style || a.lettering.outline !== b.lettering.outline || a.lettering.tracking !== b.lettering.tracking) out.push("lettering");
  if (a.pattern.kind !== b.pattern.kind || a.pattern.density !== b.pattern.density) out.push("pattern");
  if (a.animation.kind !== b.animation.kind || a.animation.bpm !== b.animation.bpm || a.animation.speed_s !== b.animation.speed_s) out.push("animation");
  return out;
}

function lum(c: string) {
  const n = parseInt(c.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

/** The letters against the sky (the gradient's far end counts a little less). */
export const readability = (d: DesignEntry) =>
  Math.max(contrast(d.colors.primary, d.colors.background), d.colors.gradient ? contrast(d.colors.glow, d.colors.background) * 0.85 : 0);

/** "4:1" → 4, clamped to 1…8 (5 when unreadable). */
export function aspectOf(aspect: string): number {
  const m = aspect.match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/);
  const r = m ? Number(m[1]) / Number(m[2]) : 5;
  return Math.min(8, Math.max(1, r));
}

/** Each real object: its size, how far it must read from, the lock words, the colour-well names. Our concept values, not a real spec. */
export const MODELS = {
  sign: { label: "Entrance sign", noun: "sign", faceW: 14, bandH: null, distance: 100, from: "from the road", lock: "14 m LED", wells: ["Sky", "Letters", "Shape", "Glow"] },
  // The globe is a fan concept: its size is the studio's assumption, never the venue's fact.
  globe: { label: "Lattice globe", noun: "globe", faceW: null, bandH: 2.6, distance: 60, from: "across the festival field", lock: "concept", wells: ["Band", "Letters", "Lattice", "Glow"] },
  stage: { label: "Stage banner", noun: "stage banner", faceW: 20, bandH: null, distance: 80, from: "from the back of the crowd", lock: "20 m banner", wells: ["Sky", "Letters", "Shape", "Glow"] },
} as const;

/** The face's real size in metres (the sign's panel, the globe's letter band). */
export function faceSize(config: Pick<DesignConfig, "model" | "locked">): { w: number; h: number } {
  const M = MODELS[config.model];
  const a = aspectOf(config.locked.aspect);
  if (M.bandH !== null) return { w: M.bandH * a, h: M.bandH };
  return { w: M.faceW, h: M.faceW / a };
}

/** Width per letter and cap height, as fractions of the font size, for each lettering style. */
export const LETTER_METRICS: Record<string, { width: number; cap: number }> = {
  wide_geometric: { width: 0.86, cap: 0.72 },
  neon_tube: { width: 0.62, cap: 0.72 },
  grotesk: { width: 0.7, cap: 0.73 },
  stencil_custom: { width: 0.5, cap: 0.75 },
  rounded: { width: 0.7, cap: 0.71 },
  retro_script: { width: 0.52, cap: 0.7 },
};

/** How tall the letters stand on the real object, in metres (the same fit the face renderer uses). */
export function letterHeightM(d: DesignEntry, text: string, w: number, h: number): number {
  const f = LETTER_METRICS[d.lettering.style] ?? LETTER_METRICS.wide_geometric;
  return Math.min(h * 0.58, (w * 0.7) / (Math.max(1, text.length) * (f.width + d.lettering.tracking))) * f.cap;
}

/** Twelve curated night colours, for fine-tuning one colour (no free colour picker). */
export const NIGHT = ["#F6F6F1", "#FFD166", "#FFB224", "#FF6B3D", "#FF2E7E", "#FF8FBF", "#B9A8FF", "#7A5CFF", "#2EE6D6", "#9AF4EC", "#3A2A8A", "#0B0B2B"];

export type Look = { name: string; colors: Omit<DesignEntry["colors"], "gradient">; shape: string; tilt?: number; lettering: string; pattern: string };
/** Curated starting looks: never a blank canvas. */
export const LOOKS: Look[] = ([[0, "ellipse_ring", "wide_geometric", "starfield"], [2, "arrow", "stencil_custom", "concentric_waves"], [4, "wave_line", "retro_script", "sound_wave"], [3, "ellipse_ring", "rounded", "bulbs"], [1, "arrow", "grotesk", "bulbs"], [5, "wave_line", "neon_tube", "starfield"]] as const)
  .map(([pi, shape, lettering, pattern]) => ({ name: PALETTES[pi].name, colors: PALETTES[pi].colors, shape, lettering, pattern }));
/** The globe's own look: pink lattice, white letters. Inspired by the festival's installation, not a replica. */
export const PINK_GLOBE: Look = { name: "Pink globe", colors: { background: "#14061A", primary: "#FFF1F7", accent: "#FF4FA3", glow: "#FF9ACB" }, shape: "ellipse_ring", tilt: 12, lettering: "wide_geometric", pattern: "bulbs" };
export const looksFor = (model: ObjectModel): Look[] => (model === "globe" ? [PINK_GLOBE, ...LOOKS.slice(0, 5)] : LOOKS);

/** A look applied to a design: only the dimensions the owner left open change. */
export function applyLook(value: DesignEntry, look: Look, open: readonly Dimension[]): DesignEntry {
  const next: DesignEntry = { ...value, colors: { ...value.colors }, shape: { ...value.shape }, lettering: { ...value.lettering }, pattern: { ...value.pattern } };
  if (open.includes("colors")) next.colors = { ...look.colors, gradient: null };
  if (open.includes("shape")) next.shape = { ...next.shape, kind: look.shape, ...(look.tilt !== undefined ? { tilt_deg: look.tilt } : {}) };
  if (open.includes("lettering")) next.lettering = { ...next.lettering, style: look.lettering };
  if (open.includes("pattern")) next.pattern = { ...next.pattern, kind: look.pattern };
  return next;
}
export const lookEntry = (look: Look): DesignEntry => applyLook(designFor("look"), look, DIMENSIONS);
/** Whether a design wears this look (its colours, shape, lettering and pattern). */
export const wearsLook = (d: DesignEntry, look: Look) =>
  d.colors.primary.toLowerCase() === look.colors.primary.toLowerCase() && d.colors.background.toLowerCase() === look.colors.background.toLowerCase()
  && d.shape.kind === look.shape && d.lettering.style === look.lettering && d.pattern.kind === look.pattern;

const toHex = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");
/** Mixes the letters toward white, a tenth at a time, until they read (4.5:1), at most ten steps. */
export function brighten(colors: DesignEntry["colors"]): DesignEntry["colors"] {
  let primary = colors.primary;
  const base = parseInt(colors.primary.slice(1), 16);
  const rgb = [(base >> 16) & 255, (base >> 8) & 255, base & 255];
  for (let i = 1; i <= 10 && contrast(primary, colors.background) < 4.5; i += 1) {
    primary = `#${rgb.map((v) => toHex(v + (255 - v) * (i / 10))).join("")}`;
  }
  return { ...colors, primary };
}

/**
 * The honesty line for a fan concept about a real owner's object (its owner carries a demo note):
 * "A fan concept inspired by NIBIRU's globe. Not NIBIRU's plan." Null for an owner's own Drop.
 */
export function conceptNotice(drop: Drop<DesignConfig>, owner: { display_name: string; demo_note?: string | null }): string | null {
  if (!owner.demo_note?.trim()) return null;
  const who = owner.display_name;
  return `A fan concept inspired by ${who}'s ${MODELS[drop.config.model].noun}. Not ${who}'s plan.`;
}

export function feedback(payload: DesignEntry, drop: Drop<DesignConfig>, { others, parent }: FeedbackContext<DesignEntry>): FeedbackResult {
  const checks: FeedbackCheck[] = [];
  const name = payload.name.trim();
  checks.push({ label: "Name", ok: name.length >= 2, short: "Name it to post", hint: name ? `„${name}”` : "Give your design a name" });
  const c = readability(payload);
  const M = MODELS[drop.config.model];
  const { w, h } = faceSize(drop.config);
  const text = drop.config.locked.text;
  const tall = letterHeightM(payload, text, w, h);
  checks.push(c >= 3
    ? { label: "Readable", ok: true, hint: `${text} reads ${M.from} at ${M.distance} m: ${c.toFixed(1)}:1, letters ${tall.toFixed(1)} m tall${M.lock === "concept" ? " at the concept size" : ""}` }
    : { label: "Readable", ok: false, warn: true, short: `Hard to read ${M.from}`, hint: `Hard to read ${M.from} (${c.toFixed(1)}:1). Brighten the letters or darken the sky` });
  const same = others.find((o) => sig(o) === sig(payload));
  const sameName = name ? others.find((o) => squash(o.name) === squash(name)) : undefined;
  checks.push({
    label: "Fresh",
    ok: !same && !sameName,
    ...(same || sameName ? { warn: true, short: same ? "Same look as another entry" : "That name is taken" } : {}),
    hint: same ? `Same look as „${same.name}”: change one thing` : sameName ? `„${sameName.name}” is taken: rename it` : "Nobody has this look yet",
  });
  if (parent) {
    const dims = changed(parent, payload);
    const ok = dims.length > 0 && differs(parent, payload);
    checks.push({ label: "Remix", ok, ...(ok ? {} : { warn: true, short: "Change one thing to remix" }), hint: dims.length > 0 ? `You changed ${dims.join(", ")}` : "Change at least one dimension" });
  }
  return { score: Math.round((checks.filter((x) => x.ok).length / checks.length) * 100), checks };
}

export const differs = (parent: DesignEntry, draft: DesignEntry) => changed(parent, draft).length > 0 && draft.name.trim() !== "" && squash(parent.name) !== squash(draft.name);

export function realLabel(drop: Drop<DesignConfig>): string {
  const proof = drop.made_real as (Drop["made_real"] & { real_view?: string }) | null;
  return proof?.real_view ?? `On the ${drop.config.object.split(",")[0].toLowerCase()}`;
}

export function clip(drop: Drop<DesignConfig>, entry: Entry<DesignEntry>, chain: ChainLink<DesignEntry>[], kind: ClipKind): ClipScene[] {
  const p = entry.payload;
  const data = { renderer: "design-sign", design: p, text: drop.config.locked.text, aspect: drop.config.locked.aspect };
  if (kind === "helped_card") return [{ kind: "stat", durationMs: 4000, label: "I helped design this", text: p.name, lines: [drop.config.object], data }];
  const intro: ClipScene = { kind: "title", durationMs: 2000, label: drop.title, text: drop.config.object, lines: [] };
  const scene: ClipScene = { kind: "entry", durationMs: 4500, label: "Fan design", text: p.name, lines: [p.animation.effect ?? ""].filter(Boolean), data };
  if (kind === "winner_clip") {
    return [intro, { ...scene, label: realLabel(drop) },
      { kind: "credits", durationMs: 4000, label: isDemoConcept(drop) ? "Demo concept" : "Made real", lines: [...creditRoll(chain, "designed by"), `with ${drop.participants_count} fans`] }];
  }
  return [intro, scene, { kind: "cta", durationMs: 3000, text: "Vote for my design", lines: [drop.title] }];
}
