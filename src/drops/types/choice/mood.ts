/**
 * Call the shot, by mood: the mood library, each option's feel, and the rules ranking that stands
 * in when the AI is off. Pure and dependency-free: the create sheet, the /api/ai/mood route and
 * scripts/test-mood.mjs all load it.
 *
 * The feel of an option is seven traits from 0 to 1 (seeded per option in config.options[].traits;
 * read from its words when an owner's option has none). A mood is a target on the traits that
 * matter to it, with a weight each. The rules fit is 1 minus the weighted distance between the two.
 */

export const TRAITS = ["energy", "tension", "light", "warmth", "scale", "rawness", "nostalgia"] as const;
export type Trait = (typeof TRAITS)[number];
export type Traits = Record<Trait, number>;

/** What the AI and the rules know about one option. Built from config.options by the caller. */
export type OptionFacts = {
  id: string;
  label: string;
  note?: string | null;
  tags?: string[] | null;
  traits?: Partial<Traits> | null;
};

export type MoodDef = {
  key: string;
  label: string;
  /** What the mood asks of a moment, in a few words (shown under the chips, sent to the AI). */
  gloss: string;
  /** Target per trait: [value 0..1, weight]. Traits left out do not count. */
  target: Partial<Record<Trait, [number, number]>>;
  /** Words a fan may type for it, English and Romanian, lower case, no diacritics needed. */
  words: string[];
};

export const MOODS: MoodDef[] = [
  { key: "tense", label: "Tense", gloss: "suspense that keeps building",
    target: { tension: [0.95, 1], energy: [0.55, 0.4], light: [0.25, 0.5] },
    words: ["tense", "anxious", "nervous", "suspense", "suspenseful", "edgy", "uneasy", "thriller", "on edge", "stressed", "tensionat", "incordat", "stresat", "agitat"] },
  { key: "eerie", label: "Eerie", gloss: "quiet, wrong, a chill down the neck",
    target: { tension: [0.8, 0.8], energy: [0.15, 0.6], light: [0.15, 0.6], warmth: [0.15, 0.5] },
    words: ["eerie", "creepy", "spooky", "haunting", "haunted", "uncanny", "ghostly", "chilling", "unsettling", "mysterious", "scary", "horror", "fear", "misterios", "ciudat", "infiorator", "frica", "groaza"] },
  { key: "euphoric", label: "Euphoric", gloss: "hands up, everyone at once",
    target: { energy: [0.95, 0.8], light: [0.95, 1], warmth: [0.7, 0.4], scale: [0.75, 0.4], tension: [0.1, 0.4] },
    words: ["euphoric", "happy", "joyful", "joy", "ecstatic", "elated", "hype", "hyped", "celebratory", "celebrate", "party", "bliss", "fericit", "euforic", "vesel", "bucuros", "extaz", "petrecere"] },
  { key: "nostalgic", label: "Nostalgic", gloss: "a look back that aches a little",
    target: { nostalgia: [0.95, 1], warmth: [0.75, 0.5], energy: [0.35, 0.3] },
    words: ["nostalgic", "wistful", "bittersweet", "sentimental", "memories", "memory", "retro", "throwback", "longing", "homesick", "melancholic", "melancholy", "sad", "nostalgie", "dor", "amintiri", "trist", "melancolic"] },
  { key: "raw", label: "Raw", gloss: "rough edges, nothing polished",
    target: { rawness: [0.95, 1], energy: [0.75, 0.3] },
    words: ["raw", "gritty", "honest", "rough", "unpolished", "real", "stripped", "live", "punk", "brut", "crud", "sincer"] },
  { key: "cinematic", label: "Cinematic", gloss: "wide, slow, made for a big screen",
    target: { scale: [0.95, 1], tension: [0.55, 0.3], rawness: [0.2, 0.4] },
    words: ["cinematic", "filmic", "sweeping", "dramatic", "grand", "movie", "film", "widescreen", "cinematografic", "dramatic"] },
  { key: "tender", label: "Tender", gloss: "close, soft, one person to another",
    target: { warmth: [0.95, 1], energy: [0.2, 0.5], tension: [0.1, 0.4], scale: [0.2, 0.4] },
    words: ["tender", "soft", "gentle", "romantic", "loving", "love", "warm", "intimate", "sweet", "cozy", "tandru", "romantic", "dulce", "iubire", "cald", "duios"] },
  { key: "wild", label: "Wild", gloss: "loud, loose, out of control",
    target: { energy: [1, 1], rawness: [0.75, 0.4], light: [0.7, 0.3], tension: [0.3, 0.2] },
    words: ["wild", "chaotic", "crazy", "rowdy", "energetic", "mosh", "rave", "frenzy", "unhinged", "nebun", "salbatic", "haos", "dezlantuit"] },
  { key: "dreamy", label: "Dreamy", gloss: "floating, hazy, time slows down",
    target: { energy: [0.2, 0.6], rawness: [0.1, 0.5], light: [0.6, 0.3], tension: [0.15, 0.5], nostalgia: [0.6, 0.2] },
    words: ["dreamy", "hazy", "floaty", "ethereal", "calm", "chill", "relaxed", "peaceful", "serene", "mellow", "sleepy", "visator", "linistit", "relaxat", "calm"] },
  { key: "dark", label: "Dark", gloss: "no light, heavy, a little dangerous",
    target: { light: [0.05, 1], tension: [0.7, 0.5], warmth: [0.2, 0.3] },
    words: ["dark", "grim", "sinister", "ominous", "bleak", "gloomy", "brooding", "noir", "sombre", "somber", "intunecat", "sumbru", "negru"] },
  { key: "playful", label: "Playful", gloss: "a wink, a laugh, nothing too serious",
    target: { light: [0.9, 0.7], tension: [0.05, 0.6], warmth: [0.7, 0.4], scale: [0.3, 0.2], energy: [0.6, 0.3] },
    words: ["playful", "fun", "funny", "silly", "cheeky", "quirky", "goofy", "comedy", "amuzant", "jucaus", "haios", "comic"] },
  { key: "epic", label: "Epic", gloss: "huge, triumphant, built to be remembered",
    target: { scale: [1, 1], energy: [0.8, 0.5], light: [0.6, 0.2] },
    words: ["epic", "huge", "triumphant", "heroic", "anthemic", "massive", "monumental", "glorious", "grandios", "imens"] },
  { key: "mythic", label: "Mythic", gloss: "old stories, ritual, something ancient",
    target: { nostalgia: [0.9, 0.6], scale: [0.8, 0.6], tension: [0.5, 0.3], warmth: [0.3, 0.2] },
    words: ["mythic", "folklore", "folk", "legend", "legendary", "ancient", "ritual", "mystical", "fairy tale", "myth", "basm", "legenda", "mitic", "stravechi", "traditional", "traditie"] },
  { key: "hopeful", label: "Hopeful", gloss: "a door opening, the year ahead",
    target: { light: [0.8, 0.8], warmth: [0.7, 0.5], tension: [0.15, 0.4], nostalgia: [0.3, 0.2] },
    words: ["hopeful", "optimistic", "uplifting", "bright", "inspiring", "new start", "fresh start", "sunrise", "hope", "speranta", "optimist", "luminos"] },
];

