/**
 * `lineup` data: a festival slot, a pool of acts (config only), and a fan's pick + reason +
 * poster. Shapes from seed/content.json; accounts arrive as UUIDs with sibling `_handle` fields.
 */
import { z } from "zod";
import { creditRoll, isDemoConcept } from "@/drops/types/shared/credits";
import { hash, levenshtein, squash } from "@/drops/types/shared/text";
import type { ChainLink, ClipKind, ClipScene, FeedbackCheck, FeedbackContext, FeedbackResult } from "@/drops/types/types";
import type { Drop, Entry } from "@/lib/types";

const text = (max: number) => z.string().trim().max(max);
const HEX = /^#[0-9a-f]{6}$/i;

/** Every style key an entry may carry: the three Gallery Night prints, then the old seeded keys (still valid). */
export const POSTER_STYLES = ["night", "paper", "dusk", "sunset-gradient", "riso", "brutalist", "chrome-y2k", "halftone"] as const;
export const POSTER_TYPES = ["condensed", "grotesk", "serif", "mono", "chrome", "script"] as const;
/** The three prints a fan chooses from (BUILD_SPEC step 2): the lineup's deep teal, a paper riso, the festival's dusk. */
export const PRINTS = ["night", "paper", "dusk"] as const;
export type Print = (typeof PRINTS)[number];
/** The lettering a fan chooses from: Instrument Serif, Inter grotesk, JetBrains Mono. */
export const LETTERINGS = ["serif", "grotesk", "mono"] as const;
export function printOf(style: string): Print {
  if (style === "paper" || style === "riso" || style === "halftone") return "paper";
  if (style === "dusk" || style === "sunset-gradient") return "dusk";
  return "night";
}
/** Each print's fixed inks [ground 1, ground 2, accent, ink] (+ dusk's foot). Palette tokens only: no red, orange or neon. */
export const PRINT_INKS: Record<Print, { bg1: string; bg2: string; bg3?: string; accent: string; ink: string }> = {
  night: { bg1: "#04201F", bg2: "#1F5C58", accent: "#8ED1C6", ink: "#F4F1EA" },
  paper: { bg1: "#ECE6D8", bg2: "#DCD3C1", accent: "#1F5C58", ink: "#0E0E10" },
  dusk: { bg1: "#1A0F2E", bg2: "#6B2E5A", bg3: "#9E4F63", accent: "#F2C6D2", ink: "#F4F1EA" },
};
const printPalette = (p: Print) => { const k = PRINT_INKS[p]; return [k.bg1, k.bg2, k.accent, k.ink]; };

/** An image already in the app: a photo in the public "avatars" bucket ("<user id>/<file>.webp"). */
export const IMAGE_PATH = /^[0-9a-f-]{36}\/[\w.-]+\.(webp|jpe?g|png)$/i;

/** Short owner tags (genre, mood, moment): trimmed, de-duplicated, capped. */
const tagList = (n: number) => z.array(z.unknown()).catch([]).default([]).transform((list) => {
  const out: string[] = [];
  for (const t of list) {
    if (typeof t !== "string") continue;
    const v = t.trim().slice(0, 24);
    if (v !== "" && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v);
  }
  return out.slice(0, n);
});

/**
 * One act in the owner's pool. Every attribute is the OWNER's (their booking sheet): genre and
 * mood tags, home city, set type and a one-line pitch; the image is only one already in the app.
 * Fan signals (picks, votes, cities, overlap) never live here: they come from lineup_signals.
 */
export const candidateSchema = z.object({
  name: text(60).min(1),
  account: z.string().nullish(),
  account_handle: z.string().nullish(),
  fictional: z.boolean().nullish(),
  tags: tagList(4),
  home: text(40).nullish().catch(null),
  set: text(24).nullish().catch(null),
  pitch: text(140).nullish().catch(null),
  image: z.string().regex(IMAGE_PATH).nullish().catch(null),
});
export type Candidate = z.infer<typeof candidateSchema>;

/** Real or not, on every act: a juror from the label must see which names are their artists. */
export const actKind = (c: Candidate | undefined) =>
  c?.fictional === true ? "Fictional act" : c?.fictional === false ? "Global Records roster" : "Owner's pool";

export const configSchema = z.object({
  festival: text(80).default(""),
  festival_account: z.string().nullish(),
  location: text(80).default(""),
  dates: text(60).default(""),
  stage: text(60).default("Main Stage"),
  slot: text(100).default(""),
  candidates: z.array(z.unknown()).catch([]).default([]).transform((list) =>
    list.flatMap((c) => { const r = candidateSchema.safeParse(c); return r.success ? [r.data] : []; }).slice(0, 24)),
  candidate_rule: text(200).nullish().catch(null),
  /** What the slot needs, in the owner's words (tags matched against each act's tags). */
  wants: tagList(5),
  open_suggestions: z.boolean().catch(false).default(false),
  poster_styles: z.array(z.string()).catch([...POSTER_STYLES]).default([...POSTER_STYLES])
    .transform((s) => { const ok = s.filter((x) => (POSTER_STYLES as readonly string[]).includes(x)); return ok.length ? ok : [...POSTER_STYLES]; }),
});
export type LineupConfig = z.infer<typeof configSchema>;

