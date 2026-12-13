/**
 * Spark prompts (pure: no imports outside src/ai, so a script can load it). The route in
 * src/app/api/ai/spark sends the result through src/ai/client.ts.
 *
 * Only the Drop's public text (title, brief, rules, type settings) and the fan's draft go to
 * Claude, redacted; never a user id, handle, email or city.
 */
import { redact } from "./redact";

export type SparkDrop = {
  type: string;
  title: string;
  brief: string;
  allowed: string;
  config: Record<string, unknown>;
  /** The Drop's id (merch reads the Drop's public vote counts). */
  id?: string;
  /** The artist's palette from the Drop's cover, hex. */
  palette?: string[];
};

export type SparkInput = { drop: SparkDrop; draft: Record<string, unknown>; parent: Record<string, unknown> | null };
export type SparkIdeaOut = { text: string; why: string };
export type SparkOut = { ideas: SparkIdeaOut[]; critique: string };

/** The payload field a suggestion fills, per type; other types use the first familiar one. */
const MAIN_FIELD: Record<string, string> = { line: "line", song_title: "title", lineup: "reason", choice: "why", design: "name", video_moment: "scene" };
const FALLBACK_FIELDS = ["title", "line", "text", "scene", "reason", "why", "name", "option"];

export function mainField(type: string, draft: Record<string, unknown>): string | null {
  const preferred = MAIN_FIELD[type];
  if (preferred && (typeof draft[preferred] === "string" || draft[preferred] === undefined)) return preferred;
  return FALLBACK_FIELDS.find((key) => typeof draft[key] === "string") ?? null;
}

function textField(record: Record<string, unknown> | null, field: string | null): string {
  if (!record || !field) return "";
  const value = record[field];
  return typeof value === "string" ? redact(value, 300) : "";
}

const SKIP_KEY = /(_account|_link|_url|_note|^_|official|_check)/i;

/** A named item with the owner's own facts about it (a lineup act: tags, set, home, real or fictional), so the model
 * leans on what the owner supplied rather than on what it believes about a real artist. */
function describeItem(item: Record<string, unknown>): string {
  const name = String(item.name ?? item.label ?? "");
  if (name === "") return "";
  const facts = [
    Array.isArray(item.tags) ? item.tags.filter((t) => typeof t === "string").join(", ") : "",
    typeof item.set === "string" ? item.set : "",
    typeof item.home === "string" ? item.home : "",
    item.fictional === true ? "fictional act" : item.fictional === false ? "real roster artist" : "",
  ].filter((f) => f !== "");
  return facts.length ? `${name} (${facts.join("; ")})` : name;
}

/** The type settings worth showing Claude, flattened to "key: value" lines. */
function configLines(config: Record<string, unknown>): string[] {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(config)) {
    if (SKIP_KEY.test(key) || value === null || value === undefined || value === "") continue;
    const label = key.replace(/_/g, " ");
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      lines.push(`- ${label}: ${redact(String(value), 200)}`);
    } else if (Array.isArray(value)) {
      const items = value
        .map((item) => (typeof item === "string" || typeof item === "number" ? String(item)
          : item && typeof item === "object" ? describeItem(item as Record<string, unknown>) : ""))
        .filter((item) => item !== "")
        .slice(0, 12)
        .map((item) => redact(item, 120));
      if (items.length > 0) lines.push(`- ${label}: ${items.join(" / ")}`);
    }
  }
  return lines.slice(0, 20);
}

const TYPE_GUIDE: Record<string, { ask: string; critique: string }> = {
  line: {
    ask: "Each suggestion is ONE line: a lyric line (or, in script mode, one line of dialogue). In lyric mode, first pick the end word: it must share the final sound of the rhyme target (for -ol: gol, stol, domol) and must not be the target word itself; write it in 'ends_with'. Then write the line so it ends on exactly that word and has the target number of syllables (within the tolerance, default ±1) as sung. Count syllables as sung: one per vowel group; in Romanian, words joined by a hyphen or apostrophe (și-un, s-a, stinge-ncet) merge the touching vowels into one syllable. The line must read naturally between the lines before and after and continue their story. In script mode, 'ends_with' is the last word of the line.",
    critique: "Count the syllables of the fan's draft and compare with the target (say both numbers), and say whether its last word rhymes with the target. If there is no draft, say what a strong line here does.",
  },
  song_title: {
    ask: "Each suggestion is a song title (respect the maximum number of words if given) that fits the mood tags and the story in the brief. Not the title of a well-known existing song.",
    critique: "Say whether the fan's title fits the mood tags and the story, and one way to make it sharper or more memorable. If there is no draft, say what a strong title here does.",
  },
  lineup: {
    ask: "Each suggestion is the fan's REASON for the act the fan picked (named under 'The fan's pick'): one line, 40 to 180 characters, in the brief's language. Every suggestion is about that one act: never name, suggest or compare another act from the pool, and never treat an act's name as a song title. Tie the act to this exact slot: name the day or the hour, or one of the slot's wants (the 'wants' setting), or what the act's set could feel like at that moment. Use only the owner's labels given for the act (tags; set; home) and the slot details: no song or album titles, awards, streams, chart positions, past bookings, biography, or claims about real people. Write wishes and moods (\"should\", \"could\"), not facts. If no act is picked yet, write reasons that work for any act and name none.",
    critique: "Say whether the fan's reason names something specific to this slot (the day, the hour, a slot want) and to the act, and one way to make it more concrete. If there is no draft, say what a strong reason here does.",
  },
};
const GENERIC_GUIDE = {
  ask: "Each suggestion is the text of one entry for this Drop, short and specific.",
  critique: "Say what works in the fan's draft and one specific thing to improve. If there is no draft, say what a strong entry here does.",
};

