import { z } from "zod";
import { RESTING, aiCaller, failureResponse, json } from "@/ai/http";
import { runSpark } from "@/ai/spark";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * POST /api/ai/spark — the contract of src/drops/spark.ts.
 * Request:  { drop_id, type, draft, parent? }
 * Response: { ideas: [{ text, payload?, note? }], critique, model }  (3 ideas, then the critique
 *           as a last idea with note "critique" and no payload)
 * Failures: 401 not signed in, 429 { error: "ai_resting", message } when a cap is reached,
 *           503 when the API is down. The sheet then says Spark is resting and never blocks.
 */
const bodySchema = z.object({
  drop_id: z.uuid(),
  type: z.string().max(40).optional(),
  draft: z.record(z.string(), z.unknown()).default({}),
  parent: z.record(z.string(), z.unknown()).nullable().optional(),
});

export async function POST(request: Request) {
  const caller = await aiCaller("spark", 4, 0.2);
  if (caller instanceof Response) return caller;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || JSON.stringify(parsed.data).length > 8_000) return json({ error: "invalid_input" }, 400);

  const { data: drop, error } = await getSupabaseAdmin()
    .from("drops")
    .select("type, title, brief, config, rules, status, cover")
    .eq("id", parsed.data.drop_id)
    .maybeSingle();
  if (error) return json({ error: "ai_unavailable", message: RESTING.spark }, 503);
  if (!drop || drop.status === "draft") return json({ error: "not_found" }, 404);

  const rules = (drop.rules ?? {}) as Record<string, unknown>;
  const cover = (drop.cover ?? {}) as Record<string, unknown>;
  const palette = Array.isArray(cover.palette) ? cover.palette.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6) : [];
  const result = await runSpark({
    userId: caller.userId,
    drop: {
      type: drop.type,
      title: drop.title,
      brief: drop.brief,
      allowed: typeof rules.allowed === "string" ? rules.allowed : "",
      config: (drop.config ?? {}) as Record<string, unknown>,
      id: parsed.data.drop_id,
      palette,
    },
    draft: parsed.data.draft,
    parent: parsed.data.parent ?? null,
  });
  if (!result.ok) return failureResponse(result.reason, RESTING.spark);
  return json({ ideas: result.ideas, critique: result.critique, model: result.model });
}
