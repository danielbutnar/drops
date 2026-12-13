import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { MAX_TOKENS, costUsd, reserveUsd, type AiFeature, type AiModel } from "@/ai/pricing";

/**
 * THE one module that talks to Claude (docs/ARCHITECTURE.md "AI spend guard"). Nothing else
 * imports @anthropic-ai/sdk. The API key has no provider-side limit, so this code is the limit:
 *
 *   1. kill switch AI_ENABLED (env, default on);
 *   2. max_tokens clamped to the feature's ceiling;
 *   3. ai_reserve (Postgres, atomic): event $60, day $20, user 30/day and 6/min, guest 10/day;
 *   4. one request, no SDK retries (a retried timeout could bill twice);
 *   5. ai_finish writes tokens and cost_usd from the real usage.
 *
 * Every failure resolves to { ok: false, reason }: callers show a calm message, never throw.
 */

export type AiFailure =
  | "disabled" // kill switch off or no API key
  | "resting" // a cap or rate limit is reached
  | "error" // the API or the network failed
  | "refusal" // the model declined
  | "invalid_output"; // the answer did not fit the schema

export type AiResult<T> =
  | { ok: true; data: T; model: AiModel; tokensIn: number; tokensOut: number; costUsd: number; latencyMs: number }
  | { ok: false; reason: AiFailure; detail?: string };

export type ClaudeCall<T> = {
  feature: AiFeature;
  model: AiModel;
  /** Signed-in caller (guests included). Every call is attributed. */
  userId: string;
  system: string;
  prompt: string;
  maxTokens: number;
  /** JSON schema for structured output (objects need additionalProperties: false). */
  schema: Record<string, unknown>;
  /** Validates the parsed JSON; null means invalid. */
  parse: (value: unknown) => T | null;
  timeoutMs?: number;
  /** One image sent before the prompt (vision: the avatar photo check). */
  image?: { mediaType: "image/webp" | "image/jpeg" | "image/png"; data: string };
  /** Optional JPEG images sent before the prompt (video moderation frames), base64 without a data: prefix. */
  images?: string[];
  /**
   * Streams the answer: called with the text so far on every delta (title ideas paint one by one).
   * Same guard, same accounting; the result still arrives whole and parsed at the end.
   */
  onText?: (textSoFar: string) => void;
};

/** Input tokens an image costs, pessimistically: (w × h) / 750 for frames ≤ 640 px on the long side. */
const IMAGE_TOKENS = 600;

export function aiEnabled(): boolean {
  const flag = (process.env.AI_ENABLED ?? "true").trim().toLowerCase();
  if (["false", "0", "off", "no"].includes(flag)) return false;
  return (process.env.ANTHROPIC_API_KEY ?? "") !== "";
}

let client: Anthropic | undefined;
function anthropic(): Anthropic {
  client ??= new Anthropic({ maxRetries: 0 });
  return client;
}

type UntypedRpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
function rpc(fn: string, args: Record<string, unknown>) {
  const admin = getSupabaseAdmin();
  return (admin.rpc.bind(admin) as unknown as UntypedRpc)(fn, args);
}

async function reserve(call: ClaudeCall<unknown>, maxTokens: number): Promise<{ id: string } | { reason: string }> {
  // Images: one avatar (≈350 tokens, counted as 2,000 characters) and/or video frames (IMAGE_TOKENS each).
  const imageChars = (call.image ? 2_000 : 0) + (call.images?.length ?? 0) * IMAGE_TOKENS * 2;
  const amount = reserveUsd(call.model, call.system.length + call.prompt.length + JSON.stringify(call.schema).length + imageChars, maxTokens);
  const { data, error } = await rpc("ai_reserve", {
    p_user_id: call.userId, p_feature: call.feature, p_model: call.model, p_reserve_usd: Number(amount.toFixed(6)),
  });
  if (error) return { reason: "reserve_failed" };
  const result = data as { ok?: boolean; id?: string; reason?: string } | null;
  if (result?.ok && typeof result.id === "string") return { id: result.id };
  return { reason: result?.reason ?? "reserve_failed" };
}

