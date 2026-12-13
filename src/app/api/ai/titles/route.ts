import { z } from "zod";
import { RESTING, aiCaller, json } from "@/ai/http";
import { runTitles } from "@/ai/titles/run";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * POST /api/ai/titles — "Name the song": 5 title ideas for a song_title Drop.
 * Request:  { drop_id, mode?: "style" | "general" (default "style"), draft?: the fan's title,
 *             avoid?: ideas already shown (New ideas never repeats them) }
 * Response: { ideas: [{ title, lang, why, cues, source: "ai" | "rules", score, checks, passes, rule }],
 *             source: "ai" | "rules" | "mixed", mode, model, notice, catalogue }
 *           "style" learns from the Drop owner's released titles (public.artist_catalogue);
 *           without a catalogue it answers in "general" and says so in `notice`. When the AI is
 *           off or resting the ideas come from simple rules, labelled (source "rules", notice).
 * Streaming (Accept: application/x-ndjson): one JSON object per line as the answer arrives,
 *   {"type":"start","mode","ai","catalogue","notice"}  at once (the tool says what it is reading)
 *   {"type":"idea","idea":{…}}                         each AI idea as soon as it is checked
 *   {"type":"done","result":{…}}                       the final list (the streamed ideas, in order,
 *                                                     topped up by labelled rules if needed)
 *   {"type":"error","error","message"}                 if it fails midway
 * Writes nothing: an idea enters the fan's draft only when they tap Try (src/lib/api/titles.ts).
 * Failures: 401 not signed in, 429 too fast, 400 not a song_title Drop, 404 no such live Drop.
 */
const bodySchema = z.object({
  drop_id: z.uuid(),
  mode: z.enum(["style", "general"]).default("style"),
  draft: z.string().max(120).default(""),
  avoid: z.array(z.string().max(80)).max(20).default([]),
});

export async function POST(request: Request) {
  const caller = await aiCaller("titles", 3, 0.2);
  if (caller instanceof Response) return caller;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_input" }, 400);

  const { data: drop, error } = await getSupabaseAdmin()
    .from("drops")
    .select("id, owner_id, type, title, brief, config, status")
    .eq("id", parsed.data.drop_id)
    .maybeSingle();
  if (error) return json({ error: "ai_unavailable", message: RESTING.titles }, 503);
  if (!drop || drop.status === "draft") return json({ error: "not_found" }, 404);
  if (drop.type !== "song_title") return json({ error: "wrong_type" }, 400);

  const input = {
    userId: caller.userId,
    drop: { id: drop.id, owner_id: drop.owner_id, title: drop.title, brief: drop.brief, config: (drop.config ?? {}) as Record<string, unknown> },
    mode: parsed.data.mode,
    draft: parsed.data.draft,
    avoid: parsed.data.avoid,
  };

  if ((request.headers.get("accept") ?? "").includes("application/x-ndjson")) {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: Record<string, unknown>) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        try {
          const result = await runTitles({
            ...input,
            onStart: (start) => send({ type: "start", ...start }),
            onIdea: (idea) => send({ type: "idea", idea }),
          });
          send({ type: "done", result });
        } catch {
          send({ type: "error", error: "ai_unavailable", message: RESTING.titles });
        }
        controller.close();
      },
    });
    return new Response(body, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
    });
  }

  try {
    return json(await runTitles(input));
  } catch {
    return json({ error: "ai_unavailable", message: RESTING.titles }, 503);
  }
}
