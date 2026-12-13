/**
 * `song_title` data: config and entry schemas (shapes from seed/content.json), the cover-art
 * params, deterministic checks, remix rules and clip scenes.
 */
import { z } from "zod";
import { audioSchema } from "@/drops/types/shared/audio";
import { creditRoll, isDemoConcept } from "@/drops/types/shared/credits";
import { fold, hash, levenshtein, squash, words } from "@/drops/types/shared/text";
import type { ChainLink, ClipKind, ClipScene, FeedbackCheck, FeedbackContext, FeedbackResult } from "@/drops/types/types";
import type { Drop, Entry } from "@/lib/types";

const text = (max: number) => z.string().trim().max(max);
const HEX = /^#[0-9a-f]{6}$/i;

export const configSchema = z.object({
  artist: text(80).default(""),
  working_title: text(80).default(""),
  mood_tags: z.array(text(30)).max(8).catch([]).default([]),
  /** Our own lyric lines (never real lyrics); a string or a list. */
  lyric_snippet: z.union([z.string().max(400), z.array(z.string().max(200)).max(6)]).nullish().catch(null),
  official_link: z.string().trim().max(300).nullish().catch(null),
  language: text(10).catch("any").default("any"),
  title_max_words: z.number().int().min(1).max(12).catch(6).default(6),
  bpm: z.number().int().min(50).max(200).nullish().catch(null),
  audio: audioSchema.nullish().catch(null),
});
export type SongConfig = z.infer<typeof configSchema>;

/** Curated cover palettes: [deep base, main hue, pop]. Saturated, no green (DESIGN §3). */
export const PALETTES: { name: string; colors: [string, string, string] }[] = [
  { name: "Neon night", colors: ["#0B0420", "#FF2E7E", "#FFE45C"] },
  { name: "Violet hour", colors: ["#140B2E", "#7A1BFF", "#2EE6D6"] },
  { name: "Beach sunset", colors: ["#2A0B5E", "#FF2E7E", "#FFB224"] },
  { name: "Cobalt", colors: ["#06123A", "#2E6BFF", "#FF7A1F"] },
  { name: "Heatwave", colors: ["#1A0508", "#FF7A1F", "#FFE45C"] },
  { name: "Tube light", colors: ["#140B2E", "#5A1E8C", "#FF5FB4"] },
  { name: "Aqua", colors: ["#04161A", "#2EE6D6", "#FF2E7E"] },
  { name: "Ink", colors: ["#0A0A0A", "#3A3A44", "#F6F6F1"] },
];
export const SHAPES = ["circle", "arch", "wave", "ring", "grid", "line", "burst", "none"] as const;
export const TYPE_STYLES = ["condensed", "grotesk-bold", "serif-italic", "mono"] as const;
export const STYLES = ["gradient", "chrome", "fog", "confetti", "split", "minimal"] as const;

export const coverSchema = z.object({
  style: text(40).catch("gradient").default("gradient"),
  palette: z.array(z.string().regex(HEX)).min(2).max(4),
  shape: text(20).catch("circle").default("circle"),
  type_style: text(40).catch("condensed").default("condensed"),
  grain: z.number().min(0).max(1).catch(0.3).default(0.3),
});
export type Cover = z.infer<typeof coverSchema>;

/** A deterministic cover for a title (Spark ideas and older payloads arrive without one). */
export function coverFor(title: string, salt = 0): Cover {
  const h = hash(`${title.trim().toLowerCase()}#${salt}`);
  return {
    style: STYLES[(h >>> 3) % (STYLES.length - 1)],
    palette: [...PALETTES[h % (PALETTES.length - 1)].colors],
    shape: SHAPES[(h >>> 7) % (SHAPES.length - 1)],
    type_style: TYPE_STYLES[(h >>> 11) % TYPE_STYLES.length],
    grain: 0.2 + ((h >>> 13) % 4) / 10,
  };
}

