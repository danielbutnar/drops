/**
 * Text analysis for the lyric types: syllables, rhyme and similarity, for Romanian and English.
 * Pure functions, no dependencies (they run on every keystroke and in node tests).
 *
 * Syllables are a heuristic ("about N syllables"), built on vowel groups:
 * - Romanian: diphthongs (ea, ia, oa, au, ei, ui, ii final …) and triphthongs (eau, ioa, oai …)
 *   count once, hiatus pairs (o-e, a-e …) twice, a word-final -i after a consonant is silent
 *   (pomi, ești, vii), final -ia/-ie after a consonant is a hiatus (po-e-zi-e), and hyphenated
 *   clitics merge with their host (și-un, nu-i, ne-am, dacă-i count as one word).
 * - English: one nucleus per vowel group, silent final e (but -le keeps its syllable), silent
 *   -ed/-es endings, y as a vowel inside words, and a few split groups (pi-a-no, ra-di-o).
 */

export type Lang = "ro" | "en";

const RO_VOWELS = new Set([..."aăâeiîou"]);
const EN_VOWELS = new Set([..."aeiouy"]);
const RO_MARKS = /[ăâîșțşţ]/i;

const RO_DIPHTHONGS = new Set([
  "ea", "eo", "ia", "ie", "io", "iu", "oa", "ua", "uă", "ai", "ăi", "âi", "îi", "ei", "oi", "ui",
  "au", "ău", "âu", "îu", "eu", "ou", "ii",
]);
/** Romanian words whose final -i is stressed and sounds (de-și, mer-si), unlike pomi or ești. */
const RO_SOUNDING_FINAL_I = new Set(["deși", "mersi", "taxi", "kiwi", "bikini", "safari", "colibri", "ski"]);
const RO_TRIPHTHONGS = new Set(["eai", "eau", "iai", "iau", "ioa", "oai", "eoa", "iei", "ieu", "uai"]);
const EN_SPLIT = new Set(["ia", "io", "eo", "ua", "uo", "iu", "ii", "eu", "oe", "ao"]);
const ONSETS = new Set([
  "bl", "br", "cl", "cr", "dr", "fl", "fr", "gl", "gr", "pl", "pr", "tr", "vl", "vr", "ch", "gh",
  "sh", "th", "ph", "wh", "qu", "sp", "st", "sc", "sk", "sm", "sn", "sl", "sw", "tw", "ș", "ț",
]);

/** Lowercase, Romanian cedilla letters to comma letters, î = â for sound comparisons. */
export function fold(text: string): string {
  return text.toLowerCase().replace(/ş/g, "ș").replace(/ţ/g, "ț").normalize("NFC");
}

const isLetter = (ch: string) => /\p{L}/u.test(ch);

/** The language a word is read in. "mixed"/"any" drops decide per word. */
export function wordLang(word: string, dropLang: string): Lang {
  if (dropLang === "ro") return "ro";
  if (dropLang === "en") return "en";
  const w = fold(word);
  if (RO_MARKS.test(w)) return "ro";
  if (/(oa|ea|ii)$|ului$|ul$|ește$|esc$|^(și|nu|pe|de|la|cu|în|din|mai|tot|să|că|ce|eu|tu|el|ea|noi|voi)$/.test(w)) return "ro";
  return "en";
}

type Nucleus = { start: number; end: number };

