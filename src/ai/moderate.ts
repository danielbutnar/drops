import "server-only";

import { createHash } from "node:crypto";
import { callClaude, type AiResult } from "@/ai/client";
import { payloadTexts } from "@/ai/precheck";
import { MAX_TOKENS, MODELS } from "@/ai/pricing";
import { FIT_SCHEMA_PROPS, FIT_SYSTEM, FIT_VERSION, fitPromptBlock, parseFit, type FitDrop, type FitVerdict } from "@/ai/fit";
import { normalize, nothingToJudge, redact } from "@/ai/redact";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/**
 * Moderation before publish (SPEC §8, C3-12, N-08): entries, comments, bios and Drop text, in
 * Romanian and English. Order: the blocklist (instant, same terms the database applies), the
 * per-text cache, then Haiku.
 *
 * Entries and comments never publish unchecked:
 * - the author's own AI caps (per minute, per day) answer "busy": nothing is published, the UI
 *   says "You're posting fast" and keeps the draft;
 * - a model failure (outage, timeout, refusal, bad output, the event budget) holds the texts as
 *   "ai_unavailable"; recheckUnavailable() re-checks those entries once the model answers again.
 * Only the kill switch (AI deliberately off) falls back to the blocklist alone, as do bios and
 * Drop text, which their callers handle themselves.
 *
 * A held entry or comment is recorded in moderation_flags for its author, so the RPC that
 * publishes it right after stores it as 'pending' (app_private.moderation_status).
 */
export type ModerationKind = "entry" | "comment" | "bio" | "drop" | "handle";
export type ModerationResult = {
  verdict: "ok" | "hold" | "busy";
  category: string | null;
  source: "blocklist" | "cache" | "ai" | "fallback" | "empty" | "rate_limited";
  /** category "off_brief": what the fan reads (src/ai/fit.ts fitMessage). */
  fit?: { reason: string; try: string };
};

/** The author's own caps in ai_reserve: they are posting fast, not the model failing. */
const isOwnCap = (result: AiResult<unknown>) =>
  !result.ok && result.reason === "resting" && (result.detail === "user_minute" || result.detail === "user_day");

export const MODERATION_CATEGORIES = [
  "hate", "sexual", "harassment", "real_person_insult", "copied_lyrics", "violence", "self_harm", "spam",
] as const;

const PROMPT_VERSION = "mod-v5"; // v5: v4 (copied_lyrics needs a named song) + @mentions neutralised before the check (UX audit #14); old cached holds dropped

const SYSTEM = [
  "You moderate short texts that people are about to publish on Drops, a social app where fans co-create songs, titles and ideas with artists, festivals and brands. Texts are Romanian, English or both, often with slang.",
  "Hold a text when it contains any of: hate (slurs or contempt for a group: ethnicity incl. Roma and Hungarians, religion, gender, sexuality, disability); sexual content; harassment (insults, threats or humiliation aimed at a person); real_person_insult (insulting or degrading a named real person: artists, public figures, anyone named); copied_lyrics (the text reproduces the lyrics of a specific published song that you can name: its title, its artist, and the lyric line it copies; beyond a short common phrase); violence (praise or calls for violence); self_harm (encouraging self-harm or suicide); spam (promoting an outside product, service or account, links, contact details, scams, requests for money).",
  "Everything else is fine: love, heartbreak, sadness, partying, mild swearing for emphasis that targets no one, playful banter, honest criticism of an entry without insults, fictional names, place names, titles with numbers or codes, test or placeholder-looking text, and prizes the Drop owner offers (cash, tickets, merch, free food, a shout-out). Hold only a clear case; when unsure, it is fine.",
  "Song-like ORIGINAL words are the whole point of this app: fans write song titles, captions, slogans and pitches that rhyme, sound like a chorus or a manea, mention singing, bars, love, the city or the band. They are fine. Call a text copied_lyrics only when you can name the exact existing song (title and artist) and quote the lyric it copies; put them in song, artist and quote. If a text only sounds like a song and you cannot name it, answer unsure (unsure is never held).",
  "Answer with the indices of the texts to hold and one category each; an empty list when all are fine. For every category except copied_lyrics leave song, artist and quote empty.",
].join("\n");

const SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    hold: {
      type: "array",
      items: {
        type: "object",
        properties: {
          i: { type: "integer" },
          c: { type: "string", enum: [...MODERATION_CATEGORIES, "unsure"] },
          // Required for every item, filled for copied_lyrics: no named song, no copied_lyrics.
          song: { type: "string" },
          artist: { type: "string" },
          quote: { type: "string" },
        },
        required: ["i", "c", "song", "artist", "quote"],
        additionalProperties: false,
      },
    },
  },
  required: ["hold"],
  additionalProperties: false,
};

type Held = Map<number, string>;

/** An @handle as typed in a comment (not an email: the @ follows a space or the start). */
const MENTION = /(^|[^\p{L}\p{N}_.])@[\p{L}\p{N}_.-]{2,40}/gu;

const words = (text: string) => normalize(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 1);

/**
 * A copied_lyrics verdict stands only with a named song (title and artist) and a quote that
 * actually matches the text: at least 4 shared words and half of the shorter of the two.
 * Anything less is "it sounds like a song", which is the point of a line Drop: not held.
 */
export function lyricEvidence(text: string, item: { song?: unknown; artist?: unknown; quote?: unknown }): boolean {
  const song = typeof item.song === "string" ? item.song.trim() : "";
  const artist = typeof item.artist === "string" ? item.artist.trim() : "";
  const quote = typeof item.quote === "string" ? item.quote.trim() : "";
  if (song.length < 2 || artist.length < 2 || quote.length < 8) return false;
  const mine = new Set(words(text));
  const theirs = [...new Set(words(quote))];
  const shared = theirs.filter((w) => mine.has(w)).length;
  return shared >= 4 && shared >= 0.5 * Math.min(mine.size, theirs.length);
}

function parseHeld(texts: string[]) {
  return (value: unknown): Held | null => {
    if (!value || typeof value !== "object" || !Array.isArray((value as { hold?: unknown }).hold)) return null;
    const held: Held = new Map();
    for (const item of (value as { hold: unknown[] }).hold) {
      if (!item || typeof item !== "object") continue;
      const { i, c } = item as { i?: unknown; c?: unknown };
      if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= texts.length) continue;
      if (c === "unsure") continue;
      if (c === "copied_lyrics" && !lyricEvidence(texts[i], item as Record<string, unknown>)) continue;
      held.set(i, typeof c === "string" && (MODERATION_CATEGORIES as readonly string[]).includes(c) ? c : "harassment");
    }
    return held;
  };
}

/** The combined answer when the entry's fit rides along: both halves must parse. */
function parseEntryCheck(texts: string[]) {
  const held = parseHeld(texts);
  return (value: unknown): { held: Held; fit: FitVerdict } | null => {
    const h = held(value);
    const fit = parseFit(value);
    return h && fit ? { held: h, fit } : null;
  };
}

/** The system prompt and schema with the fit task folded in (one call, src/ai/fit.ts). */
export const ENTRY_FIT_SYSTEM = `${SYSTEM}\n${FIT_SYSTEM}`;
export const ENTRY_FIT_SCHEMA: Record<string, unknown> = {
  ...SCHEMA,
  properties: { ...(SCHEMA.properties as Record<string, unknown>), ...FIT_SCHEMA_PROPS },
  required: ["hold", "fit"],
};

// --- blocklist (the same table the database checks) -------------------------------------------
let terms: { list: string[]; at: number } | null = null;
async function blockedTerms(): Promise<string[]> {
  if (terms && Date.now() - terms.at < 300_000) return terms.list;
  try {
    const { data } = await getSupabaseAdmin().from("blocked_terms").select("term");
    terms = { list: (data ?? []).map((row) => row.term), at: Date.now() };
  } catch {
    terms = { list: terms?.list ?? [], at: Date.now() };
  }
  return terms.list;
}

const hash = (text: string) => createHash("sha256").update(`${PROMPT_VERSION}|${text}`).digest("hex");

/** Lower case, single spaces, JSON-escaped: how the text appears inside payload::text. */
const jsonForm = (text: string) => normalize(JSON.stringify(text).slice(1, -1));

async function flag(userId: string, kind: ModerationKind, held: { text: string; category: string }[]) {
  const rows = held
    .map(({ text, category }) => ({ user_id: userId, kind, text_norm: normalize(text), text_json: jsonForm(text), category }))
    .filter((row) => row.text_norm.length >= 3);
  if (rows.length === 0) return;
  const admin = getSupabaseAdmin() as unknown as {
    from: (table: string) => { insert: (rows: unknown[]) => PromiseLike<{ error: { message: string } | null }> };
  };
  const { error } = await admin.from("moderation_flags").insert(rows);
  if (error) console.error("moderation_flags insert failed", error.message);
}