const BY_KEY = new Map(MOODS.map((m) => [m.key, m]));
export const moodByKey = (key: string | null | undefined): MoodDef | null => (key ? BY_KEY.get(key) ?? null : null);

/** Lower case, no diacritics, single spaces: how typed words are compared. */
export function plain(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9' -]+/g, " ").replace(/\s+/g, " ").trim();
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/**
 * A mood a fan typed, read against the library: an exact word or phrase first, then a close spelling
 * (one typo in words of 5+ letters). Null when nothing matches: only the AI can read that one.
 */
export function resolveMood(input: string): MoodDef | null {
  const text = plain(input);
  if (text === "") return null;
  const exact = BY_KEY.get(text);
  if (exact) return exact;
  const tokens = text.split(" ");
  for (const mood of MOODS) {
    for (const word of mood.words) {
      if (word.includes(" ") ? ` ${text} `.includes(` ${word} `) : tokens.includes(word)) return mood;
    }
  }
  for (const mood of MOODS) {
    for (const word of [mood.key, ...mood.words]) {
      if (word.length >= 5 && tokens.some((t) => t.length >= 4 && editDistance(t, word) <= 1)) return mood;
    }
  }
  return null;
}

/**
 * Words that carry a feel, for options an owner typed without traits. Each stem nudges a few
 * traits; an option's feel is the average of its matches per trait, 0.5 where nothing matched.
 */
const LEXICON: [RegExp, Partial<Traits>][] = [
  [/\b(silence|silent|quiet|hush|liniste|tacere)\b/, { energy: 0.05, tension: 0.7 }],
  [/\b(whisper|candle|lumanare|soapta)/, { energy: 0.1, tension: 0.6, warmth: 0.55, scale: 0.1 }],
  [/\b(slow|ballad|lent|balada|acoustic|piano|unplugged)/, { energy: 0.2, warmth: 0.75, rawness: 0.5 }],
  [/\b(loud|fast|banger|drop|rave|mosh|pogo)/, { energy: 0.95, rawness: 0.7 }],
  [/\b(dance|party|club|disco|petrecere)/, { energy: 0.85, light: 0.8, warmth: 0.6 }],
  [/\b(sunrise|sun|summer|beach|soare|vara|plaja|rasarit)/, { light: 0.9, warmth: 0.75, tension: 0.15 }],
  [/\b(night|midnight|noapte|noaptea|4 a\.?m|dark|intuneric)/, { light: 0.2, tension: 0.45 }],
  [/\b(fog|mist|ceata|haze)/, { tension: 0.6, light: 0.3, energy: 0.3 }],
  [/\b(frozen|ice|snow|winter|cold|inghet|zapada|iarna|frig)/, { warmth: 0.1, light: 0.35, energy: 0.2 }],
  [/\b(wolf|wolves|lup|lupi)/, { tension: 0.9, energy: 0.7, warmth: 0.1 }],
  [/\b(eyes|ochi|stare|watch)/, { tension: 0.8 }],
  [/\b(mask|masks|masti|masca)/, { tension: 0.75, nostalgia: 0.7 }],
  [/\b(bell|church|clopot|biserica)/, { tension: 0.6, scale: 0.6, nostalgia: 0.75 }],
  [/\b(legend|folk|folklore|hora|village|sat|grandmother|bunica|shepherd|cioban|ritual)/, { nostalgia: 0.9, warmth: 0.45 }],
  [/\b(chant|crowd|stadium|terrace|whole room|everyone|toata sala|peluza|scandare)/, { scale: 0.9, warmth: 0.85, rawness: 0.9, energy: 0.9 }],
  [/\b(first single|classic|old|throwback|original|first song|primul|vechi)/, { nostalgia: 0.85, warmth: 0.65 }],
  [/\b(new|newest|premiere|first play|unreleased|debut|noua|premiera)/, { nostalgia: 0.05, tension: 0.45 }],
  [/\b(edit|remix|extended)/, { rawness: 0.2, energy: 0.75 }],
  [/\b(countdown|fireworks|artificii|numaratoare)/, { tension: 0.6, scale: 0.9, energy: 0.7 }],
  [/\b(taxi|night-shift|night shift|driver)/, { light: 0.25, rawness: 0.75, tension: 0.5, scale: 0.2 }],
  [/\b(lighthouse|sea|far|mare|ocean)/, { scale: 0.65, warmth: 0.3, energy: 0.2 }],
  [/\b(wedding|nunta)/, { light: 0.85, warmth: 0.65, energy: 0.7 }],
  [/\b(hates|hate|uraste)/, { light: 0.55, rawness: 0.55, tension: 0.35 }],
  [/\b(chess|hustler|sah)/, { tension: 0.6, rawness: 0.6, scale: 0.2 }],
  [/\b(ferry|river|delta|danube|dunare|boat)/, { energy: 0.3, scale: 0.6, warmth: 0.55, nostalgia: 0.6 }],
  [/\b(train|tren|station|gara)/, { nostalgia: 0.8, warmth: 0.6 }],
  [/\b(encore|anthem|imn|singalong|sing)/, { scale: 0.85, warmth: 0.8, energy: 0.8, light: 0.75 }],
  [/\b(sad|cry|tears|trist|lacrimi)/, { light: 0.2, warmth: 0.6, energy: 0.2 }],
  [/\b(funny|joke|comedy|glum|haios)/, { light: 0.9, tension: 0.1 }],
  [/\b(trailer|cinematic|film|movie)/, { scale: 0.8 }],
  [/\b(city|oras|bucharest|bucuresti|cluj|iasi|timisoara|chisinau)/, { rawness: 0.55, energy: 0.6 }],
];

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5);

