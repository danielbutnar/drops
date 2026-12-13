/**
 * "Name the song": every idea is scored with the song_title type's own checks (the same feedback
 * the create sheet shows), so an idea that "passes" here posts on a Checked Drop. Pure.
 */
import { configSchema, coverFor, detectLang, feedback, type SongConfig, type SongEntry } from "@/drops/types/song_title/model";
import { levenshtein, squash } from "@/drops/types/shared/text";
import type { Drop } from "@/lib/types";

export type IdeaCheck = { label: string; ok: boolean; hint: string };
export type ScoredTitle = {
  /** The share of the Drop's checks it meets, 0..100 (the create sheet's score). */
  score: number;
  checks: IdeaCheck[];
  /** Meets every rule a Checked Drop enforces in the app (checks against other entries never block). */
  passes: boolean;
};

const DEFAULT_CONFIG = configSchema.parse({});

export function songConfig(raw: unknown): SongConfig {
  const parsed = configSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : DEFAULT_CONFIG;
}

const entryOf = (title: string): SongEntry => ({ title, lang: detectLang(title), cover: coverFor(title) });

export function scoreTitle(title: string, config: SongConfig, otherTitles: string[]): ScoredTitle {
  const drop = { config } as unknown as Drop<SongConfig>;
  const result = feedback(entryOf(title), drop, { others: otherTitles.map(entryOf), parent: null });
  const checks = result.checks.map((c) => ({ label: c.label, ok: c.ok, hint: c.hint }));
  const score = result.score ?? Math.round((checks.filter((c) => c.ok).length / Math.max(1, checks.length)) * 100);
  // As qualityFailure (src/drops/quality.ts) decides on a Checked Drop: every check but the ones
  // against other entries ("Unique"/"Fresh"), which never block.
  return { score, checks, passes: !checks.some((c) => !c.ok && c.label !== "Fresh" && c.label !== "Unique") };
}

/**
 * The released or posted title an idea is too close to (the same letters, one or two edits away,
 * or one containing the other), or null. Ideas must be new titles, never the artist's own.
 */
export function tooCloseTo(title: string, known: string[]): string | null {
  const s = squash(title);
  if (s === "") return null;
  for (const k of known) {
    const t = squash(k);
    if (t === "") continue;
    if (t === s) return k;
    // One edit away for short titles ("Molli"), two for longer ones ("Bucurest"): "Peron" is not "Hero".
    const edits = Math.min(s.length, t.length) <= 6 ? 1 : 2;
    if (s.length > 3 && t.length > 3 && levenshtein(t, s, edits) <= edits) return k;
    if (t.length >= 6 && s.length >= 6 && (s.includes(t) || t.includes(s))) return k;
  }
  return null;
}