/** Positions (in the letters-only string) of each syllable nucleus. */
function nuclei(letters: string, lang: Lang): Nucleus[] {
  const vowels = lang === "ro" ? RO_VOWELS : EN_VOWELS;
  const isVowel = (i: number) => {
    const ch = letters[i];
    if (!vowels.has(ch)) return false;
    // English y is a consonant at the start of a word or before a vowel (yes, you, beyond).
    if (lang === "en" && ch === "y") {
      if (i === 0) return false;
      const next = letters[i + 1];
      if (next !== undefined && EN_VOWELS.has(next) && next !== "y") return false;
    }
    return true;
  };

  const groups: Nucleus[] = [];
  for (let i = 0; i < letters.length; ) {
    if (!isVowel(i)) { i += 1; continue; }
    let j = i;
    while (j + 1 < letters.length && isVowel(j + 1)) j += 1;
    groups.push({ start: i, end: j });
    i = j + 1;
  }

  const out: Nucleus[] = [];
  groups.forEach((g, gi) => {
    const text = letters.slice(g.start, g.end + 1);
    const isLast = gi === groups.length - 1;
    const atEnd = g.end === letters.length - 1;
    const afterConsonant = g.start > 0;

    if (lang === "ro") {
      // Word-final -i (or -ii) after a consonant in a word with an earlier vowel: silent / one glide.
      if (isLast && atEnd && gi > 0 && afterConsonant && (text === "i" || text === "ii") && !RO_SOUNDING_FINAL_I.has(letters)) {
        if (text === "ii") out.push(g);
        else {
          const prev = out[out.length - 1];
          if (prev) prev.end = Math.max(prev.end, g.end);
        }
        return;
      }
      // Final -ia / -ie after a consonant in a longer word is a hiatus: fa-mi-li-a, po-e-zi-e.
      if (isLast && atEnd && gi > 0 && afterConsonant && (text === "ia" || text === "ie")) {
        out.push({ start: g.start, end: g.start }, { start: g.end, end: g.end });
        return;
      }
      for (let p = g.start; p <= g.end; ) {
        const three = letters.slice(p, p + 3);
        const two = letters.slice(p, p + 2);
        if (p + 2 <= g.end && RO_TRIPHTHONGS.has(three)) { out.push({ start: p, end: p + 2 }); p += 3; }
        else if (p + 1 <= g.end && RO_DIPHTHONGS.has(two)) { out.push({ start: p, end: p + 1 }); p += 2; }
        else { out.push({ start: p, end: p }); p += 1; }
      }
      return;
    }

    // English.
    if (text.length >= 2) {
      const before = letters.slice(Math.max(0, g.start - 1), g.start);
      const pair = text.slice(0, 2);
      // -tion, -sion, -cial, -gious: the i is a glide.
      const glide = /[tscxg]/.test(before) && pair[0] === "i";
      if (EN_SPLIT.has(pair) && !glide && !(pair === "ia" && atEnd && text.length === 2 && /[cgt]/.test(before))) {
        out.push({ start: g.start, end: g.start }, { start: g.start + 1, end: g.end });
        return;
      }
    }
    out.push(g);
  });

  if (lang === "en" && out.length > 1) {
    const last = out[out.length - 1];
    const tail = letters.slice(last.start);
    const beforeLast = letters[last.start - 1] ?? "";
    const before2 = letters.slice(Math.max(0, last.start - 2), last.start);
    const silentE =
      (tail === "e" && !(beforeLast === "l" && last.start >= 2 && !EN_VOWELS.has(letters[last.start - 2]))) ||
      (tail === "es" && !/[sxz]/.test(beforeLast) && !/(ch|sh|ge|ce)$/.test(before2 + "") && !/(ch|sh)$/.test(before2)) ||
      (tail === "ed" && !/[td]/.test(beforeLast));
    if (silentE && last.end === last.start) {
      out.pop();
      out[out.length - 1].end = Math.max(out[out.length - 1].end, last.end);
    }
  }
  return out;
}

/** Splits one consonant cluster between two nuclei: how many consonants go to the left. */
function leftShare(cluster: string): number {
  const n = cluster.length;
  if (n <= 1) return 0;
  const lastTwo = cluster.slice(-2);
  if (n === 2) return ONSETS.has(cluster) ? 0 : 1;
  return ONSETS.has(lastTwo) ? n - 2 : n - 1;
}

export type Syllable = { text: string; word: number };

/**
 * A line as syllables whose concatenation (plus the spaces) is the original line. Each syllable
 * keeps its punctuation, so the karaoke view can render the line exactly as it was typed.
 */
export function syllabify(line: string, dropLang: string): Syllable[] {
  const out: Syllable[] = [];
  const tokens = line.split(/\s+/).filter((t) => t !== "");
  tokens.forEach((token, wordIndex) => {
    const pieces = splitToken(token, dropLang);
    for (const text of pieces) out.push({ text, word: wordIndex });
  });
  return out;
}

function splitToken(token: string, dropLang: string): string[] {
  const chars = [...token];
  const index: number[] = [];
  let letters = "";
  chars.forEach((ch, i) => {
    if (isLetter(ch)) {
      letters += fold(ch);
      index.push(i);
    }
  });
  if (letters === "") {
    // Digits read as about one syllable each ("5:04" ≈ 3); pure punctuation has none.
    const pieces: string[] = [];
    for (const ch of chars) {
      if (/\d/.test(ch) || pieces.length === 0) pieces.push(ch);
      else pieces[pieces.length - 1] += ch;
    }
    return pieces;
  }
  const lang = wordLang(letters, dropLang);
  const ns = nuclei(letters, lang);
  if (ns.length <= 1) return [token];

  // Cut points in the letters string, then mapped back to the token's characters.
  const cuts: number[] = [];
  for (let k = 0; k < ns.length - 1; k += 1) {
    const from = ns[k].end + 1;
    const to = ns[k + 1].start;
    const cluster = letters.slice(from, to);
    cuts.push(from + leftShare(cluster));
  }
  const pieces: string[] = [];
  let startChar = 0;
  for (const cut of cuts) {
    // Anything between two letters (a hyphen, an apostrophe) stays on the left syllable.
    const at = index[cut];
    pieces.push(chars.slice(startChar, at).join(""));
    startChar = at;
  }
  pieces.push(chars.slice(startChar).join(""));
  return pieces.filter((p) => p !== "");
}