/** The feel of an option: its seeded traits, filled in from its words where a trait is missing. */
export function optionTraits(option: OptionFacts): Traits {
  const text = plain([option.label, option.note ?? "", ...(option.tags ?? [])].join(" "));
  const sums: Partial<Record<Trait, { total: number; n: number }>> = {};
  for (const [re, nudge] of LEXICON) {
    if (!re.test(text)) continue;
    for (const [trait, value] of Object.entries(nudge) as [Trait, number][]) {
      const s = (sums[trait] ??= { total: 0, n: 0 });
      s.total += value;
      s.n += 1;
    }
  }
  const out = {} as Traits;
  for (const trait of TRAITS) {
    const seeded = option.traits?.[trait];
    const s = sums[trait];
    out[trait] = typeof seeded === "number" ? clamp01(seeded) : s ? clamp01(s.total / s.n) : 0.5;
  }
  return out;
}

/** Words for a trait at its high and low end, for the rules why. */
const TRAIT_WORDS: Record<Trait, [string, string]> = {
  energy: ["high energy", "stillness"],
  tension: ["suspense", "ease"],
  light: ["brightness", "darkness"],
  warmth: ["warmth", "cold"],
  scale: ["sheer scale", "intimacy"],
  rawness: ["rough edges", "polish"],
  nostalgia: ["memory", "newness"],
};
const traitWord = (trait: Trait, value: number) => (value >= 0.5 ? TRAIT_WORDS[trait][0] : TRAIT_WORDS[trait][1]);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export type Ranked = { id: string; fit: number; why: string };

