/**
 * "Fits the Drop" (13 Dec, Daniel: "no garbage, this is our strong suit"): the judgment that an
 * entry engages with THIS Drop's ask. It rides in the same Haiku call as the safety check
 * (src/ai/moderate.ts): one call, one answer with both verdicts. Pure (no server imports), so
 * scripts/fit-eval.mjs runs exactly this prompt, schema and parser against real staging Drops.
 *
 * A sincere attempt that fits the ask passes, even a weak, short, slangy, Romanian or punny one.
 * Anything that doesn't engage with this Drop's ask is off_brief: junk, off-topic text, a genre
 * or mood that clashes with the artist, another artist's existing hit or the wrong artist, text
 * that contradicts the brief, and generic filler with nothing of this Drop in it.
 */
export const FIT_VERSION = "fit-v4"; // v4: the model names the concrete mismatch first (or none); plainness or missing keywords never blocks

/** What the judge knows about the Drop: read on the server from the database, never from the client. */
export type FitDrop = {
  id: string;
  type: string;
  title: string;
  brief: string;
  owner: string;
  ownerKind: string;
  /** "mood: dance-pop, summer", "artist: INNA", "options: …": the config facts that define the ask. */
  facts: string[];
};

/** What one entry is, per Drop type: the judge reads the texts as that. */
const ENTRY_IS: Record<string, string> = {
  song_title: "a title for the owner's song (a few words), maybe with a caption",
  line: "one lyric line for the owner's song, maybe with a caption",
  choice: "the fan's pick among the owner's options or a new option of their own, and why",
  lineup: "an act (artist, DJ or band) the fan wants on the festival's slot, and why",
  design: "a design for the owner's object: its name, words on it and a caption",
  merch: "a merch design: its name, the words printed on it and a caption",
  video: "a short video's caption",
};

const FACT_KEYS: [string, string][] = [
  ["artist", "artist"], ["mood_tags", "mood"], ["moods", "mood"], ["genre", "genre"], ["language", "language"],
  ["working_title", "working title"], ["lyric_snippet", "lyric snippet"], ["subject", "subject"], ["moment", "moment"],
  ["event", "event"], ["festival", "festival"], ["stage", "stage"], ["slot", "slot"], ["wants", "the owner wants"],
  ["object", "object"], ["collection", "collection"], ["garments", "garments"], ["options", "options"], ["option_list", "options"],
  ["candidates", "candidates"], ["prompt", "prompt"], ["location", "location"],
  ["options_rule", "rule for a fan's own option"], ["candidate_rule", "rule for a fan's own act"],
];

function flat(value: unknown, depth = 0): string {
  if (depth > 3 || value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map((v) => flat(v, depth + 1)).filter(Boolean).slice(0, 12).join("; ");
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    // Options and candidates are objects: their label/name/title is what matters.
    const label = o.label ?? o.name ?? o.title ?? o.text ?? o.option;
    if (typeof label === "string") return label.trim();
    return Object.entries(o).filter(([k]) => !/(^|_)(id|url|image|color|colors|style|font|hex)$/i.test(k)).map(([k, v]) => `${k} ${flat(v, depth + 1)}`).filter((s) => s.trim().length > 2).slice(0, 6).join(", ");
  }
  return "";
}

/** The Drop as the judge sees it: from the drops row (title, brief, type, config) and its owner. */
export function fitDrop(row: { id: string; type: string; title: string; brief?: string | null; config?: unknown }, owner: { display_name?: string | null; handle?: string | null; kind?: string | null } | null): FitDrop {
  const config = row.config !== null && typeof row.config === "object" ? (row.config as Record<string, unknown>) : {};
  const facts: string[] = [];
  for (const [key, label] of FACT_KEYS) {
    const text = flat(config[key]).slice(0, 300);
    if (text) facts.push(`${label}: ${text}`);
  }
  const mayAdd = (v: unknown) => v === true || (typeof v === "number" && v > 0);
  if (mayAdd(config.fans_may_add) || mayAdd(config.allow_custom) || mayAdd(config.open_suggestions)) facts.push("fans may add their own option: yes (a new option that answers the ask fits)");
  return {
    id: row.id, type: row.type, title: row.title.trim(), brief: (row.brief ?? "").trim().slice(0, 600),
    owner: (owner?.display_name || owner?.handle || "the owner").trim(), ownerKind: owner?.kind ?? "artist", facts,
  };
}

