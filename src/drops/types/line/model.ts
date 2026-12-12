/**
 * `line` data: config and entry schemas, the deterministic checks, remix rules and clip scenes.
 * Shapes match seed/content.json (lyric: {line, note?}; script: {line, delivery?}).
 */
import { z } from "zod";
import type { ChainLink, ClipKind, ClipScene, FeedbackCheck, FeedbackContext, FeedbackResult } from "@/drops/types/types";
import { audioSchema } from "@/drops/types/shared/audio";
import { creditRoll, isDemoConcept } from "@/drops/types/shared/credits";
import { countSyllables, hash, rhymeCheck, sameText, syllabify, words } from "@/drops/types/shared/text";
import type { Drop, Entry } from "@/lib/types";

const text = (max: number) => z.string().trim().max(max);

export { audioSchema, type LineAudio } from "@/drops/types/shared/audio";

export const configSchema = z.object({
  /** lyric: a line of a song or chant; script: a line of dialogue (film, series, stand-up). */
  mode: z.enum(["lyric", "script"]).catch("lyric"),
  /** ro | en | mixed (per word). */
  language: z.string().trim().max(10).catch("en").default("en"),

  artist: text(60).optional(),
  song: text(80).default(""),
  section: text(60).default(""),
  lines_before: z.array(text(160)).max(6).default([]),
  lines_after: z.array(text(160)).max(6).default([]),
  target_syllables: z.number().int().min(2).max(30).catch(8).default(8),
  syllable_tolerance: z.number().int().min(0).max(4).catch(1).default(1),
  rhyme_target: text(40).default(""),
  /** Optional endings that count as a rhyme, "|"-separated: "-ol", "-ight|-ite". */
  rhyme_sound: text(40).nullish(),
  /** The verse's rhyme scheme ("ABAB", "AABB"): letters in the composer's gutter (numbers if it doesn't fit). */
  rhyme_scheme: text(16).nullish().catch(null),
  /** Who wrote the surrounding lines (demo concepts: our text, not the artist's lyrics). */
  concept_note: z.string().trim().max(300).nullish().catch(null),
  bpm: z.number().int().min(50).max(200).catch(96).default(96),
  /** The artist's official track excerpt (SPEC §10): played under the karaoke instead of our beat. */
  audio: audioSchema.nullish().catch(null),

  production: text(80).default(""),
  episode: text(30).optional(),
  scene: text(500).default(""),
  character: text(40).default(""),
  character_note: text(200).optional(),
  cue: z.object({ character: text(40).default(""), line: text(400).default("") }).default({ character: "", line: "" }),
  max_words: z.number().int().min(3).max(40).catch(12).default(12),
});
export type LineConfig = z.infer<typeof configSchema>;

export const entrySchema = z.object({
  line: z.string().trim().min(1).max(160),
  /** Lyric mode: a note for the artist. */
  note: text(200).default(""),
  /** Script mode: how the character says it. */
  delivery: text(80).default(""),
});
export type LineEntry = z.infer<typeof entrySchema>;

export const LINE_MAX_CHARS = 90;

export const clean = (lines: string[]) => lines.map((l) => l.trim()).filter((l) => l !== "");

/** "-ight|-ite" → ["ight", "ite"]. */
export function rhymeSounds(config: LineConfig): string[] {
  return (config.rhyme_sound ?? "").split(/[|,/]/).map((s) => s.trim()).filter((s) => s !== "");
}

export function bestRhyme(line: string, config: LineConfig) {
  const sounds = rhymeSounds(config);
  const verdicts = (sounds.length > 0 ? sounds : [null]).map((s) => rhymeCheck(line, config.rhyme_target, config.language, s));
  const rank = { perfect: 0, near: 1, repeat: 2, none: 3, empty: 4 } as const;
  return verdicts.sort((a, b) => rank[a.kind] - rank[b.kind])[0];
}

const q = (s: string) => `„${s}”`;

const foldWord = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
/** The ending two words share ("bright", "tonight" → "ight"), as the rhyme's matched sound. */
export function sharedEnding(a: string, b: string): string {
  const x = foldWord(a), y = foldWord(b);
  let n = 0;
  while (n < x.length && n < y.length && x[x.length - 1 - n] === y[y.length - 1 - n]) n += 1;
  return x.slice(x.length - n);
}

