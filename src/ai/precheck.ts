/**
 * Browser side of moderation before publish. Call it after ensureAccount() and right before the
 * publishing RPC; it never throws and never blocks for long. On "hold" the server has already
 * told the database, so the RPC stores the entry or comment as 'pending' and the UI shows its
 * calm "held for a quick check" message. For Drop text and bios the caller decides (see
 * OpenDropScreen: a held Drop is saved as a draft).
 */
export type PrecheckKind = "entry" | "comment" | "bio" | "drop";
export type PrecheckResult = { verdict: "ok" | "hold" | "unchecked"; category: string | null };

const HEX = /^#[0-9a-f]{3,8}$/i;

/** The words in an entry payload worth checking: strings with letters, no colours or ids. */
export function payloadTexts(payload: unknown, out: string[] = []): string[] {
  if (typeof payload === "string") {
    const text = payload.trim();
    if (text.length >= 3 && /\p{L}/u.test(text) && !HEX.test(text)) out.push(text);
  } else if (Array.isArray(payload)) {
    for (const item of payload) payloadTexts(item, out);
  } else if (payload !== null && typeof payload === "object") {
    for (const [key, value] of Object.entries(payload)) {
      if (/(^|_)(id|style|palette|color|colors|kind|font|type|lang|shape)$/i.test(key)) continue;
      payloadTexts(value, out);
    }
  }
  return out;
}

export async function precheck(kind: PrecheckKind, texts: string[]): Promise<PrecheckResult> {
  // Credit templates carry placeholders ("Additional lyric by @handle (remixed from @parent, originally by @root)").
  // They are ours, not user text: neutralise them so the moderator never reads them as spam.
  const neutral = (t: string) => t.replace(/@(handle|parent|root|you|owner)\b/g, "a fan");
  const clean = [...new Set(texts.map((t) => neutral(t).trim()).filter((t) => t !== ""))].slice(0, 12).map((t) => t.slice(0, 2_000));
  if (clean.length === 0) return { verdict: "ok", category: null };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch("/api/ai/moderate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, texts: clean }),
      signal: controller.signal,
    });
    if (!response.ok) return { verdict: "unchecked", category: null };
    const data = (await response.json()) as { verdict?: unknown; category?: unknown };
    return {
      verdict: data.verdict === "hold" ? "hold" : "ok",
      category: typeof data.category === "string" ? data.category : null,
    };
  } catch {
    return { verdict: "unchecked", category: null };
  } finally {
    clearTimeout(timer);
  }
}