/** Rules fit of one option for one mood, 0..100, with the traits that decided it. */
export function rulesFit(option: OptionFacts, mood: MoodDef): { fit: number; best: Trait[]; worst: Trait | null; traits: Traits } {
  const traits = optionTraits(option);
  let weighted = 0;
  let weights = 0;
  const closeness: { trait: Trait; c: number; w: number }[] = [];
  for (const [trait, [value, weight]] of Object.entries(mood.target) as [Trait, [number, number]][]) {
    const d = traits[trait] - value;
    weighted += weight * d * d;
    weights += weight;
    closeness.push({ trait, c: 1 - Math.abs(d), w: weight });
  }
  let fit = weights > 0 ? 1 - Math.sqrt(weighted / weights) : 0.5;
  // The option names the mood itself (in a tag or its words): a small, explainable nudge.
  const text = ` ${plain([option.label, option.note ?? "", ...(option.tags ?? [])].join(" "))} `;
  if ([mood.key, ...mood.words].some((w) => text.includes(` ${w} `))) fit += 0.06;
  // Only traits the option clearly has (away from the neutral middle) are named in the why.
  const marked = (t: Trait) => Math.abs(traits[t] - 0.5) >= 0.15;
  const best = closeness.filter((x) => x.c >= 0.75 && x.w >= 0.4 && marked(x.trait)).sort((a, b) => b.c * b.w - a.c * a.w).map((x) => x.trait).slice(0, 2);
  const worst = closeness.filter((x) => x.c < 0.5 && x.w >= 0.3 && marked(x.trait)).sort((a, b) => a.c * b.w - b.c * a.w)[0]?.trait ?? null;
  // Calibrated to the AI's bands: a neutral option (every trait 0.5) lands near 50, a perfect one at
  // 100, and below 60 means "not this mood", as in the AI answer (FITS_MOOD).
  return { fit: Math.round(clamp01((fit - 0.3) / 0.7) * 100), best, worst, traits };
}

/**
 * One line in words, led by the option's own tags: which of its traits meet the mood and which
 * pull away from it ("Silence, ice: stillness and darkness, right on eerie.").
 */
function rulesWhy(mood: MoodDef, r: ReturnType<typeof rulesFit>, option: OptionFacts): string {
  const name = mood.label.toLowerCase();
  const good = r.best.map((t) => traitWord(t, r.traits[t]));
  const bad = r.worst ? traitWord(r.worst, r.traits[r.worst]) : null;
  // "Right on" only for a strong fit (85+), the band the sheet calls "Strong fit".
  const body = r.fit >= 85 && good.length > 0 ? `${good.join(" and ")}, right on ${name}.`
    : good.length > 0 && bad ? `${good[0]} fits ${name}; ${bad} pulls away.`
      : good.length > 0 ? `${good[0]} leans ${name}.`
        : bad ? `${bad} works against ${name}.`
          : `neither for nor against ${name}.`;
  const tags = (option.tags ?? []).map((t) => t.trim()).filter(Boolean);
  let lead = "";
  for (const tag of tags.slice(0, 2)) {
    const next = lead ? `${lead}, ${tag}` : tag;
    if (next.length + body.length + 2 > 88) break;
    lead = next;
  }
  return lead ? `${cap(lead)}: ${body}` : cap(body);
}

