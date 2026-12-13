/**
 * A cheap correctness pass for Romanian title ideas, after the model and the rules: the errors a
 * Romanian fan spots at once and a model still makes now and then. Deterministic and pure:
 *   - comma-below letters (ș ț), never the cedilla look-alikes (ş ţ);
 *   - diacritics on words that are never written without them ("si" → "și", "fara" → "fără");
 *   - â inside a word, î at its edges ("cînd" → "când", "âncă" → "încă"), prefixes kept ("neîncetat");
 *   - a determiner that agrees with its noun ("Ultima vagon" → "Ultimul vagon", "un stație" → "o stație").
 * English, Spanish and mixed titles pass through untouched.
 */
import { catalogueLang } from "./style";

export type RoCheck = { title: string; fixes: string[] };

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** Bare forms that are not Romanian words without their diacritics. */
const DIACRITICS: Record<string, string> = {
  si: "și", sa: "să", fara: "fără", pana: "până", cand: "când", inca: "încă", dupa: "după", tau: "tău", maine: "mâine",
  intre: "între", inapoi: "înapoi", inainte: "înainte", impreuna: "împreună", intotdeauna: "întotdeauna", niciodata: "niciodată",
  dimineata: "dimineața", oras: "oraș", orasul: "orașul", statie: "stație", statia: "stația", sfarsit: "sfârșit", sarut: "sărut",
  ramai: "rămâi", ramane: "rămâne", gand: "gând", ganduri: "gânduri", vant: "vânt", pamant: "pământ", soapta: "șoaptă",
  soapte: "șoapte", sapte: "șapte", sase: "șase", cantec: "cântec", inger: "înger", intuneric: "întuneric", atat: "atât",
  iubeste: "iubește", danseaza: "dansează", pleaca: "pleacă", strazi: "străzi", intr: "într", in: "în", plang: "plâng",
  mana: "mână", maini: "mâini", padure: "pădure",
};
/** Ambiguous with English or Spanish ("in", "sa"): changed only in a title that already reads Romanian. */
const ONLY_IN_ROMANIAN = new Set(["in", "sa", "si", "tau", "cat", "atat"]);
/** Words that mark a title as Romanian even without diacritics. */
const ROMANIAN_MARKERS = new Set(Object.keys(DIACRITICS).filter((k) => !ONLY_IN_ROMANIAN.has(k) && DIACRITICS[k] !== k));

type Gender = "m" | "n" | "f";
const NOUNS: Record<string, Gender> = {};
const addNouns = (gender: Gender, list: string) => { for (const w of list.split(" ")) NOUNS[fold(w)] = gender; };
addNouns("m", "băiat prieten înger vânt frate iubit pește trandafir câine nor");
addNouns("n", "tren vagon peron metrou oraș vis cer drum val bilet weekend dans sărut cântec ceas gând refren bloc telefon mesaj foc răsărit apus dor suflet colț balcon taxi aeroport hotel avion club ritm vers secret început sfârșit final");
addNouns("f", "stație noapte inimă vară mare lună stea seară zi iubire ploaie dragoste viață stradă linie oră lacrimă scrisoare melodie piesă poveste toamnă iarnă primăvară dimineață mașină fereastră ușă cameră plajă insulă stradă vacanță fată mamă amintire clipă dorință rană șoaptă");

/** Determiners and ordinal adjectives with a masculine/neuter and a feminine form. */
const AGREE: [string, string][] = [["un", "o"], ["ultimul", "ultima"], ["primul", "prima"], ["acest", "această"], ["alt", "altă"], ["niciun", "nicio"]];
/** Their unambiguous forms ("un" and "o" are Spanish and English too) mark a title as Romanian. */
const DETERMINERS = new Set(AGREE.flat().map(fold).filter((w) => w !== "un" && w !== "o" && w !== "alt"));
/** Nouns spelled the same in English or Spanish: not a sign of a Romanian title. */
const SHARED_WORDS = new Set(["hotel", "taxi", "club", "weekend", "final", "secret", "mare", "dans", "foc", "val", "ritm", "vis", "cer"]);

function sameCase(model: string, word: string): string {
  if (model.length > 1 && model === model.toUpperCase() && model !== model.toLowerCase()) return word.toUpperCase();
  if (model[0] && model[0] === model[0].toUpperCase() && model[0] !== model[0].toLowerCase()) return word[0].toUpperCase() + word.slice(1);
  return word;
}

const WORD = /[\p{L}]+/gu;

export function checkRomanian(input: string): RoCheck {
  const fixes: string[] = [];
  let title = input;

  // 1. Comma-below ș ț: always, in any title (the cedilla forms are a font accident).
  const commas = title.replace(/ş/g, "ș").replace(/Ş/g, "Ș").replace(/ţ/g, "ț").replace(/Ţ/g, "Ț");
  if (commas !== title) { fixes.push("ș and ț with a comma below"); title = commas; }

  const tokens = [...title.matchAll(WORD)].map((m) => fold(m[0]));
  // Words like "in" and "sa" are English or Spanish too: the language is read without them, so
  // "Wade In" stays English while "Inapoi in oras" is Romanian.
  const unambiguous = title.replace(WORD, (w) => (ONLY_IN_ROMANIAN.has(fold(w)) ? " " : w));
  const romanian = /[ăâîșț]/i.test(title) || catalogueLang(unambiguous) === "ro"
    || tokens.some((t) => ROMANIAN_MARKERS.has(t) || (NOUNS[t] !== undefined && !SHARED_WORDS.has(t)) || DETERMINERS.has(t));
  if (!romanian) return { title, fixes };

  // 2. â inside a word, î at its start or end (prefixes like ne-, re-, pre- keep their î).
  title = title.replace(WORD, (w) => {
    let out = w;
    if (/^[âÂ]/.test(out)) out = (out[0] === "Â" ? "Î" : "î") + out.slice(1);
    out = out.replace(/(?<=\p{L})[îÎ](?=\p{L})/gu, (ch, at: number) => {
      const before = fold(out.slice(0, at));
      if (/^(ne|re|pre|dez|des|sub|supra|semi|bine|rau|nemai)$/.test(before)) return ch;
      return ch === "Î" ? "Â" : "â";
    });
    if (out !== w) fixes.push(`${w} → ${out}`);
    return out;
  });

  // 3. Diacritics on words that are never written bare.
  title = title.replace(WORD, (w) => {
    const key = w.toLowerCase();
    const fixed = DIACRITICS[key];
    if (!fixed || fixed === key || /[ăâîșț]/i.test(w)) return w;
    const out = sameCase(w, fixed);
    fixes.push(`${w} → ${out}`);
    return out;
  });

  // 4. A determiner agrees with the noun after it.
  const parts = title.split(/(\s+)/);
  for (let i = 0; i + 2 < parts.length; i += 2) {
    const det = fold(parts[i].replace(/[^\p{L}]/gu, ""));
    const noun = NOUNS[fold(parts[i + 2].replace(/[^\p{L}]/gu, ""))];
    if (!noun) continue;
    for (const [male, female] of AGREE) {
      const want = noun === "f" ? female : male;
      const other = noun === "f" ? male : female;
      if (det !== fold(other)) continue;
      const word = parts[i].match(/[\p{L}]+/u)?.[0] ?? "";
      const out = parts[i].replace(word, sameCase(word, want));
      fixes.push(`${word} → ${sameCase(word, want)} (${parts[i + 2].replace(/[^\p{L}]/gu, "")})`);
      parts[i] = out;
    }
  }
  title = parts.join("");
  return { title, fixes };
}