async function finish(id: string, tokensIn: number, tokensOut: number, cost: number, ok: boolean, latencyMs: number) {
  const { error } = await rpc("ai_finish", {
    p_id: id, p_tokens_in: tokensIn, p_tokens_out: tokensOut, p_cost_usd: Number(cost.toFixed(6)), p_ok: ok, p_latency_ms: latencyMs,
  });
  if (error) console.error("ai_finish failed", error.message);
}

function textOf(message: Anthropic.Message): string {
  return message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
}

export async function callClaude<T>(call: ClaudeCall<T>): Promise<AiResult<T>> {
  if (!aiEnabled()) return { ok: false, reason: "disabled" };
  const maxTokens = Math.min(call.maxTokens, MAX_TOKENS[call.feature]);

  let slot: { id: string } | { reason: string };
  try {
    slot = await reserve(call as ClaudeCall<unknown>, maxTokens);
  } catch {
    return { ok: false, reason: "resting", detail: "reserve_failed" };
  }
  if (!("id" in slot)) return { ok: false, reason: "resting", detail: slot.reason };

  // Haiku 5.5 takes thinking "disabled" (effort ≤ high); Sonnet 5.5 turns thinking off with
  // "between_tools". Off keeps every output token for the answer and the latency low.
  const thinking: Anthropic.ThinkingConfigParam =
    call.model === "claude-sonnet-5-5" ? { type: "between_tools" } : { type: "disabled" };

  const started = Date.now();
  let message: Anthropic.Message;
  try {
    const params: Anthropic.MessageCreateParamsNonStreaming = {
      model: call.model,
      max_tokens: maxTokens,
      thinking,
      output_config: { effort: call.model === "claude-sonnet-5-5" ? "medium" : "low", format: { type: "json_schema", schema: call.schema } },
      system: call.system,
      messages: [{
        role: "user",
        content: call.image || (call.images && call.images.length > 0)
          ? [
            ...(call.image ? [{ type: "image" as const, source: { type: "base64" as const, media_type: call.image.mediaType, data: call.image.data } }] : []),
            ...(call.images ?? []).map((data): Anthropic.ImageBlockParam => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } })),
            { type: "text", text: call.prompt },
          ]
          : call.prompt,
      }],
    };
    const options = { timeout: call.timeoutMs ?? 20_000 };
    if (call.onText) {
      const onText = call.onText;
      let soFar = "";
      const stream = anthropic().messages.stream(params, options);
      stream.on("text", (delta) => {
        soFar += delta;
        try { onText(soFar); } catch { /* a listener's problem never breaks the call */ }
      });
      message = await stream.finalMessage();
    } else {
      message = await anthropic().messages.create(params, options);
    }
  } catch (error) {
    const latencyMs = Date.now() - started;
    // An HTTP error status means nothing was generated (not billed). A timeout or a dropped
    // connection may have been billed: count the worst case.
    const billed = !(error instanceof Anthropic.APIError && typeof error.status === "number");
    const worst = billed ? costUsd(call.model, Math.ceil(call.prompt.length / 2) + (call.images?.length ?? 0) * IMAGE_TOKENS, maxTokens) : 0;
    await finish(slot.id, 0, 0, worst, false, latencyMs);
    const detail = error instanceof Anthropic.APIError ? `api_${error.status ?? "connection"}` : "network";
    console.error("Claude call failed", call.feature, detail);
    return { ok: false, reason: "error", detail };
  }

  const latencyMs = Date.now() - started;
  const tokensIn = message.usage.input_tokens + (message.usage.cache_creation_input_tokens ?? 0) + (message.usage.cache_read_input_tokens ?? 0);
  const tokensOut = message.usage.output_tokens;
  const cost = costUsd(call.model, tokensIn, tokensOut);

  if (message.stop_reason === "refusal") {
    await finish(slot.id, tokensIn, tokensOut, cost, false, latencyMs);
    return { ok: false, reason: "refusal" };
  }

  let data: T | null = null;
  try {
    data = call.parse(JSON.parse(textOf(message)));
  } catch {
    data = null;
  }
  await finish(slot.id, tokensIn, tokensOut, cost, data !== null, latencyMs);
  if (data === null) return { ok: false, reason: "invalid_output", detail: message.stop_reason ?? undefined };
  return { ok: true, data, model: call.model, tokensIn, tokensOut, costUsd: cost, latencyMs };
}
