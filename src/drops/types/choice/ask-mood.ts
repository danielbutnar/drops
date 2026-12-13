/**
 * Client side of the mood matcher (POST /api/ai/mood, src/ai/mood.ts). Never throws: when the
 * route cannot answer with AI (signed out, too many taps, offline) the sheet still gets a ranking,
 * from the same rules the server uses, marked source "rules" with the reason, so it is labelled
 * as a quick match and never passed off as AI.
 */
import { rulesResult, type MoodResult, type OptionFacts } from "./mood";

export type MoodAnswer = MoodResult & { message?: string | null };

export async function askMood(input: { dropId: string; mood: string; options: OptionFacts[]; signedIn: boolean }): Promise<MoodAnswer> {
  const local = (reason: string): MoodAnswer => rulesResult(input.options, input.mood, reason);
  // The route needs an account: signed out, the quick match answers here, with no request to fail.
  if (!input.signedIn) return local("signin");
  try {
    const response = await fetch("/api/ai/mood", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ drop_id: input.dropId, mood: input.mood }),
    });
    if (response.status === 401) return local("signin");
    if (response.status === 429) return local("busy");
    if (!response.ok) return local("offline");
    const data = (await response.json()) as Partial<MoodAnswer>;
    if ((data.source !== "ai" && data.source !== "rules") || !Array.isArray(data.ranking) || !data.mood) return local("offline");
    const known = new Set(input.options.map((o) => o.id));
    const ranking = data.ranking.filter((r) => r && known.has(r.id) && typeof r.fit === "number" && typeof r.why === "string");
    return {
      source: data.source,
      mood: data.mood,
      understood: data.understood !== false,
      read: typeof data.read === "string" ? data.read : "",
      ranking,
      // Decided by the fits shown, whatever the server said: the sheet's honesty line follows the bars.
      none_fits: data.understood !== false && ranking.length > 0 && Math.max(...ranking.map((r) => r.fit)) < 60,
      ...(typeof data.alternative === "string" && data.alternative !== "" ? { alternative: data.alternative.slice(0, 90) } : {}),
      model: data.model,
      cached: data.cached,
      reason: data.reason,
      message: typeof data.message === "string" ? data.message : null,
    };
  } catch {
    return local("offline");
  }
}