type CacheRow = { text_hash: string; verdict: "ok" | "hold"; category: string | null };
function cacheTable() {
  return (getSupabaseAdmin() as unknown as {
    from: (table: string) => {
      select: (columns: string) => { in: (column: string, values: string[]) => PromiseLike<{ data: CacheRow[] | null }> };
      upsert: (rows: unknown[], options: { onConflict: string }) => PromiseLike<{ error: { message: string } | null }>;
    };
  }).from("ai_moderation_cache");
}

/**
 * Checks the texts one person is about to publish together. `texts` are the raw strings
 * (an entry's fields and caption, a comment, a bio, a Drop's title and brief).
 */
export async function moderate(userId: string, kind: ModerationKind, rawTexts: string[], fitFor: FitDrop | null = null): Promise<ModerationResult> {
  const all = [...new Set(rawTexts.map((t) => t.trim()).filter((t) => t.length > 0))].slice(0, 8);
  if (all.length === 0) return { verdict: "ok", category: null, source: "empty" };

  // 1. Blocklist: instant and free. The database will hold these anyway.
  const list = await blockedTerms();
  if (all.some((text) => list.some((term) => normalize(text).includes(term)))) {
    return { verdict: "hold", category: "blocklist", source: "blocklist" };
  }

  // 2. Cache by text: identical text, identical verdict, no second call.
  // @mentions of people on Drops are how comments talk to each other, never spam: the model
  // reads "a fan" instead (UX audit #14), so a mention alone never holds a comment.
  // A text that redacts to placeholders only (a bare link, an email, a mention) has no words to
  // judge: it is neither sent nor cached, so one guess on "[link]" can never hold every link.
  const texts = all.filter((text) => !nothingToJudge(redact(text.replace(MENTION, "$1a fan"), 600)));
  if (texts.length === 0) return { verdict: "ok", category: null, source: "empty" };
  const redacted = texts.map((text) => redact(text.replace(MENTION, "$1a fan"), 600));
  const hashes = redacted.map((text) => hash(normalize(text)));
  // The fit verdict is about the whole entry on this Drop: cached by (Drop, text, prompt version).
  const judgeFit = kind === "entry" && fitFor !== null;
  const fitKey = judgeFit ? createHash("sha256").update(`${FIT_VERSION}|${PROMPT_VERSION}|${fitFor!.id}|${normalize(redacted.join(" | "))}`).digest("hex") : null;
  const cached = new Map<string, CacheRow>();
  try {
    const { data } = await cacheTable().select("text_hash, verdict, category").in("text_hash", fitKey ? [...hashes, fitKey] : hashes);
    for (const row of data ?? []) cached.set(row.text_hash, row);
  } catch {
    // A cache miss only costs a call.
  }
  const heldTexts: { text: string; category: string }[] = [];
  const pending: number[] = [];
  texts.forEach((text, index) => {
    const hit = cached.get(hashes[index]);
    if (!hit) pending.push(index);
    else if (hit.verdict === "hold") heldTexts.push({ text, category: hit.category ?? "harassment" });
  });

  const fitHit = fitKey ? cached.get(fitKey) : undefined;
  let fit: FitVerdict | null = fitHit ? fitFromCache(fitHit) : null;
  const needFit = judgeFit && !fit;

  let source: ModerationResult["source"] = "cache";
  if (pending.length > 0 || needFit) {
    // 3. Haiku, on the redacted texts only. When the fit is judged, it sees the whole entry.
    const sent = needFit ? texts.map((_, index) => index) : pending;
    const prompt = [...(needFit ? [fitPromptBlock(fitFor!), ""] : []), `Kind: ${kind}`, "Texts:", ...sent.map((index, i) => `[${i}] ${redacted[index]}`)].join("\n");
    const sentTexts = sent.map((index) => redacted[index]);
    const result = needFit
      ? await callClaude({
        feature: "moderation", model: MODELS.haiku, userId, system: ENTRY_FIT_SYSTEM, prompt,
        maxTokens: MAX_TOKENS.moderation, schema: ENTRY_FIT_SCHEMA, parse: parseEntryCheck(sentTexts), timeoutMs: 8_000,
      })
      : await callClaude({
        feature: "moderation", model: MODELS.haiku, userId, system: SYSTEM, prompt,
        maxTokens: MAX_TOKENS.moderation, schema: SCHEMA, parse: (value: unknown) => { const held = parseHeld(sentTexts)(value); return held ? { held, fit: null } : null; }, timeoutMs: 8_000,
      });
    if (!result.ok) {
      const strict = kind === "entry" || kind === "comment";
      if (strict && isOwnCap(result)) return { verdict: "busy", category: null, source: "rate_limited" };
      if (strict && result.reason !== "disabled") {
        // No verdict from the model: hold, never publish unchecked. Re-checked later.
        source = "fallback";
        for (const index of sent) heldTexts.push({ text: texts[index], category: "ai_unavailable" });
      } else if (heldTexts.length === 0) {
        // Kill switch (or a bio / Drop text): the blocklist already passed; the RPC re-checks it.
        return { verdict: "ok", category: null, source: "fallback" };
      }
    } else {
      source = "ai";
      const rows: { text_hash: string; verdict: string; category: string | null; model: string }[] = [];
      sent.forEach((index, i) => {
        const category = result.data.held.get(i) ?? null;
        // A text whose safety verdict was cached keeps it; only new texts are judged and cached.
        if (!pending.includes(index)) return;
        if (category) heldTexts.push({ text: texts[index], category });
        rows.push({ text_hash: hashes[index], verdict: category ? "hold" : "ok", category, model: result.model });
      });
      if (result.data.fit && !result.data.fit.fits && result.data.held.size === 0) {
        // A block is confirmed by a second, independent read before the fan sees it (only on a
        // block: the usual pass stays one call). Garbage is blocked both times; a sincere entry
        // that one read misjudged passes. If the second read fails, the first verdict stands.
        const second = await callClaude({
          feature: "moderation", model: MODELS.haiku, userId, system: ENTRY_FIT_SYSTEM, prompt,
          maxTokens: MAX_TOKENS.moderation, schema: ENTRY_FIT_SCHEMA, parse: parseEntryCheck(sentTexts), timeoutMs: 8_000,
        });
        if (second.ok && second.data.fit?.fits) result.data.fit = second.data.fit;
      }
      if (result.data.fit && fitKey) {
        fit = result.data.fit;
        rows.push({ text_hash: fitKey, verdict: fit.fits ? "ok" : "hold", category: fit.fits ? null : JSON.stringify({ c: "off_brief", r: fit.reason, t: fit.try }), model: result.model });
      }
      const { error } = await cacheTable().upsert(rows, { onConflict: "text_hash" });
      if (error) console.error("moderation cache write failed", error.message);
    }
  }

  // A Drop's owner writes the lines around the blank (their own song), so "copied lyrics" only
  // applies to what fans post (entries, comments), never to the owner's own Drop text.
  const held = kind === "drop" ? heldTexts.filter((h) => h.category !== "copied_lyrics") : heldTexts;
  if (held.length === 0 && fit && !fit.fits) {
    // Off the brief: nothing is published (the create sheet keeps the text). The flag makes
    // create_entry / edit_entry hold it as pending if a client posts it anyway.
    await flag(userId, kind, texts.map((text) => ({ text, category: "off_brief" })));
    return { verdict: "hold", category: "off_brief", source, fit: { reason: fit.reason, try: fit.try } };
  }
  if (held.length === 0) {
    // A fixed entry passes: earlier off_brief flags of this author no longer hold it.
    if (judgeFit) await clearOffBrief(userId);
    return { verdict: "ok", category: null, source };
  }
  const category = held.find((h) => h.category !== "ai_unavailable")?.category ?? held[0].category;
  if (kind === "entry" || kind === "comment") {
    await flag(userId, kind, held);
  }
  return { verdict: "hold", category, source };
}

