/**
 * "Name the song": an artist's title habits, measured from their released titles (the artist
 * catalogue, titles only). Pure: the prompt, the rules fallback and the tests share it.
 */
import { squash, words } from "@/drops/types/shared/text";

export type CatalogueTitle = { title: string; year: number | null; role: string };

export type Catalogue = {
  artistId: string;
  artist: string;
  titles: CatalogueTitle[];
  sourceUrl: string;
  sourceName: string;
  checkedOn: string;
};

export type StyleProfile = {
  count: number;
  /** Share of titles per language (ro, en, es, tr), most common first. */
  languages: { lang: string; share: number }[];
  medianWords: number;
  maxWords: number;
  oneWordShare: number;
  /** "Bop Bop", "Gimme Gimme", "Talk Talk". */
  repeatShare: number;
  numberShare: number;
  capsShare: number;
  /** The most recent titles, newest first (what the artist sounds like now). */
  recent: string[];
  /** Released titles that show each habit, newest first (up to 3): the "like …" in a why. */
  examples: { oneWord: string[]; repeat: string[]; number: string[]; caps: string[]; byLang: Record<string, string[]> };
  /** Plain-language cues, e.g. "mostly English (58%), Spanish and Romanian too". */
  cues: string[];
};

const LANG_NAME: Record<string, string> = { ro: "Romanian", en: "English", es: "Spanish", tr: "Turkish", ru: "Russian", fr: "French" };

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const set = (list: string) => new Set(list.split(" "));
/** Common words per language, compared without diacritics. Small on purpose: titles are short. */
const LEXICON: Record<string, Set<string>> = {
  ro: set("si in la de cu nu mea meu mei mele tu ta tau tale noi voi mai ce sa te ma pe din fara unde cum cand sub pana ca cel cea cei ale al lui lor esti sunt e o un doar tot toate acasa inapoi aici acum azi bine rau dragoste dragostea iubire iubirea inima inimi dor vara noapte noaptea seara ani lumea lumina vise vis ochii viata luna soare mare ploua oras zi ora prieten cineva nimeni nimic dans ceva dupa spre vorbe pielea pumni pereti lacrimi scara etajul anii fata tata mama"),
  en: set("the you me my i it to of on love up down all your we be baby time night day go get like what when dont cant im its no yes one good bad girl boy heart kiss dance party crazy sexy wild more than friends lover eyes sun summer hot fire light lights tonight forever never always again back home world life feel feeling just with without for in out shut deep think about could be something nothing hurts tears instructions favourite favorite man way talk later watch scared shot friend sunday everybody somewhere take send beautiful lie"),
  es: set("el la los las mi tu amor corazon noche verano sol mar y que te quiero baila bailando fiesta loca loco dame mano una favela papi tranquilo dinero peligrosa caliente gusta me muy bonita como besame besos vida conmigo momento ruleta un manera vas"),
  fr: set("je tu les des le la de et moi toi laisse tomber filles cest vie trois menage rendez vous"),
};
const RO_ENDING = /(ului|ilor|este|eaza|ii|ele|ul|ea|esc)$/;

/**
 * The language of a released title, or "" when it can't tell (a name, "Opium"). Better than the
 * entry guess (detectLang) for catalogues: most Romanian titles are written without diacritics.
 */
export function catalogueLang(title: string): string {
  if (/\p{Script=Cyrillic}/u.test(title)) return "ru";
  if (/[ăâîșşțţ]/i.test(title)) return "ro";
  if (/[áíóúñ¿¡]/i.test(title)) return "es";
  const list = words(plain(title)).map((w) => w.replace(/[^a-z]/g, "")).filter(Boolean);
  if (list.length === 0) return "";
  const hits = Object.entries(LEXICON).map(([lang, lexicon]) => ({ lang, n: list.filter((w) => lexicon.has(w)).length }));
  hits.sort((a, b) => b.n - a.n || (a.lang === "ro" ? -1 : b.lang === "ro" ? 1 : 0));
  if (hits[0].n > 0 && hits[0].n > (hits[1]?.n ?? 0)) return hits[0].lang;
  if (hits[0].n > 0 && hits[0].lang === "ro") return "ro";
  if (list.some((w) => w.length > 4 && RO_ENDING.test(w))) return "ro";
  return "";
}
export const langName = (code: string) => LANG_NAME[code] ?? code;

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** Two words the same, side by side: "Bop Bop", "Ba ba ba". */
export function hasRepeat(title: string): boolean {
  const list = words(title).map((w) => squash(w));
  return list.some((w, i) => i > 0 && w !== "" && w === list[i - 1]);
}

