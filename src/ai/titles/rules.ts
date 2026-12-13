/**
 * "Name the song" without AI: title ideas from simple, visible rules, used only when the AI is
 * off, resting or did not answer, and always labelled (source "rules", a why that starts with
 * "Rules:"). Built from mood words for the Drop's tags, a few title shapes per language, the
 * Drop's own words (our demo lyric lines and the brief, when they are in the same language) and,
 * in the artist's style, their measured habits (one-worders, doubled words, clock times), each
 * why naming the artist's titles that show the habit. Deterministic. Pure.
 */
import { snippetLines, type SongConfig } from "@/drops/types/song_title/model";
import { squash, words } from "@/drops/types/shared/text";
import { catalogueLang, langName, like, type StyleProfile } from "./style";

export type RawIdea = { title: string; why: string; cues: string[] };
type Lang = "en" | "ro" | "es";

/** Mood words per language; each also passes the create sheet's mood check for its tag. */
const MOOD_WORDS: { keys: string[]; en: string[]; ro: string[]; es: string[] }[] = [
  { keys: ["night", "noapte", "dark"], en: ["Midnight", "Neon", "Moon"], ro: ["Noapte", "Lună", "Neon"], es: ["Noche", "Luna", "Neón"] },
  { keys: ["summer", "vara", "sun", "warm", "latin", "verano"], en: ["Summer", "Sun", "Golden"], ro: ["Vară", "Soare", "Mare"], es: ["Verano", "Sol", "Fiesta"] },
  { keys: ["sea", "mare", "beach"], en: ["Waves", "Salt", "Ocean"], ro: ["Valuri", "Mare", "Nisip"], es: ["Mar", "Olas", "Sal"] },
  { keys: ["sunrise", "first light", "dawn"], en: ["Sunrise", "Morning", "Light"], ro: ["Răsărit", "Zori", "Lumină"], es: ["Amanecer", "Luz"] },
  { keys: ["city", "metro", "oras"], en: ["City Lights", "Metro", "Street"], ro: ["Metrou", "Oraș", "Bloc"], es: ["Ciudad", "Metro"] },
  { keys: ["leaving", "train", "nostalgic", "bittersweet"], en: ["Last Train", "Goodbye", "Back Again"], ro: ["Peron", "Dor", "Tren"], es: ["Adiós", "Tren"] },
  { keys: ["love", "dragoste", "amor"], en: ["Heart", "Kiss", "Love"], ro: ["Inimă", "Sărut", "Dragoste"], es: ["Amor", "Corazón", "Beso"] },
  { keys: ["dance", "party", "upbeat", "house", "danceable", "dance-pop"], en: ["Dance", "Move", "Loop"], ro: ["Dans", "Ritm", "Petrecere"], es: ["Baila", "Ritmo", "Fiesta"] },
  { keys: ["weekend", "friends"], en: ["Friday", "Weekend", "Crew"], ro: ["Vineri", "Weekend", "Gașca"], es: ["Viernes", "Amigos"] },
  { keys: ["dreamy", "fog", "guitars", "slow"], en: ["Dream", "Fog", "Slow"], ro: ["Vis", "Ceață", "Încet"], es: ["Sueño", "Niebla"] },
];

/** Title shapes per language: {M} is a mood word. */
const SHAPES: Record<Lang, string[]> = {
  en: ["{M} Again", "Only {M}", "{M} Tonight", "{M} on Repeat", "No More {M}"],
  ro: ["{M} din nou", "Doar {M}", "{M} pe repeat", "Încă un {M}", "{M} până dimineață"],
  es: ["{M} Otra Vez", "Solo {M}", "{M} Hasta el Sol", "Mi {M}", "{M} Sin Final"],
};
const CLOCK: Record<Lang, string> = { en: "{M} at 3 AM", ro: "{M} la 3", es: "{M} a las 3" };

const STOP = new Set([
  "the", "and", "with", "your", "that", "this", "from", "what", "when", "will", "into", "about", "write", "title", "song", "name",
  "care", "este", "sunt", "pentru", "acum", "doar", "pana", "unde", "cand", "cine", "titlu", "piesa", "piesei", "melodia", "numele",
  "noastra", "nostru", "voastra", "mele", "tale", "lui", "lor", "cum", "mai", "fara", "spre", "dupa", "drop", "fans",
  "single", "next", "propose", "votes", "wins", "most", "people", "each", "other", "keep", "english", "romanian", "spanish",
  "romana", "engleza", "fanii", "propun", "voturi", "castiga", "needs", "named", "pretend", "pretends", "everyone", "tomorrow",
  "refuses", "missing", "track", "late", "first", "week", "pop", "tempo", "mid", "upbeat", "warm", "latin", "danceable", "slow",
]);

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const article = (word: string) => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
const SMALL = new Set(["on", "at", "of", "the", "a", "in", "to", "and"]);

