/**
 * "Name the song" (the HACKSTAGE judges' ask: title ideas "in the artist's style" or in
 * general): the prompt, the output schema and the parser. Pure, so scripts/test-titles.mjs
 * tests it without a network. What reaches Claude: the Drop's own words (title, brief, mood
 * tags, our demo lyric lines, never real lyrics), the artist's released TITLES (public facts)
 * and titles already posted on the Drop, never who posted them.
 */
import { redact } from "@/ai/redact";
import { snippetLines, type SongConfig } from "@/drops/types/song_title/model";
import { langName, type StyleProfile } from "./style";

export type TitleMode = "style" | "general";

export const TITLE_CUES = ["language", "length", "imagery", "repetition", "numbers", "mood", "brief", "wordplay"] as const;
export type TitleCue = (typeof TITLE_CUES)[number];

export type TitlesInput = {
  mode: TitleMode;
  drop: { title: string; brief: string; config: SongConfig };
  /** Style mode only: the artist's name and released titles with their measured habits. */
  artist: { name: string; titles: string[]; style: StyleProfile } | null;
  /** The fan's current title, if any (ideas may build on it, never repeat it). */
  draft: string;
  /** Titles already posted on this Drop (ideas must differ). */
  posted: string[];
  /** How many ideas to ask for (a few more than shown, the guard drops near-copies). */
  ask: number;
};

export type ModelIdea = { title: string; why: string; cues: TitleCue[] };

/** How many released titles go into the prompt (newest first): enough for the habits, cheap. */
export const PROMPT_TITLES = 60;

export const TITLES_SYSTEM = [
  "You suggest song titles for Drops, a Romanian app where fans name an artist's unreleased song (a demo concept) and the artist picks a winner.",
  "Every title must be NEW: never a released song title (the artist's own or anyone else's famous song), never a light edit of one (a changed letter, a dropped word, a translation), and never a quote of lyrics.",
  "In style mode, borrow the artist's HABITS from their released titles (the language mix, the typical length, the kind of imagery, repeated words, numbers, punctuation and casing) but not their words: a fan should say 'she would do that', not 'that already exists'.",
  "In general mode, ignore any artist style: fit the brief and the mood, varied and catchy.",
  "Respect the Drop's limits: at most the given number of words and 40 characters. Use the language the Drop asks for; in style mode, mix languages the way the artist does.",
  "The five ideas should differ from each other in shape: not five variations of one phrase.",
  "'why' is one sharp line in English, under 18 words, specific to THIS artist and THIS idea: in style mode name the habit and one or two of their released titles that show it (for example: \"A one-word Romanian noun, the shape of 'Molii' and 'Opium'\"); in general mode name the brief or mood detail it picks up. Never a generic line like 'catchy and memorable'. 'cues' lists the cue kinds it uses.",
  "When a why names the artist's titles, copy them exactly as listed, in single quotes. Never name a title that is not in the list.",
  "Write correct Romanian when you write Romanian (gender agreement, articles, diacritics ă â î ș ț), and natural English or Spanish.",
  "The title is only the title: no quotation marks, no numbering, no artist name, no explanation.",
].join("\n");

const LANGUAGE_ASK: Record<string, string> = {
  any: "any (match the brief, or the artist's mix in style mode)",
  ro: "Romanian, with diacritics (ă â î ș ț)",
  en: "English",
  es: "Spanish",
  mix: "a mix of Romanian and English",
  mixed: "mixed (Romanian, English or both; in style mode, the artist's own mix)",
};

export function titlesPrompt(input: TitlesInput): string {
  const { drop, artist } = input;
  const c = drop.config;
  const lines = [
    `Mode: ${input.mode === "style" && artist ? `in the style of ${redact(artist.name, 80)}` : "general"}`,
    `Drop: ${redact(drop.title, 120)}`,
    `Brief: ${redact(drop.brief, 500)}`,
    c.artist ? `Artist (demo concept): ${redact(c.artist, 80)}` : "",
    c.mood_tags.length ? `Mood tags: ${c.mood_tags.map((t) => redact(t, 30)).join(", ")}` : "",
    snippetLines(c).length ? `Our demo lyric lines (written for this Drop, not a real song): ${snippetLines(c).map((l) => redact(l, 200)).join(" / ")}` : "",
    c.working_title ? `Working title (do not reuse it): ${redact(c.working_title, 80)}` : "",
    `Language: ${LANGUAGE_ASK[c.language] ?? langName(c.language)}`,
    `Limits: at most ${c.title_max_words} words and 40 characters.`,
  ];
  if (input.mode === "style" && artist) {
    lines.push(
      "",
      `${artist.name}'s released titles, newest first (style reference only, never reuse them):`,
      artist.titles.slice(0, PROMPT_TITLES).map((t) => redact(t, 60)).join(" | "),
      `Measured habits: ${artist.style.cues.join("; ")}.`,
    );
  }
  if (input.posted.length) lines.push("", `Titles fans already posted on this Drop (be different): ${input.posted.slice(0, 30).map((t) => redact(t, 60)).join(" | ")}`);
  lines.push("", input.draft.trim() ? `The fan's current title (ideas may build on it, not repeat it): ${redact(input.draft, 60)}` : "The fan has no title yet.");
  lines.push("", `Task: give ${input.ask} title ideas.`);
  return lines.filter((line, index, all) => line !== "" || (index > 0 && all[index - 1] !== "")).join("\n");
}

export function titlesSchema(): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      ideas: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            why: { type: "string" },
            cues: { type: "array", items: { type: "string", enum: [...TITLE_CUES] } },
          },
          required: ["title", "why", "cues"],
          additionalProperties: false,
        },
      },
    },
    required: ["ideas"],
    additionalProperties: false,
  };
}

/** A title as the fan would type it: one line, no wrapping quotes, numbering or trailing dot. */
export function cleanTitle(value: unknown): string {
  if (typeof value !== "string") return "";
  let title = value.replace(/\s+/g, " ").trim().replace(/^\d+[.)]\s+/, "");
  for (let pass = 0; pass < 2; pass += 1) title = title.replace(/^["“„«'‘]+|["”»'’]+$/g, "").replace(/\.$/, "").trim();
  return title.slice(0, 60);
}

function cleanWhy(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= 140) return text;
  const cut = text.slice(0, 140);
  const space = cut.lastIndexOf(" ");
  return `${(space > 60 ? cut.slice(0, space) : cut).replace(/[\s,;:–-]+$/u, "")}…`;
}

export function parseTitles(value: unknown): ModelIdea[] | null {
  if (!value || typeof value !== "object") return null;
  const raw = (value as { ideas?: unknown }).ideas;
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const ideas: ModelIdea[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const title = cleanTitle(record.title);
    const key = title.toLowerCase();
    if (title === "" || seen.has(key)) continue;
    seen.add(key);
    const cues = Array.isArray(record.cues)
      ? [...new Set(record.cues.filter((c): c is TitleCue => typeof c === "string" && (TITLE_CUES as readonly string[]).includes(c)))]
      : [];
    ideas.push({ title, why: cleanWhy(record.why), cues });
    if (ideas.length === 12) break;
  }
  return ideas.length ? ideas : null;
}
