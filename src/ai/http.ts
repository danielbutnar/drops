import "server-only";

import type { AiFailure } from "@/ai/client";
import { getServerClaims } from "@/lib/supabase/server";
import { takeToken } from "@/lib/server/rate-limit";

/** Calm, product-voice messages for every AI failure (the product keeps working). */
export const RESTING: Record<"spark" | "draft" | "titles" | "mood", string> = {
  spark: "Spark is resting — you can keep creating.",
  titles: "Title ideas are resting — you can keep writing your own.",
  draft: "The drafting helper is resting — pick a type below and fill it in yourself.",
  mood: "The AI is resting, so this is a quick match on each option's details, not AI.",
};

export function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * The two halves of aiCaller, for a route that can answer from a cache: who is asking (401 when
 * nobody), then a token from the tap bucket only when a model call is actually coming.
 */
export async function aiSignedIn(): Promise<{ userId: string } | Response> {
  let claims: Awaited<ReturnType<typeof getServerClaims>> = null;
  try {
    claims = await getServerClaims();
  } catch {
    claims = null;
  }
  return claims ? { userId: claims.userId } : json({ error: "not_authenticated" }, 401);
}
export function aiTapAllowed(feature: string, userId: string, burst: number, perSecond: number): boolean {
  return takeToken(`ai:${feature}:${userId}`, burst, perSecond);
}

/** AI routes need a signed-in caller (guests included): no unauthenticated AI endpoint. */
export async function aiCaller(feature: string, burst: number, perSecond: number): Promise<{ userId: string } | Response> {
  let claims: Awaited<ReturnType<typeof getServerClaims>> = null;
  try {
    claims = await getServerClaims();
  } catch {
    claims = null;
  }
  if (!claims) return json({ error: "not_authenticated" }, 401);
  // Cheap first line in memory; the real limits are in Postgres (ai_reserve).
  if (!takeToken(`ai:${feature}:${claims.userId}`, burst, perSecond)) return json({ error: "ai_resting" }, 429);
  return { userId: claims.userId };
}

export function failureResponse(reason: AiFailure, message: string): Response {
  const status = reason === "resting" ? 429 : 503;
  return json({ error: reason === "resting" || reason === "disabled" ? "ai_resting" : "ai_unavailable", message }, status);
}