export function feedback(payload: LineEntry, drop: Drop<LineConfig>, { others, parent }: FeedbackContext<LineEntry>): FeedbackResult {
  const config = drop.config;
  const line = payload.line.trim();
  const checks: FeedbackCheck[] = [];

  if (config.mode === "script") {
    const n = words(line).length;
    const max = config.max_words;
    checks.push({
      label: "Words",
      ok: n > 0 && n <= max,
      hint: n === 0 ? `Up to ${max} words` : n <= max ? `${n} / ${max} words` : `${n} / ${max} words: cut ${n - max}`,
    });
    const syllables = countSyllables(line, config.language);
    const seconds = Math.max(1, Math.round(syllables / 5));
    checks.push({
      label: "Breath",
      ok: line !== "" && syllables <= 30,
      hint: line === "" ? "Say it out loud once" : syllables <= 30 ? `About ${seconds} s on screen` : `About ${seconds} s: hard to say in one breath`,
    });
    const answers = line !== "" && !sameText(line, config.cue.line);
    checks.push({
      label: "Cue",
      ok: answers,
      hint: answers ? `Answers ${config.cue.character || "the cue"}` : `Answer ${config.cue.character || "the cue"} in ${config.character || "the character"}'s words`,
    });
  } else {
    const n = countSyllables(line, config.language);
    const target = config.target_syllables;
    const tol = config.syllable_tolerance;
    const diff = n - target;
    checks.push({
      label: "Syllables",
      meter: { value: n, target, tolerance: tol },
      ok: line !== "" && Math.abs(diff) <= tol,
      hint: line === ""
        ? `Aim for about ${target} syllables`
        : Math.abs(diff) <= tol
          ? `About ${n} syllables · target ${target}`
          : diff > 0 ? `About ${n} / ${target} syllables: cut ${diff}` : `About ${n} / ${target} syllables: add ${-diff}`,
    });
    if (config.rhyme_target !== "") {
      const r = bestRhyme(line, config);
      const target = q(config.rhyme_target);
      checks.push({
        label: "Rhyme",
        pair: r.word ? { yours: r.word, target: config.rhyme_target, sound: sharedEnding(r.word, config.rhyme_target) } : undefined,
        ok: r.kind === "perfect" || r.kind === "near",
        hint:
          r.kind === "perfect" ? `${q(r.word)} rhymes with ${target}`
          : r.kind === "near" ? `${q(r.word)} is a near rhyme with ${target}`
          : r.kind === "repeat" ? `Ends on ${target} itself: find a new rhyme`
          : r.kind === "empty" ? `End on a rhyme for ${target}`
          : `${q(r.word)} doesn't rhyme with ${target} yet`,
      });
    }
    checks.push({
      label: "Length",
      ok: line.length > 0 && line.length <= LINE_MAX_CHARS,
      hint: line.length <= LINE_MAX_CHARS ? `${line.length} / ${LINE_MAX_CHARS} characters` : `${line.length} / ${LINE_MAX_CHARS} characters: one line only`,
    });
  }

  const taken = line !== "" && others.some((o) => sameText(o.line, line));
  checks.push({ label: "Fresh", ok: line !== "" && !taken, fresh: !taken, hint: taken ? "Someone already wrote this line" : "Nobody has written this yet" });
  if (parent) {
    const ok = differs(parent, payload);
    checks.push({ label: "Remix", ok, hint: ok ? "Different from the original" : "Change the words to make it your remix" });
  }
  return { score: Math.round((checks.filter((c) => c.ok).length / checks.length) * 100), checks };
}

/** A remix must change the words, not just the note or the punctuation. */
export const differs = (parent: LineEntry, draft: LineEntry) => draft.line.trim() !== "" && !sameText(parent.line, draft.line);

export function realLabel(drop: Drop<LineConfig>): string {
  if (isDemoConcept(drop)) return "Demo concept · picked by the fans";
  const proof = drop.made_real as (Drop["made_real"] & { real_view?: string }) | null;
  if (proof?.real_view) return proof.real_view;
  if (drop.config.mode === "script") return drop.config.episode ? `Said on screen in ${drop.config.episode}` : "Said on screen";
  return drop.config.section ? `In the final lyrics, ${drop.config.section}` : "In the final lyrics";
}

export function clip(drop: Drop<LineConfig>, entry: Entry<LineEntry>, chain: ChainLink<LineEntry>[], kind: ClipKind): ClipScene[] {
  const config = drop.config;
  const line = entry.payload.line;
  const script = config.mode === "script";
  const data = {
    renderer: script ? "line-script" : "line-karaoke",
    syllables: syllabify(line, config.language).map((s) => s.text),
    bpm: config.bpm,
    seed: hash(line),
    before: script ? [] : clean(config.lines_before),
    after: script ? [] : clean(config.lines_after),
    cue: script ? config.cue : null,
    character: script ? config.character : null,
    delivery: script ? entry.payload.delivery : null,
  };
  const label = script ? (config.character ? config.character.toUpperCase() : "FAN LINE") : "FAN LINE";
  if (kind === "helped_card") {
    return [{ kind: "stat", durationMs: 4000, label: "I helped make this", text: line, lines: [drop.title, realLabel(drop)], data }];
  }
  const title: ClipScene = {
    kind: "title", durationMs: 2000,
    label: script ? [config.production, config.episode].filter(Boolean).join(" · ") : [config.artist, config.song].filter(Boolean).join(" · "),
    text: drop.title,
    lines: script && config.cue.line ? [`${config.cue.character}: ${config.cue.line}`] : clean(config.lines_before),
  };
  const scene: ClipScene = { kind: "entry", durationMs: 5000, label, text: line, lines: script ? (entry.payload.delivery ? [`(${entry.payload.delivery})`] : []) : clean(config.lines_after), data };
  if (kind === "winner_clip") {
    return [
      title,
      { ...scene, label: realLabel(drop) },
      { kind: "credits", durationMs: 4000, label: isDemoConcept(drop) ? "Demo concept" : "Made real", lines: [...creditRoll(chain, script ? "dialogue by" : "line by"), `voted by ${drop.participants_count} people`] },
    ];
  }
  return [title, scene, { kind: "cta", durationMs: 3000, text: "Vote for mine", lines: [drop.title] }];
}
