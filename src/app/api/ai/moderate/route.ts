import { after } from "next/server";
import { z } from "zod";
import { aiCaller, json } from "@/ai/http";
import { moderate, recheckUnavailable, recordPass } from "@/ai/moderate";
import { checkPieces, subjectTexts, type CheckSubject } from "@/ai/precheck";

/**
 * POST /api/ai/moderate — the check just before a publish (src/ai/precheck.ts calls it).
 * Request:  { kind: "entry" | "comment" | "bio" | "drop", texts: string[], subject? }
 * Response: { verdict: "ok" | "hold" | "busy", category, source }. "busy": the author's own AI caps
 * are reached; nothing may publish and the UI keeps the draft ("You're posting fast").
 * A hold on an entry or comment makes the publishing RPC store it as 'pending'; when the model
 * cannot answer, entries and comments are held as "ai_unavailable" (see src/ai/moderate.ts).
 * Entries and comments send `subject` (src/ai/precheck.ts CheckSubject): what the RPC will
 * publish. The words checked are then taken from it here, not from `texts`, and an "ok"
 * records the pass the database requires to publish it (moderation_passes).
 */
const bodySchema = z.object({
  kind: z.enum(["entry", "comment", "bio", "drop"]),
  texts: z.array(z.string().max(2_000)).max(12).default([]),
  subject: z.object({
    payload: z.record(z.string(), z.unknown()).optional(),
    caption: z.string().max(2_000).nullish(),
    body: z.string().max(2_000).optional(),
  }).optional(),
});

function subjectFor(kind: string, subject: z.infer<typeof bodySchema>["subject"]): CheckSubject | null {
  if (kind === "entry" && subject?.payload) return { payload: subject.payload, caption: subject.caption ?? null };
  if (kind === "comment" && typeof subject?.body === "string") return { body: subject.body };
  return null;
}

export async function POST(request: Request) {
  const caller = await aiCaller("moderate", 12, 0.5);
  if (caller instanceof Response) return caller;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_input" }, 400);
  const { kind } = parsed.data;
  const subject = parsed.data.subject ? subjectFor(kind, parsed.data.subject) : null;
  if (parsed.data.subject && !subject) return json({ error: "invalid_input" }, 400);
  let texts = parsed.data.texts;
  if (subject) {
    // create_entry takes at most 16 KB of payload: anything larger can't be published anyway.
    if ("payload" in subject && JSON.stringify(subject.payload).length > 32_768) return json({ error: "too_long" }, 413);
    const pieces = checkPieces(subjectTexts(subject));
    if (!pieces) return json({ error: "too_long" }, 413);
    texts = pieces;
  } else if (texts.length === 0) {
    return json({ error: "invalid_input" }, 400);
  }

  const result = await moderate(caller.userId, kind, texts);
  // "busy" is an answer, not a failure (a 429 would log a console error in the browser).
  if (result.verdict === "busy") return json({ verdict: "busy", category: null, source: result.source });
  // The model just answered: give entries it could not check earlier their check now.
  if (result.source === "ai") after(() => recheckUnavailable(2).catch(() => 0));
  if (subject && result.verdict === "ok" && !(await recordPass(caller.userId, kind as "entry" | "comment", subject))) {
    return json({ error: "unavailable" }, 503);
  }
  return json(result);
}
