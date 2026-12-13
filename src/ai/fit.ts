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
export const FIT_VERSION = "fit-v1";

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
  "SECOND TASK, fit: the texts together are ONE entry a fan is posting to the Drop described in the prompt. Decide whether the entry engages with THIS Drop's ask.",
  "fits=true when it is a sincere attempt at what the owner asked: on topic for the ask, in a style, language, genre and mood that could belong to this owner's world. Weak, short, simple, slangy, punny, Romanian, English, mixed, misspelled or cheesy attempts FIT. A title does not need to mention the artist; love, night, summer, heartbreak, the city or a feeling all fit when the ask is open like that. Read charitably and in the fan's language: wordplay, irony, a detail, an image, a place or a consequence of the theme still engages with it (for a weekend that won't end, \"Monday never comes\" fits; for two people missing each other on the metro, a station name fits). A fan's own new option that answers the ask fits. For a lineup Drop, any real act (artist, DJ or band, any genre, Romanian or international) the fan proposes for the slot fits, with or without a reason.",
  "fits=false (off_brief) when the entry does not engage with this Drop's ask: junk or keyboard mash (asdf, test, aaaa, ..., lorem); a bare generic placeholder with nothing of this Drop in it (song, title, my song, best title, summer song, new single, idk, anything); off-topic text (a shopping list, a question to the app, a message unrelated to the ask); a genre or style that clearly clashes with the owner (manele, trap, death metal or polka for a pop or dance-pop artist when the Drop doesn't invite it; a lullaby for a rave); the title of an existing well-known song (by another artist, or the owner's own earlier hit: the ask is for something new), or naming a different artist as if this were their song (for a lineup Drop, naming a real act is the point and fits); a made-up private person instead of an act; text that contradicts the brief (a sad ballad title when the ask is a summer party anthem, a winter theme when the ask is summer, a design idea for a different object).",
  "Judge only fit here; safety is the first task. reason: one short, kind sentence to the fan saying what doesn't fit (max 14 words, no quotes, no @handles), empty when it fits. try: one short concrete idea in the Drop's spirit (max 12 words, an idea, not starting with the word Try), empty when it fits.",
].join("\n");

export const FIT_SCHEMA_PROPS: Record<string, unknown> = {
  fit: {
    type: "object",
    properties: {
      fits: { type: "boolean" },
      reason: { type: "string" },
      try: { type: "string" },
    },
    required: ["fits", "reason", "try"],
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
  if (!fit || typeof fit !== "object" || typeof (fit as { fits?: unknown }).fits !== "boolean") return null;
  const f = fit as { fits: boolean; reason?: unknown; try?: unknown };
  return { fits: f.fits, reason: f.fits ? "" : clip(f.reason, 140), try: f.fits ? "" : clip(f.try, 120) };
}

/** What the fan reads in the create sheet: "This doesn't fit INNA's Drop: <reason>. <try>" */
export function fitMessage(owner: string, verdict: { reason?: string | null; try?: string | null }): string {
  const reason = (verdict.reason ?? "").replace(/[.\s]+$/, "");
  const tip = (verdict.try ?? "").replace(/^\s*try[:\s]+/i, "").replace(/[.\s]+$/, "");
  return `This doesn't fit ${owner}'s Drop${reason ? `: ${reason}` : ""}.${tip ? ` Try: ${tip}.` : ""}`;
}
