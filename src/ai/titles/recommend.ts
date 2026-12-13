/**
 * "Name the song": 5 title ideas for a song_title Drop, in the artist's style (from their
 * released titles) or in general, each with a one-line why and a score against the Drop's own
 * checks. The AI writes the ideas; when it is off, resting or does not answer, simple rules do,
 * and every such idea says so (source "rules", a "Rules: …" why and a notice). Nothing here
 * writes anything: the fan stays the author, an idea enters the draft only when they tap Try.
 *
 * Streams: the model's ideas are checked and handed to `onIdea` one by one as they arrive (the
 * first in about 1.5 s with Sonnet 5.5, all five in about 5 s), in the model's own order; the
 * rules only top up at the end. Every idea goes through the Romanian pass (romanian.ts).
 *
 * Pure (the model call is passed in), so scripts/test-titles.mjs runs it without a network.
 */
import { detectLang } from "@/drops/types/song_title/model";
import { squash } from "@/drops/types/shared/text";
import { PROMPT_TITLES, TITLES_SYSTEM, cleanTitle, completedIdeas, parseTitles, titlesPrompt, titlesSchema, type ModelIdea, type TitleMode } from "./prompt";
import { checkRomanian } from "./romanian";
import { rulesIdeas } from "./rules";
import { scoreTitle, songConfig, tooCloseTo, type IdeaCheck } from "./score";
import { styleOf, type Catalogue } from "./style";

export const IDEAS = 5;
/** Asked of the model: a few spare, since the guard drops near-copies of released titles. */
const ASK = 8;
/** Below this many released titles there is no style to learn: general mode. */
export const MIN_CATALOGUE = 5;

export type TitleIdea = {
  title: string;
  lang: string;
  why: string;
  cues: string[];
  source: "ai" | "rules";
  /** The share of the Drop's checks it meets (the create sheet's score), 0..100. */
  score: number;
  checks: IdeaCheck[];
  /** Meets every check a Checked Drop enforces in the app. */
  passes: boolean;
  /** What the database's port of the rules says (quality_failure): null, 'length', 'working_title' or 'format'. */
  rule: string | null;
  /** The artist's released titles the why names, checked against the catalogue (style mode). */
  cites: string[];
  /** What the Romanian pass corrected in the title, if anything ("Ultima → Ultimul (vagon)"). */
  fixes: string[];
};

export type CatalogueMeta = {
  artist: string;
  count: number;
  source_url: string;
  source_name: string;
  checked_on: string;
  cues: string[];
  /** The newest released titles, shown as the evidence the style comes from. */
  recent: { title: string; year: number | null }[];
};

export type TitlesResult = {
  ideas: TitleIdea[];
  /** "ai": all from the model; "rules": all from the fallback; "mixed": the model's, topped up by rules. */
  source: "ai" | "rules" | "mixed";
  /** The mode used: "style" falls back to "general" when the artist has no catalogue. */
  mode: TitleMode;
  model: string | null;
  /** Shown above the ideas when they are not (all) from AI, or the style mode was not possible. */
  notice: string | null;
  catalogue: CatalogueMeta | null;
};

export type TitlesAiCall = (request: {
  system: string; prompt: string; schema: Record<string, unknown>; parse: (value: unknown) => ModelIdea[] | null;
  /** Streaming: called with the ideas completed so far, as the answer arrives. */
  onIdeas?: (ideas: ModelIdea[]) => void;
}) => Promise<{ ok: true; data: ModelIdea[]; model: string } | { ok: false; reason: string }>;

/** What the tool can show before the first idea: the mode, whether AI answers, the catalogue. */
export type TitlesStart = { mode: TitleMode; ai: boolean; catalogue: CatalogueMeta | null; notice: string | null };

