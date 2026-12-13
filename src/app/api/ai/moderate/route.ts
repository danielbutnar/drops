import { after } from "next/server";
import { z } from "zod";
import { aiCaller, json } from "@/ai/http";
import { fitDrop, type FitDrop } from "@/ai/fit";
import { moderate, recheckUnavailable } from "@/ai/moderate";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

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
  /** An entry's Drop: its fit is judged from the Drop as stored (never from what the client says). */
  drop_id: z.string().uuid().optional(),
});

/** The Drop the entry is for, when its quality bar judges fit (every bar but an explicit "open"). */
async function fitFor(dropId: string | undefined): Promise<FitDrop | null> {
  if (!dropId) return null;
  const { data } = await getSupabaseAdmin().from("drops").select("id, type, title, brief, config, owner:profiles!drops_owner_id_fkey(display_name, handle, kind)").eq("id", dropId).maybeSingle();
  // Every quality bar but an explicit "open" judges fit (src/drops/quality.ts fitChecked; the
  // registry is not imported here, so the same rule is read straight from the config).
  const bar = data?.config !== null && typeof data?.config === "object" ? (data.config as Record<string, unknown>).quality_bar : undefined;
  if (!data || bar === "open") return null;
  const owner = (Array.isArray(data.owner) ? data.owner[0] : data.owner) as { display_name?: string | null; handle?: string | null; kind?: string | null } | null;
  return fitDrop(data as { id: string; type: string; title: string; brief: string | null; config: unknown }, owner);
}

export async function POST(request: Request) {
  const caller = await aiCaller("moderate", 12, 0.5);
  if (caller instanceof Response) return caller;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_input" }, 400);

  const drop = parsed.data.kind === "entry" ? await fitFor(parsed.data.drop_id).catch(() => null) : null;
  const result = await moderate(caller.userId, parsed.data.kind, parsed.data.texts, drop);
  // "busy" is an answer, not a failure (a 429 would log a console error in the browser).
  if (result.verdict === "busy") return json({ verdict: "busy", category: null, source: result.source });
  // The model just answered: give entries it could not check earlier their check now.
  if (result.source === "ai") after(() => recheckUnavailable(2).catch(() => 0));
  return json(result.category === "off_brief" && drop ? { ...result, owner: drop.owner } : result);
}
