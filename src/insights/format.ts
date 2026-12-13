import type { Segment } from "@/insights/api";

/** "38%" (or "0.3%" under 1%); "–" when there is nothing to divide. */
export function pct(part: number | null | undefined, whole = 1): string {
  if (typeof part !== "number" || !Number.isFinite(part) || !whole) return "–";
  const v = (100 * part) / whole;
  if (!Number.isFinite(v)) return "–";
  return v > 0 && v < 1 ? `${v.toFixed(1)}%` : `${Math.round(v)}%`;
}

/** "2.6×" */
export function times(x: number | null | undefined): string {
  if (typeof x !== "number" || !Number.isFinite(x)) return "–";
  return `${x.toFixed(1)}×`;
}

/** Short English names for the codes in the data; Intl.DisplayNames only as a lazy fallback (its first call costs ~300 ms at 4× CPU). */
const COUNTRY_NAME: Record<string, string> = {
  RO: "Romania", MD: "Moldova", GB: "UK", US: "USA", AE: "UAE", TR: "Türkiye", IT: "Italy", ES: "Spain", DE: "Germany",
  FR: "France", NL: "Netherlands", BE: "Belgium", IE: "Ireland", AT: "Austria", CH: "Switzerland", GR: "Greece", BG: "Bulgaria",
  HU: "Hungary", RS: "Serbia", UA: "Ukraine", PL: "Poland", CZ: "Czechia", SK: "Slovakia", PT: "Portugal", DK: "Denmark",
  SE: "Sweden", NO: "Norway", FI: "Finland", CA: "Canada", MX: "Mexico", BR: "Brazil", AR: "Argentina", AU: "Australia",
  NZ: "New Zealand", JP: "Japan", KR: "South Korea", CN: "China", IN: "India", IL: "Israel", CY: "Cyprus", MT: "Malta",
  HR: "Croatia", SI: "Slovenia", BA: "Bosnia", MK: "North Macedonia", AL: "Albania", ME: "Montenegro", LU: "Luxembourg",
  QA: "Qatar", SA: "Saudi Arabia", EG: "Egypt", MA: "Morocco", ZA: "South Africa", RU: "Russia", BY: "Belarus", LT: "Lithuania",
  LV: "Latvia", EE: "Estonia", IS: "Iceland",
};
let regions: Intl.DisplayNames | null | undefined;
export function countryName(cc: string): string {
  const known = COUNTRY_NAME[cc];
  if (known) return known;
  try {
    if (regions === undefined) regions = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
    return regions?.of(cc) ?? cc;
  } catch {
    return cc;
  }
}

export const SEGMENT_LABEL: Record<Segment, string> = {
  RO: "Romania",
  MD: "Moldova",
  diaspora: "Diaspora",
  global: "Global fans",
};

/** Who the segment is, as the subject of a sentence. */
export const SEGMENT_PEOPLE: Record<Segment, string> = {
  RO: "Fans in Romania",
  MD: "Fans in Moldova",
  diaspora: "The diaspora",
  global: "Global fans",
};

const LANG: Record<string, string> = { en: "English", mixed: "bilingual", es: "Spanish", tr: "Turkish", it: "Italian", fr: "French", de: "German" };
/** ["en","mixed"] → "English or bilingual" */
export function langList(langs: string[] | null | undefined): string {
  const names = (langs ?? []).map((l) => LANG[l] ?? l.toUpperCase()).filter(Boolean);
  if (names.length === 0) return "non-Romanian";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

// Formatters are created on first use, not when the module loads.
const lazy = (opts: Intl.DateTimeFormatOptions) => { let f: Intl.DateTimeFormat | null = null; return () => (f ??= new Intl.DateTimeFormat("en-GB", opts)); };
const opened = lazy({ weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" });
/** "Sunday 21:05" in Bucharest time. */
export function openedAt(iso: string): string {
  return opened().format(new Date(iso)).replace(" at ", " ").replace(",", "");
}

const dayFmt = lazy({ day: "numeric", month: "short", timeZone: "Europe/Bucharest" });
const hourFmt = lazy({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" });
export function bucketLabel(iso: string, bucketSeconds: number | null): string {
  return (bucketSeconds ?? 86_400) < 86_400 ? hourFmt().format(new Date(iso)) : dayFmt().format(new Date(iso));
}

/** Category → chart token (DESIGN §8 fixed order). */
export const CATEGORY_VAR: Record<string, string> = {
  music: "var(--chart-1)",
  festival: "var(--chart-2)",
  film: "var(--chart-3)",
  sport: "var(--chart-4)",
  design: "var(--chart-5)",
  merch: "var(--chart-6)",
  game: "var(--chart-7)",
  brand: "var(--chart-8)",
};
export const CATEGORY_LABEL: Record<string, string> = {
  music: "Music", festival: "Festival", film: "Film", sport: "Sport", design: "Design", merch: "Merch", game: "Game", brand: "Brand",
};

export const TYPE_LABEL: Record<string, string> = {
  line: "Write the line", song_title: "Name the song", lineup: "Book the lineup", choice: "Call it",
  design: "Design it", merch: "Wear it", video_moment: "Shape the video",
};

/** Short quote of a fan's words for a sentence: „…” and trimmed. */
export function quote(label: string, max = 48): string {
  const t = label.trim();
  return `„${t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t}”`;
}