/**
 * The first cover of a new title: the Drop's own art (its palette, its motif and finish), so the
 * fan's title lands on the single's sleeve in the owner's style. Falls back to coverFor.
 */
export function coverFromDrop(drop: { id: string; cover?: unknown }): Cover {
  const base = coverFor(drop.id);
  const art = drop.cover && typeof drop.cover === "object" ? (drop.cover as Record<string, unknown>) : {};
  const palette = Array.isArray(art.palette) && art.palette.length >= 2 && art.palette.every((c) => typeof c === "string" && HEX.test(c))
    ? (art.palette as string[]).slice(0, 3) : base.palette;
  const motif = typeof art.motif === "string" ? art.motif.toLowerCase() : "";
  const finish = typeof art.style === "string" ? art.style.toLowerCase() : "";
  const shape = /sea|wave|horizon|water/.test(motif) ? "wave" : /sun|arch/.test(motif) ? "arch" : /metro|line|road|rail|train|platform/.test(motif) ? "line"
    : /calendar|grid|board/.test(motif) ? "grid" : /vinyl|record|ring/.test(motif) ? "ring" : /burst|star|spark|light/.test(motif) ? "burst" : base.shape;
  const style = /chrome/.test(finish) ? "chrome" : /confetti/.test(finish) ? "confetti" : /gradient|sunset|sunrise|sun/.test(finish) ? "gradient"
    : /fog|mist|grain/.test(finish) ? "fog" : /split/.test(finish) ? "split" : base.style;
  const type_style = style === "chrome" || style === "confetti" ? "condensed" : style === "fog" ? "serif-italic" : style === "split" ? "mono" : "grotesk-bold";
  return { ...base, palette, shape, style, type_style };
}

const NAMED: Record<string, [string, string, string]> = {
  dusk: ["#2A0B5E", "#FF2E7E", "#FFB224"],
  neon: ["#0B0420", "#FF2E7E", "#2EE6D6"],
  ember: ["#1A0508", "#FF7A1F", "#FFE45C"],
};

/** Fills or repairs `cover` before validation, so every stored title still renders. */
function repair(raw: unknown): unknown {
  if (raw === null || typeof raw !== "object") return raw;
  const entry = raw as Record<string, unknown>;
  const title = typeof entry.title === "string" ? entry.title : "";
  const cover = entry.cover && typeof entry.cover === "object" ? (entry.cover as Record<string, unknown>) : null;
  const base = coverFor(title, typeof cover?.seed === "number" ? cover.seed : 0);
  if (!cover) return { ...entry, cover: base };
  const palette = Array.isArray(cover.palette) && cover.palette.length >= 2 && cover.palette.every((c) => typeof c === "string" && HEX.test(c))
    ? cover.palette
    : typeof cover.palette === "string" && NAMED[cover.palette] ? NAMED[cover.palette] : base.palette;
  return { ...entry, cover: { ...base, ...cover, palette } };
}

export const entrySchema = z.preprocess(repair, z.object({
  title: z.string().trim().min(1).max(60),
  lang: text(10).catch("").default(""),
  cover: coverSchema,
}));
export type SongEntry = z.infer<typeof entrySchema>;

export const TITLE_MAX_CHARS = 40;

export function snippetLines(config: SongConfig): string[] {
  const s = config.lyric_snippet;
  if (!s) return [];
  return (Array.isArray(s) ? s : s.split("\n")).map((l) => l.trim()).filter((l) => l !== "");
}

export function detectLang(title: string): string {
  const t = fold(title);
  if (/[ăâîșț]/.test(t)) return "ro";
  if (/[ñ¿¡]|\b(el|la|los|las|de|amor|sol|mar|y|mi|tu|noche|verano|miel|sal)\b/.test(t)) return "es";
  if (/[çğışöü]/.test(t)) return "tr";
  return t.trim() === "" ? "" : "en";
}

