import { z } from "zod";
import { draftDrop, draftTypeSchema } from "@/ai/draft";
import { RESTING, aiCaller, failureResponse, json } from "@/ai/http";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * POST /api/ai/draft — "Describe it in one sentence" on /open.
 * Request:  { sentence, types: [{ key, label, blurb, example }] }  (the registered types)
 * Response: { draft: DropDraft }  (src/ai/draft.ts); every field is editable afterwards.
 * Failures: 401, 422 { error: "not_allowed", message }, 429/503 { error, message }.
 */
const bodySchema = z.object({
  sentence: z.string().trim().min(8).max(400),
  types: z.array(draftTypeSchema).min(1).max(12),
});

export async function POST(request: Request) {
  const caller = await aiCaller("draft", 3, 0.1);
  if (caller instanceof Response) return caller;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || JSON.stringify(parsed.data.types).length > 20_000) return json({ error: "invalid_input" }, 400);

  // Demo rule (SPEC §10): no Drop for The Motans.
  if (/the\s*motans/i.test(parsed.data.sentence)) {
    return json({ error: "not_allowed", message: "This demo doesn't open Drops for The Motans. Try another idea." }, 422);
  }

  const { data: profile } = await getSupabaseAdmin().from("profiles").select("kind").eq("id", caller.userId).maybeSingle();
  const result = await draftDrop({
    userId: caller.userId,
    sentence: parsed.data.sentence,
    ownerKind: profile?.kind ?? "fan",
    types: parsed.data.types,
  });
  if (!result.ok) return failureResponse(result.reason, RESTING.draft);
  return json({ draft: result.draft });
}
