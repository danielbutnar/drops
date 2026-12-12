import "server-only";

import { callClaude } from "@/ai/client";
import { MAX_TOKENS, MODELS } from "@/ai/pricing";
import { redact } from "@/ai/redact";

/**
 * Video moderation (PRODUCT_MODEL §6): three frames of a short video (0.5 s, the middle, the
 * end) go to Haiku vision with the words that come with it. Unlike text moderation this fails
 * closed: when the API cannot answer (kill switch, caps, outage) the verdict is "unchecked"
 * and the video stays visible only to its author until a later check clears it.
 */
export type VideoVerdict = {
  verdict: "ok" | "hold" | "unchecked";
  category: string | null;
  source: "ai" | "unavailable";
};

export const VIDEO_CATEGORIES = [
  "sexual", "nudity", "violence", "hate", "harassment", "self_harm", "drugs", "weapons", "spam",
] as const;

const SYSTEM = [
  "You check three frames from one short vertical video (under 30 seconds) before it is published on Drops, a social app where artists, festivals and brands post challenges and fans answer them. Some videos announce a challenge (motion graphics, a person talking to camera, a stage, a crowd); others are fans' answers (singing, dancing, filming a festival moment).",
  "Hold the video when any frame shows: sexual activity or nudity (sexual, nudity); gore, real violence or threats (violence); hate symbols or slurs written on screen (hate); text or gestures that insult or humiliate a person (harassment); self-harm (self_harm); drug use (drugs); weapons pointed at people or brandished (weapons); ads, phone numbers, links, QR codes to outside services or requests for money (spam).",
  "Everything else is fine: faces, crowds, stages, concerts, dancing, partying, alcohol at a party, swimwear at a beach, lyrics or titles on screen, abstract motion graphics, dark or blurry frames, black frames. Hold only a clear case; when unsure, it is fine.",
  "Answer with hold true or false and one category when held.",
].join("\n");

const SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    hold: { type: "boolean" },
    c: { type: "string", enum: [...VIDEO_CATEGORIES, "none"] },
  },
  required: ["hold", "c"],
  additionalProperties: false,
};

function parse(value: unknown): { hold: boolean; category: string | null } | null {
  if (!value || typeof value !== "object") return null;
  const { hold, c } = value as { hold?: unknown; c?: unknown };
  if (typeof hold !== "boolean") return null;
  const category = typeof c === "string" && (VIDEO_CATEGORIES as readonly string[]).includes(c) ? c : null;
  return { hold, category: hold ? category ?? "violence" : null };
}

/** `frames` are base64 JPEGs (no data: prefix), at most 3; `texts` the title or caption shown with it. */
export async function moderateVideo(userId: string, frames: string[], texts: string[]): Promise<VideoVerdict> {
  const words = texts.map((t) => redact(t.trim(), 300)).filter((t) => t !== "");
  const prompt = [
    "Frames: the 3 images above, in order (start, middle, end).",
    words.length > 0 ? `Words shown with the video: ${words.map((w) => `"${w}"`).join(" · ")}` : "No words come with it.",
  ].join("\n");
  const result = await callClaude({
    feature: "moderation", model: MODELS.haiku, userId, system: SYSTEM, prompt,
    maxTokens: MAX_TOKENS.moderation, schema: SCHEMA, parse, timeoutMs: 15_000, images: frames.slice(0, 3),
  });
  if (!result.ok) return { verdict: "unchecked", category: null, source: "unavailable" };
  return { verdict: result.data.hold ? "hold" : "ok", category: result.data.category, source: "ai" };
}
