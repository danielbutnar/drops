/**
 * `choice` data: one decision (the encore, the last song of the year, the next city). Shapes
 * from seed/content.json; the older {subject, options: string[], allow_custom} config and
 * {option, why} entries are read too.
 */
import { z } from "zod";
import { creditRoll, isDemoConcept } from "@/drops/types/shared/credits";
import { levenshtein, squash } from "@/drops/types/shared/text";
import type { ChainLink, ClipKind, ClipScene, FeedbackCheck, FeedbackContext, FeedbackResult } from "@/drops/types/types";
import type { Drop, Entry } from "@/lib/types";

const text = (max: number) => z.string().trim().max(max);

export const optionSchema = z.object({ id: text(20).min(1), label: text(80).min(1), added_by: z.string().nullish() });
export type ChoiceOption = z.infer<typeof optionSchema>;

function repairConfig(raw: unknown): unknown {
  if (raw === null || typeof raw !== "object") return raw;
  const c = { ...(raw as Record<string, unknown>) };
  if (Array.isArray(c.options)) {
    c.options = c.options.map((o, i) => (typeof o === "string" ? { id: `o${i + 1}`, label: o } : o));
  }
  if (typeof c.moment !== "string" && typeof c.subject === "string") c.moment = c.subject;
  if (typeof c.fans_may_add !== "number" && typeof c.allow_custom === "boolean") c.fans_may_add = c.allow_custom ? 1 : 0;
  return c;
}

export const configSchema = z.preprocess(repairConfig, z.object({
  event: text(100).default(""),
  /** What is decided and when, e.g. "31 Dec 2026, 23:56, the song before the countdown". */
  moment: text(120).default("the encore"),
  dj_account: z.string().nullish(),
  options: z.array(optionSchema).min(2).max(10),
  /** How many options a fan may add (0 = only the owner's list). */
  fans_may_add: z.number().int().min(0).max(3).catch(1).default(1),
  fan_added_options: z.array(optionSchema).catch([]).default([]),
  options_rule: text(200).nullish().catch(null),
}));
export type ChoiceConfig = z.infer<typeof configSchema>;

function repairEntry(raw: unknown): unknown {
  if (raw === null || typeof raw !== "object") return raw;
  const e = raw as Record<string, unknown>;
  if (typeof e.option_label !== "string" && typeof e.option === "string") return { ...e, option_label: e.option, option_id: "" };
  return e;
}

export const entrySchema = z.preprocess(repairEntry, z.object({
  option_id: text(20).default(""),
  option_label: text(80).min(1),
  why: text(160).default(""),
  fan_added: z.boolean().catch(false).default(false),
}));
export type ChoiceEntry = z.infer<typeof entrySchema>;

export const WHY_MAX = 140;

export const allOptions = (config: ChoiceConfig): ChoiceOption[] => [...config.options, ...config.fan_added_options];
export const findOption = (config: ChoiceConfig, label: string) => allOptions(config).find((o) => squash(o.label) === squash(label));

/** "31 Dec 2026, 23:56, the song…" → "23:56" for the screen's big clock; null when there is no time. */
export const momentClock = (moment: string) => moment.match(/\b\d{1,2}:\d{2}\b/)?.[0] ?? null;

/** "KOSMA — Sare pe piele (NYE edit)" → { act: "KOSMA", song: "Sare pe piele (NYE edit)" }. */
export function splitOption(label: string): { act: string | null; song: string } {
  const m = label.match(/^(.+?)\s+[—–-]\s+(.+)$/);
  return m ? { act: m[1], song: m[2] } : { act: null, song: label };
}

export function feedback(payload: ChoiceEntry, drop: Drop<ChoiceConfig>, { others, parent }: FeedbackContext<ChoiceEntry>): FeedbackResult {
  const config = drop.config;
  const label = payload.option_label.trim();
  const listed = !!findOption(config, label);
  const checks: FeedbackCheck[] = [];
  checks.push({
    label: "Pick",
    ok: label !== "" && (listed || config.fans_may_add > 0),
    hint: label === "" ? "Make the call: pick one" : listed ? "On the list" : config.fans_may_add > 0 ? "Your own option: fans can add one" : "Pick one from the list",
  });
  const why = payload.why.trim();
  checks.push({
    label: "Why",
    ok: why.length >= 12 && why.length <= WHY_MAX,
    hint: why.length === 0 ? "Say why, in one line" : why.length < 12 ? "A few more words: why this one?" : why.length > WHY_MAX ? `${why.length} / ${WHY_MAX}: trim it` : `${why.length} / ${WHY_MAX} characters`,
  });
  const pool = parent && !others.some((o) => JSON.stringify(o) === JSON.stringify(parent)) ? [...others, parent] : others;
  const sameCall = pool.filter((o) => squash(o.option_label) === squash(label)).length;
  const sameWhy = why !== "" ? pool.find((o) => levenshtein(squash(o.why), squash(why), 4) <= 3) : undefined;
  checks.push({
    label: "Yours",
    ok: !sameWhy && why !== "",
    hint: sameWhy ? "Someone gave this exact reason" : sameCall > 0 ? `${sameCall} ${sameCall === 1 ? "fan" : "fans"} made this call: your why sets you apart` : label ? "Nobody has made this call yet" : "Your call, your reason",
  });
  if (parent) {
    const ok = differs(parent, payload);
    checks.push({ label: "Remix", ok, hint: ok ? "Your own take on the call" : "Change the pick or write a new why" });
  }
  return { score: Math.round((checks.filter((c) => c.ok).length / checks.length) * 100), checks };
}

export const differs = (parent: ChoiceEntry, draft: ChoiceEntry) =>
  draft.why.trim() !== "" && (squash(parent.option_label) !== squash(draft.option_label) || squash(parent.why) !== squash(draft.why));

export function calledLabel(drop: Drop<ChoiceConfig>, label: string): string {
  if (isDemoConcept(drop)) return "Demo concept · the fans' call";
  // "Played" only once it is made real: closed, the clip says what is true, the room called it.
  if (drop.status !== "made_real") return "The room's call";
  const proof = drop.made_real as (Drop["made_real"] & { real_view?: string }) | null;
  return proof?.real_view ?? `Played: ${label}`;
}

export function clip(drop: Drop<ChoiceConfig>, entry: Entry<ChoiceEntry>, chain: ChainLink<ChoiceEntry>[], kind: ClipKind): ClipScene[] {
  const config = drop.config;
  const p = entry.payload;
  const data = { renderer: "choice-screen", clock: momentClock(config.moment), event: config.event, option: p.option_label };
  if (kind === "helped_card") return [{ kind: "stat", durationMs: 4000, label: "I helped call this", text: p.option_label, lines: [config.event || drop.title], data }];
  const intro: ClipScene = { kind: "title", durationMs: 2000, label: config.event || drop.title, text: config.moment, lines: [] };
  const scene: ClipScene = { kind: "entry", durationMs: 4500, label: "Fan call", text: p.option_label, lines: p.why ? [p.why] : [], data };
  if (kind === "winner_clip") {
    return [intro, { ...scene, label: calledLabel(drop, p.option_label) },
      { kind: "credits", durationMs: 4000, label: isDemoConcept(drop) ? "Demo concept" : drop.status === "made_real" ? "Made real" : "The winner", lines: [...creditRoll(chain, "called by"), `with ${drop.participants_count} fans`] }];
  }
  return [intro, scene, { kind: "cta", durationMs: 3000, text: "Vote for my call", lines: [drop.title] }];
}
