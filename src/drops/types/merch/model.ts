/**
 * `merch` data: a garment, its colour, one print and where it sits. Shapes from seed/content.json
 * (the Beach, Please! 2027 tee). Prints are parameters (lettering, a procedural poster, a sign
 * from a `design` Drop), never uploaded files.
 */
import { z } from "zod";
import { creditRoll, isDemoConcept } from "@/drops/types/shared/credits";
import { squash } from "@/drops/types/shared/text";
import type { ChainLink, ClipKind, ClipScene, FeedbackCheck, FeedbackContext, FeedbackResult } from "@/drops/types/types";
import type { Drop, Entry } from "@/lib/types";

const text = (max: number) => z.string().trim().max(max);
const HEX = /^#[0-9a-f]{6}$/i;

export const GARMENTS = ["tee", "oversized tee", "tank top", "hoodie"] as const;
export type Garment = (typeof GARMENTS)[number];
export const AREAS = ["front_center", "left_chest", "back_full", "sleeve_left", "sleeve_right"] as const;
export type Area = (typeof AREAS)[number];
export const FONTS = ["Grotesk Black", "Condensed Bold", "Mono", "Script", "Serif Italic"] as const;
export const PATTERNS = ["Sunrise gull", "Wave lines", "Sunburst", "Palm and sun", "Checker sun"] as const;
export const AREA_LABEL: Record<string, string> = { front_center: "Front", left_chest: "Chest", back_full: "Back", sleeve_left: "Left sleeve", sleeve_right: "Right sleeve" };
export const PRICE_EUR: Record<Garment, number> = { tee: 35, "oversized tee": 39, "tank top": 29, hoodie: 65 };

const colorSchema = z.object({ name: text(30).min(1), hex: z.string().regex(HEX) });
export type MerchColor = z.infer<typeof colorSchema>;

export const DEFAULT_COLORS: MerchColor[] = [
  { name: "Sand", hex: "#E8D8B8" }, { name: "Black", hex: "#111111" }, { name: "Sea", hex: "#1F6F8B" },
  { name: "Sunset", hex: "#FF6B3D" }, { name: "White", hex: "#F7F5F0" }, { name: "Plum", hex: "#3B1C4A" },
];

export const configSchema = z.object({
  garments: z.array(z.string()).catch(["tee"]).default(["tee", "oversized tee", "hoodie"])
    .transform((list) => { const ok = GARMENTS.filter((g) => list.includes(g)); return ok.length ? ok : (["tee"] as Garment[]); }),
  colors_allowed: z.array(colorSchema).min(1).catch(DEFAULT_COLORS).default(DEFAULT_COLORS),
  print_areas: z.array(z.string()).catch([...AREAS]).default([...AREAS])
    .transform((list) => { const ok = AREAS.filter((a) => list.includes(a)); return ok.length ? ok : (["front_center"] as Area[]); }),
  print_kinds: z.array(z.string()).catch(["text", "pattern"]).default(["text", "pattern", "design_entry"]),
  design_entry_sources: z.array(z.string()).catch([]).default([]),
  fonts: z.array(z.string()).catch([...FONTS]).default([...FONTS]),
  /** The shop price; defaults per garment. */
  price_eur: z.number().min(5).max(500).nullish().catch(null),
  /** What sits on the product page, e.g. "Beach, Please! 2027". */
  collection: text(60).nullish().catch(null),
});
export type MerchConfig = z.infer<typeof configSchema>;

export const printSchema = z.object({
  kind: z.enum(["text", "pattern", "design_entry"]).catch("text"),
  lines: z.array(text(40)).max(4).catch([]).default([]),
  font: text(30).catch("Grotesk Black").default("Grotesk Black"),
  colors: z.array(z.string().regex(HEX)).catch(["#111111"]).default(["#111111"]),
  pattern: text(80).nullish().catch(null),
  design_entry_ref: text(60).nullish().catch(null),
  /** The design's credit, kept when it is picked: „Orbit Pulse” by @maria.lupu · the Zefira sign. */
  design_entry_label: text(120).nullish().catch(null),
  glow_in_dark: z.boolean().catch(false).default(false),
  personalised: z.boolean().catch(false).default(false),
  example: z.array(text(40)).max(4).nullish().catch(null),
});
export type MerchPrint = z.infer<typeof printSchema>;

export const entrySchema = z.object({
  garment: z.string().transform((g) => (GARMENTS as readonly string[]).includes(g) ? (g as Garment) : "tee").catch("tee" as Garment),
  color: colorSchema.catch(DEFAULT_COLORS[0]),
  print: printSchema,
  placement: z.array(z.string()).min(1).catch(["front_center"])
    .transform((list) => { const ok = AREAS.filter((a) => list.includes(a)); return ok.length ? ok : (["front_center"] as Area[]); }),
  scale: z.number().min(0.15).max(1).catch(0.7).default(0.7),
});
export type MerchEntry = z.infer<typeof entrySchema>;