export const SPARK_SYSTEM = [
  "You are Spark, the creative helper inside Drops, an app where fans co-create with artists and brands: the owner opens a Drop (a challenge), fans write entries, remix each other and vote, and the winner is made real.",
  "Help one fan with their entry. Return exactly 3 suggestions, each different in angle or imagery, and one critique of the fan's current draft.",
  "Rules: write in the Drop's language (Romanian with correct diacritics, or English, as the Drop says; if unsure, match the brief). Original words only: never quote or adapt lyrics or titles of existing songs. No real people's names unless the Drop itself names them. Nothing sexual, hateful, violent or insulting.",
  "Each suggestion text is the entry itself, ready to post: no quotation marks, no numbering, no explanation inside it. 'why' is under 12 words. The critique is one or two sentences, warm and specific, in English.",
].join("\n");

/** Lineup: the act the fan picked, with the owner's own labels for it; the suggestions are reasons for it alone. */
function pickLines(drop: SparkDrop, draft: Record<string, unknown> | null | undefined): string[] {
  if (drop.type !== "lineup") return [];
  const artist = typeof draft?.artist === "string" ? draft.artist.trim() : "";
  if (artist === "") return ["The fan's pick: (none yet)"];
  const pool = Array.isArray(drop.config.candidates) ? drop.config.candidates as Record<string, unknown>[] : [];
  const c = pool.find((x) => typeof x?.name === "string" && x.name.trim().toLowerCase() === artist.toLowerCase());
  return [`The fan's pick: ${redact(c ? describeItem(c) : artist, 160)}`];
}

export function sparkPrompt(input: SparkInput): string {
  const { drop } = input;
  const guide = TYPE_GUIDE[drop.type] ?? GENERIC_GUIDE;
  const field = mainField(drop.type, input.draft);
  const draftText = textField(input.draft, field);
  const parentText = textField(input.parent, field);
  return [
    `Drop type: ${drop.type}`,
    `Drop title: ${redact(drop.title, 120)}`,
    `Brief: ${redact(drop.brief, 500)}`,
    drop.allowed ? `What's allowed: ${redact(drop.allowed, 300)}` : "",
    "Details:",
    ...configLines(drop.config),
    "",
    `Task: ${guide.ask}`,
    `Critique: ${guide.critique}`,
    "",
    parentText ? `The fan is remixing this entry (suggestions must clearly differ from it): ${parentText}` : "",
    ...pickLines(drop, input.draft),
    `The fan's current draft: ${draftText || "(empty)"}`,
  ].filter((line, index, all) => line !== "" || (index > 0 && all[index - 1] !== "")).join("\n");
}

/**
 * Output schema. For `line`, each idea names its end word before the text: committing to the
 * rhyme first is what makes a fast model land it (measured, see the slice-4 report).
 */
export function sparkSchema(type: string): Record<string, unknown> {
  const item = type === "line"
    ? { properties: { ends_with: { type: "string" }, text: { type: "string" }, why: { type: "string" } }, required: ["ends_with", "text", "why"] }
    : { properties: { text: { type: "string" }, why: { type: "string" } }, required: ["text", "why"] };
  return {
    type: "object",
    properties: {
      ideas: { type: "array", items: { type: "object", ...item, additionalProperties: false } },
      critique: { type: "string" },
    },
    required: ["ideas", "critique"],
    additionalProperties: false,
  };
}

const clean = (value: unknown, max: number) =>
  typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().replace(/[{}[\]]+$/g, "").replace(/^["“„«]+|["”»]+$/g, "").trim().slice(0, max)
    : "";

/**
 * A note or critique: prose, so it ends on a whole sentence. A fragment glued to the last full stop
 * ("…door gesture.ault", the model's output breaking off) is dropped, and a note over the limit is
 * cut back to its last full sentence (or last whole word) instead of mid-word.
 */
export function prose(value: unknown, max: number): string {
  let text = clean(value, 4_000).replace(/(\p{L}[.!?…])\p{L}{1,8}$/u, "$1");
  if (text.length <= max) return text;
  text = text.slice(0, max);
  const stop = Math.max(text.lastIndexOf(". "), text.lastIndexOf("! "), text.lastIndexOf("? "));
  if (stop >= max * 0.4) return text.slice(0, stop + 1);
  const space = text.lastIndexOf(" ");
  return `${(space > 0 ? text.slice(0, space) : text).replace(/[\s,;:–-]+$/u, "")}…`;
}

export function parseSpark(value: unknown): SparkOut | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { ideas?: unknown; critique?: unknown };
  if (!Array.isArray(record.ideas)) return null;
  const seen = new Set<string>();
  const ideas: SparkIdeaOut[] = [];
  for (const idea of record.ideas) {
    if (!idea || typeof idea !== "object") continue;
    const text = clean((idea as SparkIdeaOut).text, 200);
    const key = text.toLowerCase();
    if (text === "" || seen.has(key)) continue;
    seen.add(key);
    ideas.push({ text, why: prose((idea as SparkIdeaOut).why, 120) });
    if (ideas.length === 3) break;
  }
  if (ideas.length === 0) return null;
  return { ideas, critique: prose(record.critique, 320) };
}