export type TitlesRequest = {
  mode: TitleMode;
  drop: { title: string; brief: string; config: unknown };
  catalogue: Catalogue | null;
  draft: string;
  /** Titles already posted on the Drop, newest first. */
  posted: string[];
  /** Ideas the fan has already seen ("New ideas"): never shown again. */
  avoid?: string[];
  /** Other catalogue artists' released titles: an idea is never one of them either. */
  otherTitles?: string[];
  /** null when the AI is off: the rules answer at once. */
  ai: TitlesAiCall | null;
  onStart?: (start: TitlesStart) => void;
  /** Each AI idea as soon as it is checked (the final list starts with these, in this order). */
  onIdea?: (idea: TitleIdea) => void;
};

const RULES_NOTICE: Record<string, string> = {
  disabled: "AI is off, so these ideas come from simple rules (mood words and the Drop's own lines), not from AI.",
  resting: "AI is resting right now, so these ideas come from simple rules, not from AI.",
  default: "AI didn't answer this time, so these ideas come from simple rules, not from AI.",
};

/** The database's verdict on a title, computed from the same checks (scripts/test-titles.mjs proves parity). */
export function ruleOf(title: string, checks: IdeaCheck[]): string | null {
  if (title.trim() === "") return "format";
  if (checks.some((c) => c.label === "Length" && !c.ok)) return "length";
  if (checks.some((c) => c.label === "New" && !c.ok)) return "working_title";
  return null;
}

