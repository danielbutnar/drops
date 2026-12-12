/**
 * Browser side of moderation before publish. Call it after ensureAccount() and right before the
 * publishing RPC; it never throws and never blocks for long. On "hold" the server has already
 * told the database, so the RPC stores the entry or comment as 'pending' and the UI shows its
 * calm "held for a quick check" message. For Drop text and bios the caller decides (see
 * OpenDropScreen: a held Drop is saved as a draft).
 */
import { AppError } from "@/lib/errors";

export type PrecheckKind = "entry" | "comment" | "bio" | "drop";
export type PrecheckResult = { verdict: "ok" | "hold" | "busy" | "unchecked"; category: string | null };
/**
 * What an entry or comment will publish, exactly as the publishing RPC receives it. The server
 * checks the words in it and, when they pass, records a pass for this exact text; the database
 * publishes an entry or comment only with that pass (moderation_passes).
 */
export type CheckSubject = { payload: Record<string, unknown>; caption?: string | null } | { body: string };

/**
 * Entries and comments never publish unchecked: "busy" (the author's AI caps) and "unchecked"
 * (the check itself could not be reached) stop the publish with a message; the draft stays.
 */
export function assertChecked(check: PrecheckResult): void {
  if (check.verdict === "busy") throw new AppError("posting_fast");
  if (check.verdict === "unchecked") throw new AppError("check_unavailable");
}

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

// Credit templates carry placeholders ("Additional lyric by @handle (remixed from @parent, originally by @root)").
// They are ours, not user text: neutralise them so the moderator never reads them as spam.
const neutral = (t: string) => t.replace(/@(handle|parent|root|you|owner)\b/g, "a fan");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function allStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const item of value) allStrings(item, out);
  else if (value !== null && typeof value === "object") for (const item of Object.values(value)) allStrings(item, out);
  return out;
}

/**
 * The words of a subject, as an entry or comment shows them. For an entry: the caption, the
 * payload's words (payloadTexts), and every other string in the payload (names under colour or
 * style keys, short or letterless values), joined into one more text, since a view may show any
 * of them. Colours and ids are left out.
 */
export function subjectTexts(subject: CheckSubject): string[] {
  if ("body" in subject) return [subject.body];
  const words = payloadTexts(subject.payload);
  const seen = new Set(words.map((t) => t.trim()));
  const rest = [...new Set(allStrings(subject.payload).map((t) => t.trim()))]
    .filter((t) => t !== "" && !seen.has(t) && !HEX.test(t) && !UUID.test(t));
  return [subject.caption ?? "", ...words, ...(rest.length > 0 ? [rest.join(" · ")] : [])];
}

/** At most this many pieces per check, each short enough that the moderator reads all of it. */
export const CHECK_PIECES = 12;
export const CHECK_PIECE_CHARS = 300;

/**
 * The texts the server checks for a subject: placeholders neutralised, trimmed, without repeats,
 * and cut at spaces into pieces of at most CHECK_PIECE_CHARS characters. null when there are
 * more than CHECK_PIECES pieces: too much to check in one call, so nothing is passed.
 */
export function checkPieces(texts: string[]): string[] | null {
  const pieces: string[] = [];
  for (const text of new Set(texts.map((t) => neutral(t).trim()).filter((t) => t !== ""))) {
    let rest = text;
    while (rest !== "") {
      const chars = Array.from(rest);
      let piece = rest;
      if (chars.length > CHECK_PIECE_CHARS) {
        const head = chars.slice(0, CHECK_PIECE_CHARS).join("");
        const space = head.search(/\s\S*$/u); // the last space in the window, if any
        piece = space > 0 ? head.slice(0, space) : head;
      }
      rest = rest.slice(piece.length).trimStart();
      piece = piece.trim();
      if (piece !== "" && !pieces.includes(piece)) pieces.push(piece);
    }
  }
  return pieces.length > CHECK_PIECES ? null : pieces;
}

export async function precheck(kind: PrecheckKind, texts: string[], subject?: CheckSubject): Promise<PrecheckResult> {
  const clean = [...new Set(texts.map((t) => neutral(t).trim()).filter((t) => t !== ""))].slice(0, 12).map((t) => t.slice(0, 2_000));
  // An entry or comment always asks the server, even with no words: the pass is recorded there.
  if (clean.length === 0 && !subject) return { verdict: "ok", category: null };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch("/api/ai/moderate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(subject ? { kind, texts: clean, subject } : { kind, texts: clean }),
      signal: controller.signal,
    });
    if (response.status === 429) return { verdict: "busy", category: null };
    if (!response.ok) return { verdict: "unchecked", category: null };
    const data = (await response.json()) as { verdict?: unknown; category?: unknown };
    if (data.verdict === "busy") return { verdict: "busy", category: null };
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