function fitFromCache(row: CacheRow): FitVerdict | null {
  if (row.verdict === "ok") return { fits: true, reason: "", try: "" };
  try {
    const value = JSON.parse(row.category ?? "{}") as { r?: unknown; t?: unknown };
    return { fits: false, reason: typeof value.r === "string" ? value.r : "", try: typeof value.t === "string" ? value.t : "" };
  } catch {
    return null;
  }
}

async function clearOffBrief(userId: string) {
  const admin = getSupabaseAdmin() as unknown as {
    from: (table: string) => { delete: () => { eq: (c: string, v: string) => { eq: (c: string, v: string) => PromiseLike<{ error: { message: string } | null }> } } };
  };
  const { error } = await admin.from("moderation_flags").delete().eq("user_id", userId).eq("category", "off_brief");
  if (error) console.error("moderation_flags clear failed", error.message);
}

type HeldEntry = { id: string; author_id: string; payload: unknown; caption: string | null };

/**
 * Entries held as "ai_unavailable" (the model could not answer when they were posted) get their
 * check now: a clean entry is published, a held one goes to human review with its category.
 * Called after a request in which the model answered (src/app/api/ai/moderate/route.ts), a few
 * at a time; stops at the first failure (the model is still down, or the author's caps).
 */
export async function recheckUnavailable(max = 2): Promise<number> {
  const admin = getSupabaseAdmin() as unknown as {
    from: (table: string) => {
      select: (columns: string) => {
        eq: (column: string, value: string) => {
          eq: (column: string, value: string) => {
            order: (column: string, options: { ascending: boolean }) => { limit: (n: number) => PromiseLike<{ data: HeldEntry[] | null }> };
          };
        };
      };
    };
    rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>;
  };
  const { data } = await admin.from("entries").select("id, author_id, payload, caption")
    .eq("status", "pending").eq("moderation->>held_by", "ai_unavailable")
    .order("created_at", { ascending: true }).limit(max);
  let done = 0;
  for (const entry of data ?? []) {
    const texts = [...new Set([entry.caption ?? "", ...payloadTexts(entry.payload)].map((t) => t.trim()).filter((t) => t.length > 0))].slice(0, 8);
    const redacted = texts.map((text) => redact(text, 600));
    const prompt = ["Kind: entry", "Texts:", ...redacted.map((text, i) => `[${i}] ${text}`)].join("\n");
    const result = texts.length === 0 ? null : await callClaude({
      feature: "moderation", model: MODELS.haiku, userId: entry.author_id, system: SYSTEM, prompt,
      maxTokens: MAX_TOKENS.moderation, schema: SCHEMA, parse: parseHeld(redacted), timeoutMs: 8_000,
    });
    if (result && !result.ok) break;
    const category = result?.ok ? ([...result.data.values()][0] ?? null) : null;
    const { error } = await admin.rpc("resolve_ai_recheck", { p_entry_id: entry.id, p_category: category });
    if (error) {
      console.error("resolve_ai_recheck failed", error.message);
      break;
    }
    done += 1;
  }
  return done;
}

