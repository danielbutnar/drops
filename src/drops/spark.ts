/**
 * Client side of Spark, the AI helper in every Create sheet (SPEC §8). The route itself
 * (POST /api/ai/spark, Claude, rate limits, ai_calls) belongs to src/ai; this file is the
 * contract the create sheet codes against.
 *
 * Request:  { drop_id: string, type: string, draft: object, parent?: object | null }
 * Response: { ideas: { text: string, payload?: object, note?: string }[] }
 *
 * Any failure (route missing, rate limit, API down) resolves to { ok: false }: the sheet then
 * shows "Spark is offline — you can keep creating" and never blocks posting.
 */
export type SparkIdea = { text: string; payload?: Record<string, unknown>; note?: string };
export type SparkResult = { ok: true; ideas: SparkIdea[] } | { ok: false };

export async function askSpark(input: { dropId: string; type: string; draft: Record<string, unknown>; parent?: Record<string, unknown> | null }): Promise<SparkResult> {
  try {
    const response = await fetch("/api/ai/spark", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ drop_id: input.dropId, type: input.type, draft: input.draft, parent: input.parent ?? null }),
    });
    if (!response.ok) return { ok: false };
    const data = (await response.json()) as { ideas?: unknown };
    if (!Array.isArray(data.ideas)) return { ok: false };
    const ideas = data.ideas
      .filter((idea): idea is SparkIdea => idea !== null && typeof idea === "object" && typeof (idea as SparkIdea).text === "string")
      .slice(0, 4);
    return ideas.length > 0 ? { ok: true, ideas } : { ok: false };
  } catch {
    return { ok: false };
  }
}
