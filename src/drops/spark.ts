/**
 * Client side of Spark, the AI helper in every Create sheet (SPEC §8). The route itself
 * (POST /api/ai/spark, Claude, rate limits, ai_calls) belongs to src/ai; this file is the
 * contract the create sheet codes against.
 *
 * Request:  { drop_id: string, type: string, draft: object, parent?: object | null }
 * Response: { ideas: { text: string, payload?: object, note?: string }[] }
 *
 * Ideas carry `note` = why; the critique arrives as a last idea with note "critique" and no
 * payload, and is returned apart. Any failure resolves to { ok: false, reason }: the sheet shows
 * a calm inline line (resting, busy or offline) and never blocks posting.
 */
export type SparkIdea = { text: string; payload?: Record<string, unknown>; note?: string };
/** Why Spark gave nothing: the AI is resting (off or capped, 503), busy (429), or unreachable. */
export type SparkFailure = "resting" | "busy" | "signin" | "offline";
export type SparkResult = { ok: true; ideas: SparkIdea[]; critique: string | null } | { ok: false; reason: SparkFailure; message: string | null };

const fail = (reason: SparkFailure, message: string | null = null): SparkResult => ({ ok: false, reason, message });

export async function askSpark(input: { dropId: string; type: string; draft: Record<string, unknown>; parent?: Record<string, unknown> | null }): Promise<SparkResult> {
  try {
    const response = await fetch("/api/ai/spark", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ drop_id: input.dropId, type: input.type, draft: input.draft, parent: input.parent ?? null }),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
      const message = typeof body?.message === "string" ? body.message : null;
      return fail(response.status === 429 ? "busy" : response.status === 503 ? "resting" : response.status === 401 ? "signin" : "offline", message);
    }
    const data = (await response.json()) as { ideas?: unknown; critique?: unknown };
    if (!Array.isArray(data.ideas)) return fail("offline");
    const all = data.ideas.filter((idea): idea is SparkIdea => idea !== null && typeof idea === "object" && typeof (idea as SparkIdea).text === "string");
    const critique = all.find((idea) => idea.note === "critique")?.text ?? (typeof data.critique === "string" && data.critique ? data.critique : null);
    const ideas = all.filter((idea) => idea.note !== "critique").slice(0, 3);
    return ideas.length > 0 || critique ? { ok: true, ideas, critique } : fail("offline");
  } catch {
    return fail("offline");
  }
}
