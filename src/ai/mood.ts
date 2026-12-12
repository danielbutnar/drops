import "server-only";

import { createHash } from "node:crypto";
import { callClaude, type AiFailure } from "@/ai/client";
import { MOOD_SYSTEM, moodPrompt, moodSchema, parseMood } from "@/ai/mood-prompt";
import { MAX_TOKENS, MODELS, type AiModel } from "@/ai/pricing";
import { feelWords, moodByKey, plain, resolveMood, rulesResult, type MoodResult, type OptionFacts } from "@/drops/types/choice/mood";

/**
 * Call the shot, by mood (judges' ask, 12 Dec 23:00): a fan names a mood, Claude ranks every option
 * of the Drop for it with a fit and a one-line why grounded in the option's own details. The fan
 * still picks and writes the reason; nothing here touches the draft.
 *
 * Same stack as Spark: src/ai/client.ts (kill switch, spend caps, one request, real usage logged),
 * Haiku 5.5 with thinking off. When the AI cannot answer (off, capped, down, invalid output) the
 * answer is the rules ranking from mood.ts, with source "rules" so the sheet labels it as not AI.
 */
const MODEL: AiModel = MODELS.haiku;

/**
 * The same mood on the same options gives the same answer for everyone, so real answers are kept
 * for 30 minutes per server instance: switching back to a mood is instant and costs nothing.
 */
const TTL_MS = 30 * 60_000;
const cache = new Map<string, { at: number; result: MoodResult }>();

function cacheKey(dropId: string, mood: string, options: OptionFacts[]): string {
  return createHash("sha256").update(JSON.stringify([MODEL, dropId, plain(mood), options])).digest("hex");
}

export type MoodDrop = { id: string; title: string; brief: string; event: string; moment: string };

export async function runMood(input: { userId: string; drop: MoodDrop; options: OptionFacts[]; mood: string }): Promise<MoodResult & { failure?: AiFailure }> {
  const moodText = input.mood.replace(/\s+/g, " ").trim().slice(0, 40);
  const chip = moodByKey(plain(moodText));
  const known = chip ?? resolveMood(moodText);
  const label = chip ? chip.label : moodText.charAt(0).toUpperCase() + moodText.slice(1);

  const key = cacheKey(input.drop.id, moodText, input.options);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return { ...hit.result, cached: true };

  const ids = input.options.map((o) => o.id);
  const result = await callClaude({
    feature: "mood",
    model: MODEL,
    userId: input.userId,
    system: MOOD_SYSTEM,
    prompt: moodPrompt({
      drop: input.drop,
      options: input.options.map((o) => ({ id: o.id, label: o.label, note: o.note ?? "", tags: o.tags ?? [], feel: feelWords(o) })),
      mood: moodText,
      // A chip is one of ours: say what we mean by it. Typed words go as typed (their nuance is the point).
      gloss: chip ? `${chip.label.toLowerCase()}: ${chip.gloss}` : null,
    }),
    maxTokens: MAX_TOKENS.mood,
    schema: moodSchema(ids),
    parse: (value) => parseMood(value, ids),
    timeoutMs: 15_000,
  });
  if (!result.ok) return { ...rulesResult(input.options, moodText, result.reason), failure: result.reason };

  const answer: MoodResult = {
    source: "ai",
    mood: { key: known?.key ?? null, label },
    understood: result.data.understood,
    read: result.data.read,
    ranking: result.data.understood ? result.data.ranking : [],
    model: result.model,
  };
  cache.set(key, { at: Date.now(), result: answer });
  if (cache.size > 300) {
    for (const [k, v] of cache) if (Date.now() - v.at > TTL_MS || cache.size > 300) cache.delete(k);
  }
  return answer;
}
