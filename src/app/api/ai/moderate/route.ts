import { after } from "next/server";
import { z } from "zod";
import { aiCaller, json } from "@/ai/http";
import { moderate, recheckUnavailable } from "@/ai/moderate";

/**
 * POST /api/ai/moderate — the check just before a publish (src/ai/precheck.ts calls it).
 * Request:  { kind: "entry" | "comment" | "bio" | "drop", texts: string[] }
 * Response: { verdict: "ok" | "hold" | "busy", category, source }. "busy": the author's own AI caps
 * are reached; nothing may publish and the UI keeps the draft ("You're posting fast").
 * A hold on an entry or comment makes the publishing RPC store it as 'pending'; when the model
 * cannot answer, entries and comments are held as "ai_unavailable" (see src/ai/moderate.ts).
 */
const bodySchema = z.object({
  kind: z.enum(["entry", "comment", "bio", "drop"]),
  texts: z.array(z.string().max(2_000)).min(1).max(12),
});

export async function POST(request: Request) {
  const caller = await aiCaller("moderate", 12, 0.5);
  if (caller instanceof Response) return caller;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_input" }, 400);

  const result = await moderate(caller.userId, parsed.data.kind, parsed.data.texts);
  // "busy" is an answer, not a failure (a 429 would log a console error in the browser).
  if (result.verdict === "busy") return json({ verdict: "busy", category: null, source: result.source });
  // The model just answered: give entries it could not check earlier their check now.
  if (result.source === "ai") after(() => recheckUnavailable(2).catch(() => 0));
  return json(result);
}