/** Words that carry a mood, by tag keyword (RO, EN, ES stems; compared without diacritics). */
const MOODS: { keys: string[]; stems: string[] }[] = [
  { keys: ["night", "noapte", "dark"], stems: ["night", "noapt", "noche", "luna", "moon", "dark", "intuner", "stele", "star", "neon", "2am", "3am", "4am", "midnight", "miez", "noche", "noches", "golden", "hour", "ora"] },
  { keys: ["summer", "vara", "sun", "warm", "latin", "verano"], stems: ["summer", "vara", "verano", "sun", "soare", "sol", "sal", "sare", "mare", "sea", "beach", "plaj", "iulie", "august", "agosto", "julio", "miel", "miere", "fierbinte", "hot", "heat", "caldur", "golden", "mango", "costinesti", "moon", "fiesta", "tropic"] },
  { keys: ["sea", "mare", "beach"], stems: ["sea", "mare", "mar", "wave", "val", "beach", "plaj", "nisip", "sand", "salt", "sare", "tide", "ocean", "karadeniz", "constanta", "costinesti", "pescarus", "gull", "port"] },
  { keys: ["sunrise", "first light", "dawn"], stems: ["sunrise", "rasarit", "dawn", "zori", "first light", "light", "lumin", "morning", "dimineat", "6", "06"] },
  { keys: ["city", "metro", "oras"], stems: ["city", "oras", "metro", "statie", "stop", "street", "strad", "bloc", "bucuresti", "block", "taxi", "lights", "peron", "gar", "station", "statii", "ceas", "between"] },
  { keys: ["leaving", "train", "nostalgic", "bittersweet"], stems: ["tren", "train", "plec", "leav", "gone", "dor", "miss", "late", "tarziu", "goodbye", "ramas", "last", "ultim", "remember", "amint", "back", "inapoi", "stop", "ratat", "revedere", "bilet", "dus", "again", "peron", "gar", "between"] },
  { keys: ["love", "dragoste", "amor"], stems: ["love", "iubi", "dragost", "amor", "heart", "inim", "kiss", "sarut", "you", "tu", "noi", "us"] },
  { keys: ["dance", "party", "upbeat", "house", "danceable", "dance-pop"], stems: ["dance", "dans", "baila", "party", "petrec", "move", "floor", "ring", "loop", "beat", "bass", "drop", "jump", "infinit", "repeat"] },
  { keys: ["weekend", "friends"], stems: ["weekend", "friday", "vineri", "sambata", "saturday", "duminic", "sunday", "luni", "monday", "friends", "prieten", "gasca", "crew", "noi"] },
  { keys: ["dreamy", "fog", "guitars", "slow"], stems: ["dream", "vis", "ceat", "fog", "cloud", "nor", "slow", "incet", "float", "plut", "ecou", "echo"] },
];

const plain = (s: string) => fold(s).normalize("NFD").replace(/\p{M}/gu, "");

export function moodFit(title: string, tags: string[]): { matched: string | null; ideas: string[] } {
  const titleWords = words(plain(title)).map((w) => w.toLowerCase());
  const t = plain(title);
  const ideas: string[] = [];
  for (const tag of tags) {
    const tagPlain = plain(tag);
    if (tagPlain.split(/\s+/).some((w) => w.length > 2 && t.includes(w))) return { matched: tag, ideas: [] };
    for (const mood of MOODS) {
      if (!mood.keys.some((k) => tagPlain.includes(k))) continue;
      if (mood.stems.some((stem) => titleWords.some((w) => w.startsWith(stem)) || (stem.includes(" ") && t.includes(stem)))) return { matched: tag, ideas: [] };
      for (const stem of mood.stems.slice(0, 2)) if (!ideas.includes(stem)) ideas.push(stem);
    }
  }
  return { matched: null, ideas: ideas.slice(0, 3) };
}

const q = (s: string) => `„${s}”`;