function titleCase(text: string, lang: Lang): string {
  return text
    .split(" ")
    .map((w, i) => ((lang === "ro" && i > 0) || (i > 0 && SMALL.has(w.toLowerCase())) ? w.toLocaleLowerCase("ro") : w.charAt(0).toLocaleUpperCase("ro") + w.slice(1).toLocaleLowerCase("ro")))
    .join(" ")
    .replace(/\bAm\b/g, "AM");
}

function moodWords(tags: string[], lang: Lang): string[] {
  const out: string[] = [];
  for (const tag of tags) {
    const t = plain(tag);
    for (const mood of MOOD_WORDS) if (mood.keys.some((k) => t.includes(k))) for (const w of mood[lang]) if (!out.includes(w)) out.push(w);
  }
  if (out.length === 0) out.push(...{ en: ["Neon", "Midnight", "Heart"], ro: ["Neon", "Noapte", "Dor"], es: ["Neón", "Noche", "Amor"] }[lang]);
  return out;
}

const content = (w: string, tags: string[]) => {
  const p = plain(w);
  return p.length >= 4 && !STOP.has(p) && !/\d|-/.test(p) && !tags.some((t) => plain(t).includes(p));
};

/** The Drop's own words in `lang`: adjacent pairs ("metro stop") and single strong words. */
function ownWords(config: SongConfig, brief: string, lang: Lang): { pairs: string[]; singles: string[] } {
  const pairs: string[] = [];
  const singles: string[] = [];
  for (const source of [...snippetLines(config), ...brief.split(/[.;!?]/)]) {
    const sourceLang = catalogueLang(source);
    if (sourceLang !== lang && !(lang === "en" && sourceLang === "")) continue;
    const list = words(source);
    list.forEach((w, i) => {
      if (!content(w, config.mood_tags)) return;
      if (!singles.some((s) => plain(s) === plain(w))) singles.push(w);
      const next = list[i + 1];
      if (next && content(next, config.mood_tags)) pairs.push(`${w} ${next}`);
    });
  }
  return { pairs: pairs.slice(0, 4), singles: singles.slice(0, 6) };
}

export function rulesLang(config: SongConfig, brief: string, style: StyleProfile | null): Lang {
  if (config.language === "ro" || config.language === "en" || config.language === "es") return config.language;
  const fromStyle = style?.languages[0]?.lang;
  if (fromStyle === "ro" || fromStyle === "en" || fromStyle === "es") return fromStyle;
  const guess = catalogueLang(brief);
  return guess === "ro" || guess === "es" ? guess : "en";
}

/** Up to `n` ideas, none of them `avoid`ed (released titles, the working title, posted titles). */
export function rulesIdeas(input: { config: SongConfig; brief: string; style: StyleProfile | null; artist: string | null; n: number; avoid: (title: string) => boolean }): RawIdea[] {
  const { config, style, artist } = input;
  const lang = rulesLang(config, input.brief, style);
  const moods = moodWords(config.mood_tags, lang);
  const own = ownWords(config, input.brief, lang);
  const maxWords = Math.max(1, config.title_max_words);
  const tag = config.mood_tags[0] ?? "";
  const out: RawIdea[] = [];
  const add = (title: string, why: string, cues: string[]) => {
    const t = titleCase(title.replace(/\s+/g, " ").trim(), lang);
    if (t === "" || words(t).length > maxWords || t.length > 40) return;
    if (out.some((o) => squash(o.title) === squash(t)) || input.avoid(t)) return;
    out.push({ title: t, why, cues });
  };
  const m = (i: number) => moods[i % moods.length];
  const shape = (i: number, word: string) => SHAPES[lang][i % SHAPES[lang].length].replace("{M}", word);
  const habitOf = (titles: string[]) => (artist && titles.length ? `, like ${artist}'s ${like(titles)}` : "");

  if (style && style.repeatShare >= 0.04) add(`${m(0)} ${m(0)}`, `Rules: a doubled word${habitOf(style.examples.repeat)}`, ["repetition", "mood"]);
  add(m(0), `Rules: one ${langName(lang)} mood word${tag ? ` for “${tag}”` : ""}${style && style.oneWordShare >= 0.2 ? habitOf(style.examples.oneWord) : ""}`, ["mood", "length", "language"]);
  add(shape(0, m(1)), `Rules: ${article(langName(lang))} title shape around a mood word`, ["mood", "language"]);
  if (style && style.numberShare >= 0.04) add(CLOCK[lang].replace("{M}", m(2)), `Rules: a clock time${habitOf(style.examples.number)}`, ["numbers", "mood"]);
  if (own.pairs[0]) add(own.pairs[0], "Rules: an image straight from the Drop's brief", ["imagery", "brief"]);
  if (own.singles[0]) add(own.singles[0], "Rules: the strongest word in the Drop's brief", ["imagery", "brief", "length"]);
  for (let i = 1; out.length < input.n && i < 12; i += 1) {
    add(shape(i, m(i + 1)), `Rules: ${article(langName(lang))} title shape around a mood word`, ["mood", "language"]);
    if (own.pairs[i]) add(own.pairs[i], "Rules: an image straight from the Drop's brief", ["imagery", "brief"]);
  }
  return out.slice(0, input.n);
}