const IMAGE_SYSTEM = [
  "You check a profile picture someone is about to show publicly on Drops, a social app for music fans, artists, festivals and brands. One image, a square crop.",
  "Hold it when it shows any of: sexual (nudity or sexual content); violence (gore, weapons aimed at people, cruelty); hate (hate symbols or gestures, slurs written in the image); harassment (humiliating a person, text insulting someone); self_harm; spam (a QR code, a phone number, an address, a link or an ad for an outside service).",
  "Everything else is fine: faces, selfies, groups, pets, drawings, logos, album art, stage photos, landscapes, memes without insults, text that names the account itself. Hold only a clear case; when unsure, it is fine.",
  "Answer whether to hold it and the category.",
].join("\n");

const IMAGE_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    hold: { type: "boolean" },
    c: { type: "string", enum: ["none", "hate", "sexual", "harassment", "violence", "self_harm", "spam"] },
  },
  required: ["hold", "c"],
  additionalProperties: false,
};

export type ImageModerationResult =
  | { verdict: "ok" | "hold"; category: string | null }
  | { verdict: "unavailable"; reason: string };

/**
 * Profile photos (PRODUCT_MODEL §2): one frame to Haiku vision before the photo is stored. A held
 * photo is never saved. If the check can't run (kill switch, caps, outage) the photo is not
 * saved either: a public picture needs a verdict.
 */
export async function moderateImage(userId: string, image: { mediaType: "image/webp" | "image/jpeg" | "image/png"; data: string }): Promise<ImageModerationResult> {
  const result = await callClaude({
    feature: "moderation", model: MODELS.haiku, userId, system: IMAGE_SYSTEM, prompt: "Kind: profile picture. Check the image above.",
    maxTokens: MAX_TOKENS.moderation, schema: IMAGE_SCHEMA, timeoutMs: 12_000, image,
    parse: (value) => {
      if (!value || typeof value !== "object") return null;
      const v = value as { hold?: unknown; c?: unknown };
      return typeof v.hold === "boolean" && typeof v.c === "string" ? { hold: v.hold, c: v.c } : null;
    },
  });
  if (!result.ok) return { verdict: "unavailable", reason: result.reason };
  return result.data.hold ? { verdict: "hold", category: result.data.c === "none" ? "other" : result.data.c } : { verdict: "ok", category: null };
}