export function feedback(payload: SongEntry, drop: Drop<SongConfig>, { others, parent }: FeedbackContext<SongEntry>): FeedbackResult {
  const config = drop.config;
  const title = payload.title.trim();
  const n = words(title).length;
  const max = config.title_max_words;
  const checks: FeedbackCheck[] = [];
  const fits = n > 0 && n <= max && title.length <= TITLE_MAX_CHARS;
  checks.push({
    label: "Length",
    ok: fits,
    hint: n === 0 ? `Up to ${max} words` : n > max ? `${n} / ${max} words: cut ${n - max}` : title.length > TITLE_MAX_CHARS ? `${title.length} / ${TITLE_MAX_CHARS} characters: shorter` : `${n} / ${max} words`,
  });

  const s = squash(title);
  const same = title !== "" ? others.find((o) => squash(o.title) === s) : undefined;
  const close = title !== "" && !same ? others.find((o) => s.length > 3 && levenshtein(squash(o.title), s, 2) <= 2) : undefined;
  checks.push({
    label: "Unique",
    ok: title !== "" && !same && !close,
    hint: same ? `${q(same.title)} is already in: make it yours` : close ? `Very close to ${q(close.title)}` : title === "" ? "Nobody has your title yet" : "Nobody has this title yet",
  });

  if (config.mood_tags.length > 0) {
    const mood = moodFit(title, config.mood_tags);
    checks.push({
      label: "Mood",
      ok: title !== "" && mood.matched !== null,
      hint: mood.matched ? `Fits the mood: ${mood.matched}` : `Mood: ${config.mood_tags.slice(0, 3).join(", ")}${mood.ideas.length ? ` (think ${mood.ideas.map((w) => q(w)).join(", ")})` : ""}`,
    });
  }
  if (config.working_title && title !== "" && squash(config.working_title) === s) {
    checks.push({ label: "New", ok: false, hint: "That's the working title: give it a real name" });
  }
  if (parent) {
    const ok = differs(parent, payload);
    checks.push({ label: "Remix", ok, hint: ok ? "A new title on the original idea" : "Change the title to make it your remix" });
  }
  return { score: Math.round((checks.filter((c) => c.ok).length / checks.length) * 100), checks };
}

export const differs = (parent: SongEntry, draft: SongEntry) => draft.title.trim() !== "" && squash(parent.title) !== squash(draft.title);

export function releaseLabel(drop: Drop<SongConfig>, title: string): string {
  if (isDemoConcept(drop)) return "Demo concept · the fans' pick";
  // Only a made-real Drop says it is out: closed, the clip says what is true, the room picked it.
  if (drop.status !== "made_real") return "The room's pick";
  const proof = drop.made_real as (Drop["made_real"] & { real_view?: string }) | null;
  return proof?.real_view ?? `Out now as ${q(title)}`;
}

export function clip(drop: Drop<SongConfig>, entry: Entry<SongEntry>, chain: ChainLink<SongEntry>[], kind: ClipKind): ClipScene[] {
  const config = drop.config;
  const title = entry.payload.title;
  const data = { renderer: "song-cover", cover: entry.payload.cover, artist: config.artist, title };
  if (kind === "helped_card") {
    return [{ kind: "stat", durationMs: 4000, label: "I helped name this", text: title, lines: [config.artist, drop.title].filter(Boolean), data }];
  }
  const intro: ClipScene = { kind: "title", durationMs: 2000, label: config.artist || drop.title, text: drop.title, lines: config.mood_tags.slice(0, 3) };
  const scene: ClipScene = { kind: "entry", durationMs: 4500, label: "Fan title", text: title, lines: config.artist ? [config.artist] : [], data };
  if (kind === "winner_clip") {
    return [
      intro,
      { ...scene, label: releaseLabel(drop, title) },
      { kind: "credits", durationMs: 4000, label: isDemoConcept(drop) ? "Demo concept" : drop.status === "made_real" ? "Made real" : "The winner", lines: [...creditRoll(chain, "title by"), `with ${drop.participants_count} fans`] },
    ];
  }
  return [intro, scene, { kind: "cta", durationMs: 3000, text: "Vote for mine", lines: [drop.title] }];
}
