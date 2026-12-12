import "server-only";

import { callClaude, type AiFailure } from "@/ai/client";
import { MERCH_SPARK_SYSTEM, merchSparkPrompt, merchSparkSchema, parseMerchSpark, type MerchFacts } from "@/ai/merch-prompt";
import { MAX_TOKENS, MODELS, type AiModel } from "@/ai/pricing";
import { SPARK_SYSTEM, mainField, parseSpark, sparkPrompt, sparkSchema, type SparkDrop } from "@/ai/spark-prompt";
import { INKS, INK_NAMES, inkByName, inkName } from "@/drops/types/merch/inks";
import { AREA_LABEL, configSchema, entrySchema, feedback, type MerchConfig, type MerchEntry } from "@/drops/types/merch/model";
import { applyChoice, describeDesign, readableInks } from "@/drops/types/merch/recommend";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { Drop } from "@/lib/types";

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
  if (input.drop.type === "merch") return runMerchSpark(input);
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

/** Vote shares across the Drop's published entries (public counts), and their payloads for the Fresh check. */
async function roomOf(dropId: string | undefined): Promise<{ others: MerchEntry[]; shares: string[] }> {
  if (!dropId) return { others: [], shares: [] };
  const { data } = await getSupabaseAdmin().from("entries").select("payload, votes_count")
    .eq("drop_id", dropId).eq("status", "published").order("votes_count", { ascending: false }).limit(60);
  const rows = (data ?? []).flatMap((row) => {
    const parsed = entrySchema.safeParse(row.payload);
    return parsed.success ? [{ payload: parsed.data, votes: row.votes_count }] : [];
  });
  const total = rows.reduce((n, r) => n + r.votes, 0);
  if (total === 0) return { others: rows.map((r) => r.payload), shares: [] };
  const line = (label: string, keyOf: (p: MerchEntry) => string) => {
    const by = new Map<string, number>();
    for (const r of rows) by.set(keyOf(r.payload), (by.get(keyOf(r.payload)) ?? 0) + r.votes);
    return `${label} ${[...by].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${k} ${Math.round((n / total) * 100)}%`).join(", ")}`;
  };
  return {
    others: rows.map((r) => r.payload),
    shares: [line("cloth:", (p) => p.color.name), line("placement:", (p) => AREA_LABEL[p.placement[0]] ?? p.placement[0]), line("garment:", (p) => p.garment), `${total} votes in all`],
  };
}

/**
 * Spark for merch: a critique of the fan's design and 3 variants the model picks from the owner's
 * lists. Each variant is built on the fan's own print (applyChoice); a choice outside the range is
 * dropped, never "fixed", so every variant shown is what the model said.
 */
async function runMerchSpark(input: Parameters<typeof runSpark>[0]): ReturnType<typeof runSpark> {
  const config: MerchConfig = configSchema.parse(input.drop.config);
  const draft = entrySchema.safeParse(input.draft);
  if (!draft.success) return { ok: false, reason: "invalid_output" };
  const design = draft.data;
  const parent = input.parent ? entrySchema.safeParse(input.parent) : null;
  const palette = input.drop.palette ?? [];
  const room = await roomOf(input.drop.id).catch(() => ({ others: [] as MerchEntry[], shares: [] as string[] }));
  const checks = feedback(design, { config } as Drop<MerchConfig>, { others: room.others, parent: parent?.success ? parent.data : null }).checks;
  const named = (hex: string) => config.colors_allowed.find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.name ?? inkName(hex);
  const facts: MerchFacts = {
    garments: [...config.garments],
    colours: config.colors_allowed.map((c) => c.name),
    areas: config.print_areas.map((a) => [a, AREA_LABEL[a] ?? a]),
    inks: INKS.map((i) => INK_NAMES[i]),
    readable: config.colors_allowed.map((c) => `${c.name}: ${readableInks(c.hex, palette).map((i) => `${inkName(i.hex)} ${i.ratio.toFixed(1)}`).join(", ")}`),
    palette: palette.map(named).join(", "),
    design: describeDesign(design),
    checks: checks.map((c) => `${c.label}: ${c.ok ? "passes" : "fails"} (${c.hint})`),
    crowd: room.shares,
    signPrint: design.print.kind === "design_entry",
    notes: config.garments.includes("tank top") ? ["A tank top has no sleeves: never put a sleeve placement on it."] : [],
  };
  const result = await callClaude({
    feature: "spark",
    model: MODELS.haiku,
    userId: input.userId,
    system: MERCH_SPARK_SYSTEM,
    prompt: merchSparkPrompt(input.drop, facts),
    maxTokens: MAX_TOKENS.spark,
    schema: merchSparkSchema(facts),
    parse: parseMerchSpark(facts),
    timeoutMs: 20_000,
  });
  if (!result.ok) return { ok: false, reason: result.reason };
  const ideas: SparkIdeaResponse[] = result.data.variants.flatMap((v) => {
    const entry = applyChoice(design, config, v, inkByName(v.ink), palette);
    return entry ? [{ text: v.title, note: v.why, payload: entry as unknown as Record<string, unknown> }] : [];
  });
  if (ideas.length === 0) return { ok: false, reason: "invalid_output" };
  if (result.data.critique) ideas.push({ text: result.data.critique, note: "critique" });
  return { ok: true, ideas, critique: result.data.critique, model: MODELS.haiku };
}
