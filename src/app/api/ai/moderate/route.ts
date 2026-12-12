import { z } from "zod";
import { aiCaller, json } from "@/ai/http";
import { moderate } from "@/ai/moderate";

/**
 * POST /api/ai/moderate — the check just before a publish (src/ai/precheck.ts calls it).
 * Request:  { kind: "entry" | "comment" | "bio" | "drop", texts: string[] }
 * Response: { verdict: "ok" | "hold", category, source }
 * A hold on an entry or comment makes the publishing RPC store it as 'pending'. Never fails
 * closed on an outage: the blocklist in Postgres stays the floor.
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
  return json(result);
}
