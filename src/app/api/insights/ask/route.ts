import { aiEnabled, callClaude } from "@/ai/client";
import { aiCaller, json } from "@/ai/http";
import { MODELS } from "@/ai/pricing";
import { ASK_SCHEMA, ASK_SYSTEM, askPrompt, buildFacts, inventedNumbers, parseAsk } from "@/insights/ask-core";
import { UUID_RE, insightsRpc } from "@/insights/server";
import { isSupabaseConfigured } from "@/lib/env";

/**
 * "Ask your data" (insights analyst). POST { question, owner?, drop?, type?, since?, self? }.
 * Grounded only on the insights_pulse JSON the page renders (same RPC, same access guard, same
 * 60 s cache), reshaped by buildFacts. Haiku through the guarded client (kill switch, token cap,
 * spend ledger; accounted under the insights "verdict" feature), rate-limited per account.
 * Every number in the answer must appear in the facts; otherwise the answer is replaced by
 * "The data can't tell" (inventedNumbers). GET → { ai } so the panel hides when AI is off.
 */

const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{2,23}$/;
const TYPE_RE = /^[a-z][a-z0-9_]{1,31}$/;

export function GET() {
  return json({ ai: aiEnabled() && isSupabaseConfigured });
}

export async function POST(request: Request) {
  if (!aiEnabled() || !isSupabaseConfigured) return json({ error: "ai_resting" }, 503);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const question = typeof body?.question === "string" ? body.question.trim().slice(0, 300) : "";
  const owner = typeof body?.owner === "string" ? body.owner.toLowerCase() : null;
  const drop = typeof body?.drop === "string" ? body.drop : null;
  const type = typeof body?.type === "string" ? body.type : null;
  const since = typeof body?.since === "string" ? body.since : null;
  const self = body?.self === true;
  if (question.length < 3 || (owner && !HANDLE_RE.test(owner)) || (drop && !UUID_RE.test(drop)) || (type && !TYPE_RE.test(type))
    || (since && Number.isNaN(Date.parse(since)))) {
    return json({ error: "invalid_input" }, 400);
  }
  const caller = await aiCaller("insights-ask", 4, 0.1);
  if (caller instanceof Response) return caller;

  const pulse = await insightsRpc("insights_pulse", { p_owner: owner, p_drop: drop, p_type: type, p_since: since }, self);
  if (!pulse.ok) return json({ error: pulse.error }, pulse.status);
  const facts = buildFacts(pulse.data as Parameters<typeof buildFacts>[0]);

  const ai = await callClaude({
    feature: "verdict", model: MODELS.haiku, userId: caller.userId, system: ASK_SYSTEM, prompt: askPrompt(facts, question),
    maxTokens: 350, schema: ASK_SCHEMA as unknown as Record<string, unknown>, parse: parseAsk, timeoutMs: 20_000,
  });
  if (!ai.ok) return json({ error: ai.reason === "resting" || ai.reason === "disabled" ? "ai_resting" : "ai_unavailable" }, ai.reason === "resting" ? 429 : 503);
  const invented = inventedNumbers(ai.data.answer, facts);
  if (invented.length > 0) {
    return json({
      answer: "The data can't tell that precisely: the draft answer used a number that is not on this page, so it was withheld.",
      cites: [], cant_tell: true, checked: false, source: "ai", model: ai.model,
    });
  }
  return json({ ...ai.data, checked: true, source: "ai", model: ai.model });
}
