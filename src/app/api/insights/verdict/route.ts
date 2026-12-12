import { isSupabaseConfigured } from "@/lib/env";
import { takeToken, clientIp } from "@/lib/server/rate-limit";
import { NO_STORE, UUID_RE, insightsRpc } from "@/insights/server";
import { verdictFor, type VerdictInputs } from "@/insights/verdict";

/**
 * GET /api/insights/verdict?drop=<id>: the "Worth releasing?" read of one Drop. Same access as
 * every per-Drop insight (insights_guard: the owner, or a demo Drop of a demo account). Costs are
 * bounded in src/insights/verdict.ts (one read per Drop per 10 minutes, per-owner AI caps).
 */
export async function GET(request: Request) {
  if (!isSupabaseConfigured) return Response.json({ error: "not_configured" }, { status: 503, headers: NO_STORE });
  const drop = new URL(request.url).searchParams.get("drop");
  if (!drop || !UUID_RE.test(drop)) return Response.json({ error: "invalid_input" }, { status: 400, headers: NO_STORE });
  // Cheap first line per IP (sized for a venue behind one IP); the real limits are the cache and ai_reserve.
  if (!takeToken(`verdict:${clientIp(request)}`, 60, 2)) return Response.json({ error: "rate_limited" }, { status: 429, headers: NO_STORE });

  const inputs = await insightsRpc("insights_verdict_inputs", { p_drop: drop });
  if (!inputs.ok) return Response.json({ error: inputs.error }, { status: inputs.status, headers: NO_STORE });

  try {
    const verdict = await verdictFor(inputs.data as VerdictInputs);
    return Response.json(verdict, { headers: NO_STORE });
  } catch (error) {
    console.error("verdict failed", error instanceof Error ? error.message : error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}