const isCaps = (title: string) => /\p{Lu}{3,}/u.test(title) && title === title.toUpperCase() && /\p{L}/u.test(title);

export function styleOf(titles: CatalogueTitle[]): StyleProfile {
  // Lead and featured singles carry the artist's voice best; promotional ones count too.
  const list = titles.filter((t) => t.title.trim() !== "");
  const n = Math.max(1, list.length);
  const counts = new Map<string, number>();
  let known = 0;
  const sizes: number[] = [];
  let repeats = 0, numbers = 0, caps = 0, oneWord = 0;
  const examples: StyleProfile["examples"] = { oneWord: [], repeat: [], number: [], caps: [], byLang: {} };
  const keep = (bucket: string[], title: string) => { if (bucket.length < 3 && !bucket.includes(title)) bucket.push(title); };
  for (const t of [...list].sort((a, b) => (b.year ?? 0) - (a.year ?? 0))) {
    const lang = catalogueLang(t.title);
    if (lang) {
      known += 1;
      counts.set(lang, (counts.get(lang) ?? 0) + 1);
      keep((examples.byLang[lang] ??= []), t.title);
    }
    const size = words(t.title).length;
    sizes.push(size);
    if (size === 1) { oneWord += 1; keep(examples.oneWord, t.title); }
    if (hasRepeat(t.title)) { repeats += 1; keep(examples.repeat, t.title); }
    if (/\d/.test(t.title)) { numbers += 1; keep(examples.number, t.title); }
    if (isCaps(t.title)) { caps += 1; keep(examples.caps, t.title); }
  }
  sizes.sort((a, b) => a - b);
  // Shares of the titles whose language is clear (names and loanwords like "Opium" are not).
  const languages = [...counts.entries()].map(([lang, c]) => ({ lang, share: c / Math.max(1, known) })).sort((a, b) => b.share - a.share);
  const recent = [...list].sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, 12).map((t) => t.title);
  const medianWords = sizes.length ? sizes[Math.floor((sizes.length - 1) / 2)] : 2;
  const profile: StyleProfile = {
    count: list.length,
    languages,
    medianWords,
    maxWords: sizes.length ? sizes[sizes.length - 1] : 4,
    oneWordShare: oneWord / n,
    repeatShare: repeats / n,
    numberShare: numbers / n,
    capsShare: caps / n,
    recent,
    examples,
    cues: [],
  };
  profile.cues = cuesOf(profile);
  return profile;
}

/** "Bop Bop", "Gimme Gimme" (typographic quotes, as the app shows titles). */
export const like = (titles: string[], n = 2) => titles.slice(0, n).map((t) => `“${t}”`).join(" and ");

function cuesOf(p: StyleProfile): string[] {
  const cues: string[] = [];
  const [first, ...rest] = p.languages;
  if (first) {
    const others = rest.filter((l) => l.share >= 0.08).map((l) => `${langName(l.lang)} (${like(p.examples.byLang[l.lang] ?? [], 1)})`);
    cues.push(`${first.share >= 0.75 ? "almost all" : "mostly"} ${langName(first.lang)} (${pct(first.share)}, e.g. ${like(p.examples.byLang[first.lang] ?? [])})${others.length ? `, also ${others.join(" and ")}` : ""}`);
  }
  cues.push(`short: ${p.medianWords === 1 ? "one word" : `${p.medianWords} words`} is typical${p.oneWordShare >= 0.2 ? `, ${pct(p.oneWordShare)} are one word (${like(p.examples.oneWord)})` : ""}`);
  if (p.repeatShare >= 0.04) cues.push(`repeated words, like a chant (${pct(p.repeatShare)}: ${like(p.examples.repeat)})`);
  if (p.numberShare >= 0.04) cues.push(`numbers and clock times (${pct(p.numberShare)}: ${like(p.examples.number)})`);
  if (p.capsShare >= 0.04) cues.push(`ALL-CAPS titles (${pct(p.capsShare)}: ${like(p.examples.caps)})`);
  return cues;
}
