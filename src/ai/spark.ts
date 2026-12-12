import "server-only";

import { callClaude, type AiFailure } from "@/ai/client";
import { MAX_TOKENS, MODELS, type AiModel } from "@/ai/pricing";
import { SPARK_SYSTEM, mainField, parseSpark, sparkPrompt, sparkSchema, type SparkDrop } from "@/ai/spark-prompt";

/**
 * Spark (SPEC §8): 3 suggestions that fit the brief plus one critique of the fan's draft.
 *
 * Model per type, measured on real seed prompts (slice-4 report): `line` needs rhyme and a
 * syllable count in Romanian, where Haiku 5.5 missed on 2 of 3 ideas and miscounted while
 * Sonnet 5.5 landed them at similar latency (3–5 s); everything else runs on Haiku 5.5.
 */
const MODEL_BY_TYPE: Record<string, AiModel> = { line: MODELS.sonnet };

export type SparkIdeaResponse = { text: string; payload?: Record<string, unknown>; note?: string };

export async function runSpark(input: {
  userId: string;
  drop: SparkDrop;
  draft: Record<string, unknown>;
  parent: Record<string, unknown> | null;
}): Promise<{ ok: true; ideas: SparkIdeaResponse[]; critique: string; model: AiModel } | { ok: false; reason: AiFailure }> {
  const model = MODEL_BY_TYPE[input.drop.type] ?? MODELS.haiku;
  const result = await callClaude({
    feature: "spark",
    model,
    userId: input.userId,
    system: SPARK_SYSTEM,
    prompt: sparkPrompt({ drop: input.drop, draft: input.draft, parent: input.parent }),
    maxTokens: MAX_TOKENS.spark,
    schema: sparkSchema(input.drop.type),
    parse: parseSpark,
    timeoutMs: 20_000,
  });
  if (!result.ok) return { ok: false, reason: result.reason };

  const field = mainField(input.drop.type, input.draft);
  const ideas: SparkIdeaResponse[] = result.data.ideas.map((idea) => ({
    text: idea.text,
    note: idea.why,
    // "Use this" drops the idea into the draft; the sheet validates it with the type's schema.
    ...(field ? { payload: { ...input.draft, [field]: idea.text } } : {}),
  }));
  // The critique rides along as a last idea without a payload (no "Use this" button), so the
  // current create sheet shows it; `note: "critique"` lets the sheet style it apart.
  if (result.data.critique) ideas.push({ text: result.data.critique, note: "critique" });
  return { ok: true, ideas, critique: result.data.critique, model };
}