export const TYPE_FOR_STYLE: Record<Print, (typeof LETTERINGS)[number]> = { night: "grotesk", paper: "serif", dusk: "serif" };

export const posterSchema = z.object({
  style: text(40).catch("sunset-gradient").default("sunset-gradient"),
  palette: z.array(z.string().regex(HEX)).min(2).max(4),
  headline: text(48).catch("").default(""),
  type: text(20).catch("condensed").default("condensed"),
});
export type Poster = z.infer<typeof posterSchema>;

/** A fresh poster: the print follows the seed (stable per act), its inks are the print's own. */
export function posterFor(seed: string, salt = 0): Poster {
  const print = PRINTS[hash(`${seed}#${salt}`) % PRINTS.length];
  return { style: print, palette: printPalette(print), headline: "", type: TYPE_FOR_STYLE[print] };
}

/** Fills a missing or partial poster (Spark ideas send only the pick and the reason). */
function repair(raw: unknown): unknown {
  if (raw === null || typeof raw !== "object") return raw;
  const entry = raw as Record<string, unknown>;
  const p = entry.poster && typeof entry.poster === "object" ? (entry.poster as Record<string, unknown>) : null;
  const base = posterFor(typeof entry.artist === "string" ? entry.artist : "");
  if (!p) return { ...entry, poster: base };
  const ok = Array.isArray(p.palette) && p.palette.length >= 2 && p.palette.every((c) => typeof c === "string" && HEX.test(c));
  const style = typeof p.style === "string" ? p.style : base.style;
  return { ...entry, poster: { ...base, ...p, style, palette: ok ? p.palette : printPalette(printOf(style)) } };
}

export const REASON_MAX = 200;

export const entrySchema = z.preprocess(repair, z.object({
  artist: text(60).min(1),
  artist_account: z.string().nullish(),
  artist_account_handle: z.string().nullish(),
  reason: text(REASON_MAX + 40).default(""),
  poster: posterSchema,
}));
export type LineupEntry = z.infer<typeof entrySchema>;

export const findCandidate = (config: LineupConfig, name: string) => config.candidates.find((c) => squash(c.name) === squash(name));

/** The slot's wants this act's owner tags meet (case-insensitive, whole tags). */
export function slotFit(config: LineupConfig, c: Candidate | undefined): { met: string[]; of: number } {
  const tags = new Set([...(c?.tags ?? []), ...(c?.set ? [c.set] : [])].map((t) => squash(t)));
  return { met: config.wants.filter((w) => tags.has(squash(w))), of: config.wants.length };
}

/** Day, time and the rest of the slot line ("Sunday 11 July 2027, closing set, 01:30–03:00"). */
export function slotParts(slot: string): { day: string; date: string; time: string; label: string } {
  const time = slot.match(/\d{1,2}[:.]\d{2}\s*[–-]\s*\d{1,2}[:.]\d{2}/)?.[0]?.replace(/\s+/g, "") ?? "";
  const parts = slot.replace(time, "").split(",").map((p) => p.trim()).filter(Boolean);
  const head = parts[0] ?? "";
  const day = head.match(/^[A-Za-zăâîșțĂÂÎȘȚ]+/)?.[0] ?? "";
  const date = head.slice(day.length).trim();
  return { day, date, time, label: parts.slice(1).join(", ") };
}