/** The rules ranking: every option, best fit first (ties keep the owner's order). */
export function rankByRules(options: OptionFacts[], mood: MoodDef): Ranked[] {
  return options
    .map((o, i) => {
      const r = rulesFit(o, mood);
      return { id: o.id, fit: r.fit, why: rulesWhy(mood, r, o), i };
    })
    .sort((a, b) => b.fit - a.fit || a.i - b.i)
    .map(({ id, fit, why }) => ({ id, fit, why }));
}

/**
 * The moods worth offering on this Drop: the owner's own list when set (library moods by key or
 * word, other words kept as typed), else the library moods that split these options the most
 * (spread of fits plus the best fit), skipping a mood that ranks them the same way as one already
 * chosen.
 */
export function fittedMoods(options: OptionFacts[], configured?: string[] | null, count = 5): { key: string; label: string; gloss: string }[] {
  if (configured && configured.length > 0) {
    const seen = new Set<string>();
    const out: { key: string; label: string; gloss: string }[] = [];
    for (const raw of configured) {
      const mood = resolveMood(raw);
      const entry = mood ? { key: mood.key, label: mood.label, gloss: mood.gloss } : { key: plain(raw), label: cap(raw.trim().slice(0, 24)), gloss: "" };
      if (entry.key === "" || seen.has(entry.key)) continue;
      seen.add(entry.key);
      out.push(entry);
    }
    return out.slice(0, 8);
  }
  const scored = MOODS.map((mood) => {
    const fits = options.map((o) => rulesFit(o, mood).fit);
    const mean = fits.reduce((s, f) => s + f, 0) / Math.max(1, fits.length);
    const spread = Math.sqrt(fits.reduce((s, f) => s + (f - mean) ** 2, 0) / Math.max(1, fits.length));
    const order = rankByRules(options, mood).map((r) => r.id).join(",");
    return { mood, score: spread + Math.max(...fits, 0) * 0.35, order };
  }).sort((a, b) => b.score - a.score);
  const picked: typeof scored = [];
  for (const s of scored) {
    if (picked.length >= count) break;
    if (picked.some((p) => p.order === s.order)) continue;
    picked.push(s);
  }
  // Few or look-alike options: fill up with the next best moods anyway.
  for (const s of scored) {
    if (picked.length >= count) break;
    if (!picked.includes(s)) picked.push(s);
  }
  return picked.map(({ mood }) => ({ key: mood.key, label: mood.label, gloss: mood.gloss }));
}

/** The feel of an option in words, for the AI prompt (never numbers, so the why never quotes them). */
export function feelWords(option: OptionFacts): string[] {
  const t = optionTraits(option);
  const words: string[] = [];
  const add = (trait: Trait, hi: string, lo: string) => {
    if (t[trait] >= 0.7) words.push(hi);
    else if (t[trait] <= 0.3) words.push(lo);
  };
  add("energy", "high energy", "still");
  add("tension", "suspenseful", "at ease");
  add("light", "bright", "dark");
  add("warmth", "warm", "cold");
  add("scale", "huge", "intimate");
  add("rawness", "raw", "polished");
  add("nostalgia", "looks back", "brand new");
  return words;
}

/** What the sheet and the route say back about a mood ranking. */
export type MoodSource = "ai" | "rules";
export type MoodResult = {
  source: MoodSource;
  mood: { key: string | null; label: string };
  /** False when the input does not read as a mood: no ranking then. */
  understood: boolean;
  /** One line: what this mood asks of this moment. */
  read: string;
  ranking: Ranked[];
  /** True when no option reaches 60 (FITS_MOOD): the sheet says so and drops "AI suggests". */
  none_fits?: boolean;
  /** AI only, when none_fits: the direction an option would need to be this mood. */
  alternative?: string;
  model?: string;
  cached?: boolean;
  /** Why the rules ranked it instead of the AI: disabled, resting, error, signin, offline… */
  reason?: string;
};

/** The rules answer for a mood (a library key or free text), in the route's shape. */
export function rulesResult(options: OptionFacts[], input: string, reason: string): MoodResult {
  const mood = moodByKey(plain(input)) ?? resolveMood(input);
  if (!mood) return { source: "rules", mood: { key: null, label: input.trim().slice(0, 40) }, understood: false, read: "", ranking: [], reason };
  const ranking = rankByRules(options, mood);
  return { source: "rules", mood: { key: mood.key, label: mood.label }, understood: true, read: `${mood.label}: ${mood.gloss}.`, ranking, none_fits: (ranking[0]?.fit ?? 0) < 60, reason };
}