export async function recommendTitles(request: TitlesRequest): Promise<TitlesResult> {
  const config = songConfig(request.drop.config);
  const catalogue = request.catalogue && request.catalogue.titles.length >= MIN_CATALOGUE ? request.catalogue : null;
  const style = catalogue ? styleOf(catalogue.titles) : null;
  const mode: TitleMode = request.mode === "style" && catalogue ? "style" : "general";
  const styleNotice = request.mode === "style" && !catalogue ? "No catalogue for this artist yet, so these are general ideas." : null;

  // Never suggest a released title (in either mode), the working title, the fan's own draft or
  // a title already posted.
  const released = catalogue?.titles.map((t) => t.title) ?? [];
  const posted = request.posted.filter((t) => t.trim() !== "");
  const avoid = (request.avoid ?? []).filter((t) => t.trim() !== "").slice(0, 20);
  const blocked = [...released, ...posted, ...avoid, ...(config.working_title ? [config.working_title] : []), ...(request.draft.trim() ? [request.draft] : [])];
  // Another artist's released title, exactly: a fan would hear someone else's song in it.
  const elsewhere = new Set((request.otherTitles ?? []).map((t) => squash(t)).filter((t) => t.length > 0));
  const isBlocked = (title: string) => tooCloseTo(title, blocked) !== null || elsewhere.has(squash(title));

  // The released titles a why names: found in the catalogue, so a fan can trust the comparison.
  const plainWhy = (text: string) => ` ${text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[‘’“”„"]/g, "'")} `;
  const citesOf = (why: string) => {
    if (!catalogue || mode !== "style") return [];
    const text = plainWhy(why);
    return catalogue.titles.map((t) => t.title).filter((t) => t.length > 1 && text.includes(`'${plainWhy(t).trim()}'`)).slice(0, 4);
  };
  // A why that puts in quotes a title this artist never released (style mode) would misattribute
  // it: that idea is dropped, never shown. Quotes are 'x', ‘x’, "x", “x” or „x”, not apostrophes.
  const known = new Set(released.map((t) => plainWhy(t).trim()));
  const falseCite = (why: string, title: string) => mode === "style" && [...why.matchAll(/(?<![\p{L}\p{N}])['‘“"„]([^'’”"‘“„]{1,60}?)['’”"](?![\p{L}\p{N}])/gu)]
    .some((m) => !known.has(plainWhy(m[1]).trim()) && plainWhy(m[1]).trim() !== plainWhy(title).trim());
  const score = (raw: { title: string; why: string; cues: string[] }, source: "ai" | "rules"): TitleIdea => {
    const { title, fixes } = checkRomanian(raw.title);
    const scored = scoreTitle(title, config, posted);
    return { title, lang: detectLang(title), why: raw.why, cues: raw.cues, source, ...scored, rule: ruleOf(title, scored.checks), cites: citesOf(raw.why), fixes };
  };
  // Ideas the Drop accepts (no rule broken: length, working title) first; among them the model's
  // before the rules', then by score (the mood check is a hint, so it only moves the score).
  const rank = (list: TitleIdea[]) => list
    .map((idea, index) => ({ idea, index }))
    .sort((a, b) => Number(b.idea.rule === null) - Number(a.idea.rule === null)
      || Number(b.idea.source === "ai") - Number(a.idea.source === "ai")
      || b.idea.score - a.idea.score
      || a.index - b.index)
    .map((x) => x.idea);

  const catalogueMeta: CatalogueMeta | null = catalogue && style
    ? {
      artist: catalogue.artist, count: catalogue.titles.length, source_url: catalogue.sourceUrl, source_name: catalogue.sourceName, checked_on: catalogue.checkedOn, cues: style.cues,
      recent: [...catalogue.titles].sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, 8).map((t) => ({ title: t.title, year: t.year })),
    }
    : null;
  request.onStart?.({ mode, ai: request.ai !== null, catalogue: catalogueMeta, notice: styleNotice });

  // The model's ideas, checked one by one in its own order: a released title, a near-copy, a
  // repeat or one the Drop would refuse (too long, the working title) never shows.
  const aiIdeas: TitleIdea[] = [];
  const seen = new Set<string>();
  let processed = 0;
  const take = (list: ModelIdea[]) => {
    for (; processed < list.length; processed += 1) {
      if (aiIdeas.length >= IDEAS) continue;
      const raw = list[processed];
      const title = cleanTitle(raw.title);
      if (title === "" || isBlocked(title) || falseCite(raw.why, title)) continue;
      const idea = score({ title, why: raw.why, cues: raw.cues }, "ai");
      if (idea.rule !== null || seen.has(squash(idea.title)) || isBlocked(idea.title)) continue;
      seen.add(squash(idea.title));
      aiIdeas.push(idea);
      request.onIdea?.(idea);
    }
  };
  let model: string | null = null;
  let failure: string | null = request.ai ? null : "disabled";
  if (request.ai) {
    const newestFirst = catalogue ? [...catalogue.titles].sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).map((t) => t.title) : [];
    const result = await request.ai({
      system: TITLES_SYSTEM,
      prompt: titlesPrompt({
        mode,
        drop: { title: request.drop.title, brief: request.drop.brief, config },
        artist: mode === "style" && catalogue && style ? { name: catalogue.artist, titles: newestFirst.slice(0, PROMPT_TITLES), style } : null,
        draft: request.draft,
        posted,
        avoid,
        ask: ASK,
      }),
      schema: titlesSchema(),
      parse: parseTitles,
      onIdeas: take,
    });
    if (result.ok) {
      model = result.model;
      take(result.data);
    } else {
      failure = result.reason;
    }
  }

  let ideas = aiIdeas;
  // Topped up by rules when the model gave fewer than 5 ideas the Drop accepts (or none at all).
  if (aiIdeas.length < IDEAS) {
    const taken = new Set(aiIdeas.map((i) => squash(i.title)));
    const extra = rulesIdeas({
      config,
      brief: request.drop.brief,
      style: mode === "style" ? style : null,
      artist: mode === "style" ? catalogue?.artist ?? null : null,
      n: IDEAS * 2,
      avoid: (title) => isBlocked(title) || taken.has(squash(title)),
    });
    ideas = [...aiIdeas, ...rank(extra.map((idea) => score(idea, "rules")).filter((idea) => idea.rule === null))].slice(0, IDEAS);
  }

  const fromAi = ideas.filter((i) => i.source === "ai").length;
  const source = fromAi === 0 ? "rules" : fromAi < ideas.length ? "mixed" : "ai";
  const notice = source === "rules"
    ? [RULES_NOTICE[failure ?? "default"] ?? RULES_NOTICE.default, styleNotice].filter(Boolean).join(" ")
    : source === "mixed"
      ? ["Ideas marked “Rules” come from simple rules, not from AI.", styleNotice].filter(Boolean).join(" ")
      : styleNotice;

  return {
    ideas,
    source,
    mode,
    model,
    notice: notice || null,
    catalogue: catalogueMeta,
  };
}