/** About how many syllables a line has. */
export function countSyllables(line: string, dropLang: string): number {
  let total = 0;
  for (const token of line.split(/\s+/)) {
    if (token === "") continue;
    const letters = [...token].filter(isLetter).map(fold).join("");
    if (letters === "") {
      total += token.replace(/\D/g, "").length;
      continue;
    }
    total += Math.max(1, nuclei(letters, wordLang(letters, dropLang)).length);
  }
  return total;
}

export function words(text: string): string[] {
  return text.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter((w) => w !== "");
}

export function lastWord(text: string): string {
  const all = words(text);
  return all[all.length - 1] ?? "";
}

/** Romanian â and î are one sound; compare rhymes on sound, not spelling. */
const soundFold = (s: string) => fold(s).replace(/î/g, "â");

/**
 * The rhyming part of a word: from the stressed vowel to the end. Stress is guessed: Romanian
 * words ending in a vowel stress the second-to-last syllable (că-ZU-tă → "ută"), words ending in a
 * consonant the last one (HOL → "ol"); English uses the last vowel group (night → "ight").
 */
export function rimeOf(word: string, dropLang: string): string {
  const letters = [...word].filter(isLetter).map(fold).join("");
  if (letters === "") return "";
  const lang = wordLang(letters, dropLang);
  const ns = nuclei(letters, lang);
  if (ns.length === 0) return soundFold(letters);
  const vowels = lang === "ro" ? RO_VOWELS : EN_VOWELS;
  const endsInVowel = vowels.has(letters[letters.length - 1]) && ns[ns.length - 1].end === letters.length - 1;
  const pick = lang === "ro" && endsInVowel && ns.length >= 2 ? ns[ns.length - 2] : ns[ns.length - 1];
  // Inside a nucleus like "ea" or "ia", the rhyme starts at the sounding vowel.
  let start = pick.start;
  if (pick.end > pick.start && /^[iu]/.test(letters[pick.start]) && lang === "ro") start = pick.start + 1;
  if (pick.end > pick.start && letters[pick.start] === "e" && letters[pick.start + 1] === "a" && lang === "ro") start = pick.start + 1;
  const rime = soundFold(letters.slice(start));
  // English silent final e: "gone" rhymes on "on".
  if (lang === "en" && rime.length > 2 && rime.endsWith("e") && !EN_VOWELS.has(rime[rime.length - 2])) return rime.slice(0, -1);
  return rime;
}

export type RhymeVerdict = { kind: "perfect" | "near" | "repeat" | "none" | "empty"; word: string };

/** Does the line end on a rhyme for `target`? `sound` (e.g. "-ol") wins when the owner set it. */
export function rhymeCheck(line: string, target: string, dropLang: string, sound?: string | null): RhymeVerdict {
  const word = lastWord(line);
  if (word === "") return { kind: "empty", word };
  const w = soundFold(word);
  const t = soundFold(lastWord(target));
  if (t === "") return { kind: "perfect", word };
  if (w === t) return { kind: "repeat", word };
  const ending = sound ? soundFold(sound.replace(/^[-–]/, "")) : "";
  if (ending !== "" && w.endsWith(ending)) return { kind: "perfect", word };
  const a = rimeOf(word, dropLang);
  const b = rimeOf(target, dropLang);
  if (a !== "" && a === b) return { kind: "perfect", word };
  if (a.length >= 2 && b.length >= 2 && (a.endsWith(b) || b.endsWith(a))) return { kind: "perfect", word };
  // Near rhyme: same stressed vowel, or the same last two letters.
  const vowelsOf = (s: string) => s.replace(/[^aăâeiouy]/g, "");
  if (vowelsOf(a) !== "" && vowelsOf(a) === vowelsOf(b)) return { kind: "near", word };
  if (w.length >= 2 && t.length >= 2 && w.slice(-2) === t.slice(-2)) return { kind: "near", word };
  return { kind: "none", word };
}

/** Lowercase letters and digits only: what "the same line" means for uniqueness and remixes. */
export function sameText(a: string, b: string): boolean {
  return squash(a) === squash(b);
}

export function squash(text: string): string {
  return fold(text).normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Edit distance, capped: only used to say "very close to …". */
export function levenshtein(a: string, b: string, cap = 6): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = row[0];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      best = Math.min(best, row[j]);
    }
    if (best > cap) return cap + 1;
    prev = row;
  }
  return prev[b.length];
}

/** Stable 32-bit hash for deterministic art and melodies. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