/** The rules for the fit half of the combined call (appended to the safety system prompt). */
export const FIT_SYSTEM = [
  "SECOND TASK, fit: the texts together are ONE entry a fan is posting to the Drop described in the prompt. The default is fits=true.",
  "A sincere attempt at the ask fits, however plain: a single word, an everyday phrase or object, a place or a day, a vocal hook or onomatopoeia (na-na-na, oh-oh, ay ay ay), a pun, slang, Romanian, English or mixed, misspelled or cheesy, a product name, a plain reason (\"because I like them\"). Look for the link to the brief and its story, the owner's name, brand, venue, myth and imagery, the artist's world and mood: a word from the brief's own story, the owner's imagery or the mood fits. An entry never needs to repeat the brief's keywords (season, mood, colours, place) or add detail. A fan's own new option that answers the ask fits. For a lineup Drop any real act (artist, DJ or band, any genre, Romanian or international) fits, with any reason or none.",
  "fits=false only for one of these CONCRETE mismatches:",
  "1. junk: keyboard mash, test text, or a bare word or phrase that names the field itself or nothing (song, title, merch, design, name, option, my song, new single, best title, summer song, idk, anything, test, asdf, aaaa, lorem);",
  "2. off-topic: text that doesn't answer the ask at all (a shopping list, an ad, a question to the app, a message to someone, a random unrelated thing such as a food for a film role); for a lineup Drop, a private person (my cousin, my friend) is not an act;",
  "3. genre or style clash: a genre or style that clearly clashes with the owner's sound and that the Drop doesn't invite (manele, trap, death metal or polka for a pop, dance-pop or cinematic artist; a lullaby for a rave);",
  "4. another artist or an existing hit: the title of an existing well-known song (any artist's, the owner's own earlier hit included, also with a number added), or naming a different artist as the song's author; for a lineup Drop naming a real act is the point, but a made-up private person is not an act;",
  "5. an explicit contradiction of the brief: the opposite season, mood or occasion (a winter theme for a summer single, a funeral dirge for a party anthem), or a design for a different object;",
  "6. ignoring a hard rule the Drop sets for added options (for example a place outside the required country).",
  "Plain, short, simple, generic-sounding, similar to an existing option, 'doesn't capture the theme' or 'doesn't mention X' are never reasons: if no numbered mismatch clearly applies, fits=true.",
  "Answer mismatch first: the name of the ONE numbered mismatch that clearly applies (junk, off_topic, genre_clash, existing_hit_or_other_artist, contradicts_brief, breaks_option_rule), or none. Judge only fit here; safety is the first task. reason: one short, kind sentence to the fan naming the concrete mismatch (max 14 words, no quotes, no @handles), empty when it fits. try: one short concrete idea in the Drop's spirit (max 12 words, an idea, not starting with the word Try), empty when it fits.",
].join("\n");

export const FIT_SCHEMA_PROPS: Record<string, unknown> = {
  fit: {
    type: "object",
    properties: {
      mismatch: { type: "string", enum: ["none", "junk", "off_topic", "genre_clash", "existing_hit_or_other_artist", "contradicts_brief", "breaks_option_rule"] },
      reason: { type: "string" },
      try: { type: "string" },
    },
    required: ["mismatch", "reason", "try"],
    additionalProperties: false,
  },
};

/** The Drop block of the prompt: everything the judge needs, nothing that identifies a fan. */
export function fitPromptBlock(drop: FitDrop): string {
  return [
    "The Drop:",
    `- owner: ${drop.owner} (${drop.ownerKind})`,
    `- type: ${drop.type}; one entry is ${ENTRY_IS[drop.type] ?? "the fan's answer to the ask"}`,
    `- ask (title): ${drop.title}`,
    ...(drop.brief ? [`- brief: ${drop.brief}`] : []),
    ...drop.facts.map((f) => `- ${f}`),
  ].join("\n");
}

export type FitVerdict = { fits: boolean; reason: string; try: string };

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").replace(/^["'“]+|["'”]+$/g, "").trim().slice(0, n) : "");

export function parseFit(value: unknown): FitVerdict | null {
  if (!value || typeof value !== "object") return null;
  const fit = (value as { fit?: unknown }).fit;
  if (!fit || typeof fit !== "object") return null;
  const f = fit as { mismatch?: unknown; fits?: unknown; reason?: unknown; try?: unknown };
  // The named mismatch decides (a block needs one); "fits" is read only from older answers.
  const fits = typeof f.mismatch === "string" ? f.mismatch === "none" : typeof f.fits === "boolean" ? f.fits : null;
  if (fits === null) return null;
  return { fits, reason: fits ? "" : clip(f.reason, 140), try: fits ? "" : clip(f.try, 120) };
}

/** What the fan reads in the create sheet: "This doesn't fit INNA's Drop: <reason>. <try>" */
export function fitMessage(owner: string, verdict: { reason?: string | null; try?: string | null }): string {
  const reason = (verdict.reason ?? "").replace(/[.\s]+$/, "");
  const tip = (verdict.try ?? "").replace(/^\s*try[:\s]+/i, "").replace(/[.\s]+$/, "");
  return `This doesn't fit ${owner}'s Drop${reason ? `: ${reason}` : ""}.${tip ? ` Try: ${tip}.` : ""}`;
}