export function feedback(payload: LineupEntry, drop: Drop<LineupConfig>, { others, parent }: FeedbackContext<LineupEntry>): FeedbackResult {
  const config = drop.config;
  const checks: FeedbackCheck[] = [];
  const artist = payload.artist.trim();
  const inPool = artist !== "" && (config.open_suggestions || !!findCandidate(config, artist));
  checks.push({
    label: "Pick",
    ok: inPool,
    hint: artist === "" ? `Pick one act for ${config.slot || "the slot"}` : inPool ? `${artist} for ${config.stage || "the stage"}` : "Pick from the pool",
    short: "Pick who closes it",
  });
  const reason = payload.reason.trim();
  const len = reason.length;
  checks.push({
    label: "Reason",
    ok: len >= 20 && len <= REASON_MAX,
    hint: len === 0 ? "Say why, in one line" : len < 20 ? "Say a bit more: why them, why then?" : len > REASON_MAX ? `${len} / ${REASON_MAX}: trim it` : `${len} / ${REASON_MAX} characters`,
    short: len === 0 ? "Say why, in one line" : len < 20 ? "Say a bit more" : "Trim it to 200",
    warn: len > REASON_MAX,
  });
  // Specific: the reason ties the act to this slot (the owner's words for the act or the slot, the day or the hour).
  const c = findCandidate(config, artist);
  const { day, time, label } = slotParts(config.slot);
  const hooks = [...config.wants, ...(c?.tags ?? []), c?.set, c?.home, day, label.split(" ")[0], config.stage, ...time.split(/[–-]/)]
    .filter((h): h is string => typeof h === "string" && squash(h).length >= 3);
  const folded = squash(reason);
  const named = hooks.filter((h) => folded.includes(squash(h)));
  const suggest = [...new Set([...config.wants, day, c?.home].filter((h): h is string => !!h))].slice(0, 3).join(", ");
  checks.push({
    label: "Specific",
    ok: named.length > 0,
    hint: reason === "" ? `Tie it to the slot${suggest ? `: ${suggest}` : ""}` : named.length ? `Names ${[...new Set(named.map((n) => n.toLowerCase()))].slice(0, 2).join(" and ")}` : `Say what fits${suggest ? `: ${suggest}` : " the slot"}`,
    short: "Tie it to the slot",
  });
  const pool = parent && !others.some((o) => JSON.stringify(o) === JSON.stringify(parent)) ? [...others, parent] : others;
  const samePick = pool.filter((o) => squash(o.artist) === squash(artist)).length;
  const sameReason = reason !== "" ? pool.find((o) => levenshtein(squash(o.reason), squash(reason), 4) <= 3) : undefined;
  checks.push({
    label: "Yours",
    ok: !sameReason && reason !== "",
    hint: sameReason ? "Someone gave this exact reason" : samePick > 0 ? `${samePick} other${samePick === 1 ? "" : "s"} picked ${artist}: your reason makes it yours` : artist ? `First to pick ${artist}` : "Your pick, your reason",
    short: "Make the reason yours",
    warn: !!sameReason,
  });
  if (parent) {
    const ok = differs(parent, payload);
    checks.push({ label: "Remix", ok, hint: ok ? "Your own take on the pick" : "Change the act, the reason or the poster", short: "Change the act, reason or poster" });
  }
  return { score: Math.round((checks.filter((c) => c.ok).length / checks.length) * 100), checks };
}

export const differs = (parent: LineupEntry, draft: LineupEntry) =>
  draft.reason.trim() !== "" &&
  (squash(parent.artist) !== squash(draft.artist) || squash(parent.reason) !== squash(draft.reason) ||
    squash(parent.poster.headline) !== squash(draft.poster.headline) || parent.poster.style !== draft.poster.style);

export function bookedLabel(drop: Drop<LineupConfig>, artist: string): string {
  if (isDemoConcept(drop)) return "Demo concept · the fans' pick";
  const proof = drop.made_real as (Drop["made_real"] & { real_view?: string }) | null;
  return proof?.real_view ?? `Booked: ${artist}, ${drop.config.stage || "the stage"}, picked by the fans`;
}

export function clip(drop: Drop<LineupConfig>, entry: Entry<LineupEntry>, chain: ChainLink<LineupEntry>[], kind: ClipKind): ClipScene[] {
  const config = drop.config;
  const p = entry.payload;
  const data = { renderer: "lineup-poster", poster: p.poster, artist: p.artist, festival: config.festival, stage: config.stage, slot: config.slot, acts: [] as string[] };
  if (kind === "helped_card") {
    return [{ kind: "stat", durationMs: 4000, label: isDemoConcept(drop) ? "I helped pick this · fans' vote" : "I helped book this", text: p.artist, lines: [config.festival, config.stage].filter(Boolean), data }];
  }
  const intro: ClipScene = { kind: "title", durationMs: 2000, label: config.festival || drop.title, text: config.slot || drop.title, lines: [config.stage, config.location].filter(Boolean) };
  const scene: ClipScene = { kind: "entry", durationMs: 4500, label: p.poster.headline || "Fan pick", text: p.artist, lines: p.reason ? [p.reason] : [], data };
  if (kind === "winner_clip") {
    return [
      intro,
      { ...scene, label: bookedLabel(drop, p.artist) },
      { kind: "credits", durationMs: 4000, label: isDemoConcept(drop) ? "Demo concept" : "Booked", lines: [...creditRoll(chain, "picked by"), `with ${drop.participants_count} fans`] },
    ];
  }
  return [intro, scene, { kind: "cta", durationMs: 3000, text: "Vote for my pick", lines: [drop.title] }];
}