/** What actually prints: the example for personalised lines ("{CITY} → …" → "MADRID → …"). */
export function printLines(print: MerchPrint): string[] {
  if (print.personalised && print.example?.length) return print.example;
  return print.lines.filter((l) => l.trim() !== "");
}

export function printLabel(p: MerchEntry): string {
  if (p.print.kind === "text") return printLines(p.print).join(" / ") || "Lettering";
  if (p.print.kind === "design_entry") return p.print.design_entry_label ?? "A fan design";
  return p.print.pattern ? patternName(p.print.pattern) : "Print";
}

/** Seed descriptions ("line-art seagull over a rising sun") map onto the procedural prints. */
export function patternName(desc: string): (typeof PATTERNS)[number] {
  const d = desc.toLowerCase();
  if ((PATTERNS as readonly string[]).includes(desc)) return desc as (typeof PATTERNS)[number];
  if (/gull|seagull|bird/.test(d)) return "Sunrise gull";
  if (/wave|sea|water/.test(d)) return "Wave lines";
  if (/palm|tree/.test(d)) return "Palm and sun";
  if (/check|grid/.test(d)) return "Checker sun";
  return "Sunburst";
}

export const priceOf = (drop: Drop<MerchConfig>, p: MerchEntry) => drop.config.price_eur ?? PRICE_EUR[p.garment];

function lum(c: string) {
  const n = parseInt(c.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
export const isDark = (hex: string) => lum(hex) < 0.18;

const sig = (p: MerchEntry) => [p.garment, p.color.hex, p.print.kind, printLines(p.print).join("|"), p.print.pattern ?? "", p.print.font, p.print.colors.join(","), p.placement.join(","), p.scale].join("~").toLowerCase();

export function feedback(payload: MerchEntry, drop: Drop<MerchConfig>, { others, parent }: FeedbackContext<MerchEntry>): FeedbackResult {
  const config = drop.config;
  const checks: FeedbackCheck[] = [];
  const hasPrint = payload.print.kind === "text" ? printLines(payload.print).length > 0 : true;
  checks.push({ label: "Print", ok: hasPrint, hint: hasPrint ? printLabel(payload) : "Write your lettering or pick a print" });
  const allowed = config.colors_allowed.some((c) => c.hex.toLowerCase() === payload.color.hex.toLowerCase()) && config.garments.includes(payload.garment);
  checks.push({ label: "Allowed", ok: allowed, hint: allowed ? `${payload.color.name} ${payload.garment}, from the owner's range` : "Use a garment and colour from the owner's range" });
  const ink = payload.print.colors[0] ?? "#111111";
  const c = payload.print.kind === "text" ? contrast(ink, payload.color.hex) : 3;
  checks.push({ label: "Readable", ok: c >= 2.2, hint: c >= 2.2 ? "The print reads from across the field" : "The ink almost disappears on this colour: switch one" });
  const same = others.find((o) => sig(o) === sig(payload));
  checks.push({ label: "Fresh", ok: !same, hint: same ? "Someone already made exactly this" : "Nobody has this one yet" });
  if (parent) {
    const ok = differs(parent, payload);
    checks.push({ label: "Remix", ok, hint: ok ? "Your own version" : "Change the colour, the print or where it sits" });
  }
  return { score: Math.round((checks.filter((x) => x.ok).length / checks.length) * 100), checks };
}

export const differs = (parent: MerchEntry, draft: MerchEntry) => sig(parent) !== sig(draft);

export const sameText = (a: string, b: string) => squash(a) === squash(b);

export function clip(drop: Drop<MerchConfig>, entry: Entry<MerchEntry>, chain: ChainLink<MerchEntry>[], kind: ClipKind): ClipScene[] {
  const p = entry.payload;
  const data = { renderer: "merch-garment", merch: p };
  const name = `${p.color.name} ${p.garment}`;
  if (kind === "helped_card") return [{ kind: "stat", durationMs: 4000, label: "I helped design this", text: printLabel(p), lines: [name], data }];
  const intro: ClipScene = { kind: "title", durationMs: 2000, label: drop.title, text: name, lines: [] };
  const front: ClipScene = { kind: "entry", durationMs: 3000, label: "Fan design", text: printLabel(p), lines: [name], data: { ...data, view: "front" } };
  const back: ClipScene = { kind: "entry", durationMs: 2500, label: "Turn it round", text: printLabel(p), lines: [p.placement.map((a) => AREA_LABEL[a]).join(" + ")], data: { ...data, view: "spin" } };
  if (kind === "winner_clip") {
    return [intro, front, back, { kind: "credits", durationMs: 4000, label: isDemoConcept(drop) ? "Demo concept" : "On sale", lines: [...creditRoll(chain, "designed by"), `with ${drop.participants_count} fans`] }];
  }
  return [intro, front, back, { kind: "cta", durationMs: 3000, text: "Vote for my design", lines: [drop.title] }];
}
