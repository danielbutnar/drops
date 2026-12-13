import "server-only";

import { createHash } from "node:crypto";
import { callClaude, type AiFailure } from "@/ai/client";
import { MOOD_SYSTEM, moodPrompt, moodSchema, parseMood } from "@/ai/mood-prompt";
import { MAX_TOKENS, MODELS, type AiModel } from "@/ai/pricing";
import { moodByKey, plain, resolveMood, rulesResult, type MoodResult, type OptionFacts } from "@/drops/types/choice/mood";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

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

/** Bump when the prompt or the schema changes: cached answers of the old prompt are not reused. */
const PROMPT_VERSION = 5;

/**
 * The same mood on the same options gives the same answer for everyone, so a real answer is kept:
 * in memory for this server instance, and in ai_mood_cache (service role only) for every instance.
 * Switching back to a mood is instant, a second fan costs nothing, and the per-user caps are not
 * spent on repeats. Failed answers are never cached. A cache that cannot be read is skipped.
 */
const TTL_MS = 6 * 3600_000;
const memory = new Map<string, { at: number; result: MoodResult }>();

export function moodCacheKey(dropId: string, mood: string, options: OptionFacts[]): string {
  return createHash("sha256").update(JSON.stringify([PROMPT_VERSION, MODEL, dropId, plain(mood), options])).digest("hex");
}

type CacheTable = {
  select: (columns: string) => { eq: (column: string, value: string) => { maybeSingle: () => PromiseLike<{ data: { result: MoodResult } | null; error: { message: string } | null }> } };
  upsert: (row: Record<string, unknown>, options: { onConflict: string }) => PromiseLike<{ error: { message: string } | null }>;
};
const cacheTable = () => (getSupabaseAdmin() as unknown as { from: (table: string) => CacheTable }).from("ai_mood_cache");

async function cached(key: string): Promise<MoodResult | null> {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.result;
  try {
    const { data, error } = await cacheTable().select("result").eq("key", key).maybeSingle();
    if (error || !data || data.result?.source !== "ai" || !Array.isArray(data.result.ranking)) return null;
    memory.set(key, { at: Date.now(), result: data.result });
    return data.result;
  } catch {
    return null;
  }
}

async function remember(key: string, dropId: string, mood: string, result: MoodResult): Promise<void> {
  memory.set(key, { at: Date.now(), result });
  if (memory.size > 300) {
    for (const [k, v] of memory) if (Date.now() - v.at > TTL_MS || memory.size > 300) memory.delete(k);
  }
  try {
    const { error } = await cacheTable().upsert({ key, drop_id: dropId, mood: plain(mood), model: result.model ?? MODEL, result }, { onConflict: "key" });
    if (error) console.error("ai_mood_cache upsert failed", error.message);
  } catch {
    // The answer is still served; only the next instance misses it.
  }
}

export type MoodDrop = { id: string; title: string; brief: string; event: string; moment: string };

/** How a mood is named on screen: a chip by its label, typed words as typed (first letter up). */
function moodNames(mood: string) {
  const moodText = mood.replace(/\s+/g, " ").trim().slice(0, 40);
  const chip = moodByKey(plain(moodText));
  const known = chip ?? resolveMood(moodText);
  const label = chip ? chip.label : moodText.charAt(0).toUpperCase() + moodText.slice(1);
  return { moodText, chip, known, label };
}

/** A real AI answer already given for this Drop, these options and this mood, or null. */
export async function cachedMood(dropId: string, options: OptionFacts[], mood: string): Promise<MoodResult | null> {
  const { moodText, known, label } = moodNames(mood);
  const hit = await cached(moodCacheKey(dropId, moodText, options));
  return hit ? { ...hit, mood: { key: known?.key ?? null, label }, cached: true } : null;
}

export async function runMood(input: { userId: string; drop: MoodDrop; options: OptionFacts[]; mood: string }): Promise<MoodResult & { failure?: AiFailure }> {
  const { moodText, chip, known, label } = moodNames(input.mood);

  const key = moodCacheKey(input.drop.id, moodText, input.options);
  const hit = await cached(key);
  if (hit) return { ...hit, mood: { key: known?.key ?? null, label }, cached: true };

  const ids = input.options.map((o) => o.id);
  const result = await callClaude({
    feature: "mood",
    model: MODEL,
    userId: input.userId,
    system: MOOD_SYSTEM,
    prompt: moodPrompt({
      drop: input.drop,
      // Only the option's own words: the trait words (feelWords) made the whys sound like our tags.
      options: input.options.map((o) => ({ id: o.id, label: o.label, note: o.note ?? "", tags: o.tags ?? [], feel: [] })),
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
    none_fits: result.data.noneFits,
    ...(result.data.alternative ? { alternative: result.data.alternative } : {}),
    model: result.model,
  };
  await remember(key, input.drop.id, moodText, answer);
  return answer;
}
