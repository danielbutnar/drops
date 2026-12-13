import { z } from "zod";
import { aiEnabled } from "@/ai/client";
import { RESTING, aiSignedIn, aiTapAllowed, json } from "@/ai/http";
import { cachedMood, runMood } from "@/ai/mood";
import { configSchema, optionFacts } from "@/drops/types/choice/model";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * POST /api/ai/mood — Call the shot, by mood (src/ai/mood.ts).
 * Request:  { drop_id, mood }   (mood: a chip key like "tense", or up to 40 typed characters)
 * Response: { source: "ai" | "rules", mood: { key, label }, understood, read,
 *             ranking: [{ id, fit, why }] (every option, best first), model?, cached?, reason?, message? }
 *           source "rules" (AI off, capped, down or invalid output) carries the reason and a calm
 *           message; the sheet labels it as a quick match, not AI.
 * Failures: 401 not signed in, 429 when this caller taps too fast (answers from the cache never
 *           count: a juror can tap every chip), 404 no such open choice Drop.
 * GET:      { ai: boolean } — is the AI switched on at all, so the sheet never promises AI it can't give.
 */
const bodySchema = z.object({
  drop_id: z.uuid(),
  mood: z.string().trim().min(1).max(40),
});

export function GET() {
  return json({ ai: aiEnabled() });
}

export async function POST(request: Request) {
  const caller = await aiSignedIn();
  if (caller instanceof Response) return caller;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_input" }, 400);

  const { data: drop, error } = await getSupabaseAdmin()
    .from("drops")
    .select("id, type, title, brief, config, status")
    .eq("id", parsed.data.drop_id)
    .maybeSingle();
  if (error) return json({ error: "ai_unavailable", message: RESTING.mood }, 503);
  if (!drop || drop.status === "draft" || drop.type !== "choice") return json({ error: "not_found" }, 404);
  const config = configSchema.safeParse(drop.config);
  if (!config.success) return json({ error: "not_found" }, 404);
  const options = optionFacts(config.data);

  const hit = await cachedMood(drop.id, options, parsed.data.mood);
  if (hit) return json(hit);
  if (!aiTapAllowed("mood", caller.userId, 6, 0.25)) return json({ error: "ai_resting" }, 429);

  const result = await runMood({
    userId: caller.userId,
    drop: { id: drop.id, title: drop.title, brief: drop.brief, event: config.data.event, moment: config.data.moment },
    options,
    mood: parsed.data.mood,
  });
  const { failure, ...body } = result;
  return json(failure ? { ...body, message: RESTING.mood } : body);
}
