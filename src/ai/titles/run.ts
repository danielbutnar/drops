import "server-only";

import { createHash } from "node:crypto";
import { aiEnabled, callClaude } from "@/ai/client";
import { MAX_TOKENS, MODELS } from "@/ai/pricing";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { recommendTitles, type TitleIdea, type TitlesAiCall, type TitlesResult, type TitlesStart } from "./recommend";
import { completedIdeas, parseTitles, type ModelIdea, type TitleMode } from "./prompt";
import type { Catalogue, CatalogueTitle } from "./style";

/**
 * Server side of "Name the song" (POST /api/ai/titles): loads the artist's catalogue and the
 * titles already posted, then asks Claude through the spend guard (src/ai/client.ts) or, when
 * the AI is off, lets the labelled rules answer.
 *
 * Sonnet 5.5, streamed. Measured on the INNA and Irina Rimes Drops (13 Dec): Sonnet's first idea
 * lands in 1.1–1.9 s and all eight in 4.8–5.4 s; Haiku 5.5 is no faster to the first idea
 * (1.3–2.6 s, 3.8–4.9 s in all) and clearly worse: three-word padding ("Moonlit Shoreline Bar"),
 * Title Case Romanian ("Cu O Stație"), a why citing one title twice. Five ideas cost about a cent.
 */
const MODEL = MODELS.sonnet;
/** Bump when the prompt or the schema changes: cached answers of the old prompt are not reused. */
const PROMPT_VERSION = 2;

/**
 * The model's ideas for the same Drop, mode and draft are kept (ai_titles_cache, 6 hours, and in
 * memory per instance) and replayed through the same checks, so a second fan or a mode switch
 * gets the real answer at once and spends no AI call; titles posted since then are still
 * filtered out. "New ideas" (ideas to avoid) always asks the model. Only real answers are kept.
 */
const TTL_MS = 6 * 3600_000;
const memory = new Map<string, { at: number; ideas: ModelIdea[]; model: string }>();
type Table = {
  select: (columns: string) => { eq: (column: string, value: string) => { maybeSingle: () => PromiseLike<{ data: { result: { ideas?: ModelIdea[] }; model: string; created_at: string } | null; error: unknown }> } };
  upsert: (rows: Record<string, unknown> | Record<string, unknown>[], options: { onConflict: string; ignoreDuplicates?: boolean }) => PromiseLike<{ error: { message: string } | null }>;
  delete: () => { lt: (column: string, value: string) => PromiseLike<{ error: unknown }> };
};
const table = (name: string) => (getSupabaseAdmin() as unknown as { from: (table: string) => Table }).from(name);

export function titlesCacheKey(drop: { id: string; title: string; brief: string; config: Record<string, unknown> }, mode: TitleMode, draft: string): string {
  return createHash("sha256").update(JSON.stringify([PROMPT_VERSION, MODEL, drop.id, mode, titleKey(draft), drop.title, drop.brief, drop.config])).digest("hex");
}

/** The same normalisation as app_private.title_key in SQL. */
export const titleKey = (title: string) => title.trim().replace(/\s+/g, " ").toLowerCase();

async function cachedIdeas(key: string): Promise<{ ideas: ModelIdea[]; model: string } | null> {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;
  try {
    const { data, error } = await table("ai_titles_cache").select("result, model, created_at").eq("key", key).maybeSingle();
    if (error || !data || Date.now() - Date.parse(data.created_at) > TTL_MS) return null;
    const ideas = parseTitles(data.result);
    if (!ideas || ideas.length === 0) return null;
    const found = { at: Date.now(), ideas, model: data.model };
    memory.set(key, found);
    return found;
  } catch {
    return null;
  }
}

async function rememberIdeas(key: string, dropId: string, mode: TitleMode, ideas: ModelIdea[], model: string): Promise<void> {
  memory.set(key, { at: Date.now(), ideas, model });
  if (memory.size > 200) for (const [k, v] of memory) if (Date.now() - v.at > TTL_MS || memory.size > 200) memory.delete(k);
  try {
    const { error } = await table("ai_titles_cache").upsert({ key, drop_id: dropId, mode, model, result: { ideas }, created_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) console.error("ai_titles_cache upsert failed", error.message);
  } catch {
    // Served anyway; only the next instance misses it.
  }
}

/** The AI ideas this fan was shown on this Drop: posting one makes the entry AI-assisted (SQL trigger). */
async function recordServed(userId: string, dropId: string, ideas: TitleIdea[]): Promise<void> {
  const rows = ideas.filter((i) => i.source === "ai").map((i) => ({ user_id: userId, drop_id: dropId, title_key: titleKey(i.title).slice(0, 120) }));
  if (rows.length === 0) return;
  try {
    const { error } = await table("ai_ideas_served").upsert(rows, { onConflict: "user_id,drop_id,title_key" });
    if (error) console.error("ai_ideas_served upsert failed", error.message);
    if (Math.random() < 0.05) await table("ai_ideas_served").delete().lt("created_at", new Date(Date.now() - 24 * 3600_000).toISOString());
  } catch {
    // The client still tags the entry when Try was used.
  }
}

function titlesOf(raw: unknown): CatalogueTitle[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const t = item as Record<string, unknown>;
    if (typeof t.title !== "string" || t.title.trim() === "") return [];
    return [{ title: t.title.trim(), year: typeof t.year === "number" ? t.year : null, role: typeof t.role === "string" ? t.role : "lead" }];
  });
}

/** The Drop owner's catalogue (the artist behind the Drop), or null. */
async function loadCatalogue(ownerId: string, fallbackName: string): Promise<Catalogue | null> {
  const admin = getSupabaseAdmin();
  const [{ data: row }, { data: owner }] = await Promise.all([
    admin.from("artist_catalogue").select("titles, source_url, source_name, checked_on").eq("artist_id", ownerId).maybeSingle(),
    admin.from("profiles").select("display_name").eq("id", ownerId).maybeSingle(),
  ]);
  if (!row) return null;
  return {
    artistId: ownerId,
    artist: fallbackName || owner?.display_name || "the artist",
    titles: titlesOf(row.titles),
    sourceUrl: row.source_url,
    sourceName: row.source_name,
    checkedOn: row.checked_on,
  };
}

/** Every catalogue artist's released titles (8 small rows), kept for 10 minutes per server. */
let everyTitle: { at: number; rows: { artist_id: string; titles: string[] }[] } | null = null;
async function catalogueTitles(): Promise<{ artist_id: string; titles: string[] }[]> {
  if (everyTitle && Date.now() - everyTitle.at < 600_000) return everyTitle.rows;
  const { data } = await getSupabaseAdmin().from("artist_catalogue").select("artist_id, titles");
  const rows = (data ?? []).map((row) => ({ artist_id: row.artist_id as string, titles: titlesOf(row.titles).map((t) => t.title) }));
  everyTitle = { at: Date.now(), rows };
  return rows;
}

async function postedTitles(dropId: string): Promise<string[]> {
  const { data } = await getSupabaseAdmin()
    .from("entries")
    .select("payload")
    .eq("drop_id", dropId)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(40);
  return (data ?? []).flatMap((row) => {
    const title = (row.payload as { title?: unknown } | null)?.title;
    return typeof title === "string" && title.trim() !== "" ? [title.trim()] : [];
  });
}

export async function runTitles(input: {
  userId: string;
  drop: { id: string; owner_id: string; title: string; brief: string; config: Record<string, unknown> };
  mode: TitleMode;
  draft: string;
  /** Ideas already shown to the fan ("New ideas"). */
  avoid?: string[];
  onStart?: (start: TitlesStart) => void;
  onIdea?: (idea: TitleIdea) => void;
}): Promise<TitlesResult> {
  const artistName = typeof input.drop.config.artist === "string" ? input.drop.config.artist.trim() : "";
  const [catalogue, posted, every] = await Promise.all([
    loadCatalogue(input.drop.owner_id, artistName),
    postedTitles(input.drop.id),
    catalogueTitles().catch(() => []),
  ]);

  const avoid = (input.avoid ?? []).filter((t) => t.trim() !== "");
  const key = titlesCacheKey(input.drop, input.mode, input.draft);
  const ai: TitlesAiCall | null = aiEnabled()
    ? async (request) => {
      // A kept answer replays through the same checks, at once.
      const kept = avoid.length === 0 ? await cachedIdeas(key) : null;
      if (kept) {
        request.onIdeas?.(kept.ideas);
        return { ok: true, data: kept.ideas, model: kept.model };
      }
      const result = await callClaude({
        feature: "titles",
        model: MODEL,
        userId: input.userId,
        system: request.system,
        prompt: request.prompt,
        maxTokens: MAX_TOKENS.titles,
        schema: request.schema,
        parse: request.parse,
        timeoutMs: 30_000,
        onText: request.onIdeas
          ? (text) => {
            const ideas = parseTitles({ ideas: completedIdeas(text) });
            if (ideas) request.onIdeas?.(ideas);
          }
          : undefined,
      });
      if (!result.ok) return { ok: false, reason: result.reason };
      if (avoid.length === 0 && result.data.length >= 5) await rememberIdeas(key, input.drop.id, input.mode, result.data, result.model);
      return { ok: true, data: result.data, model: result.model };
    }
    : null;

  const answer = await recommendTitles({
    mode: input.mode,
    drop: { title: input.drop.title, brief: input.drop.brief, config: input.drop.config },
    catalogue,
    draft: input.draft,
    posted,
    avoid: input.avoid,
    otherTitles: every.filter((row) => row.artist_id !== input.drop.owner_id).flatMap((row) => row.titles),
    ai,
    onStart: input.onStart,
    onIdea: input.onIdea,
  });
  await recordServed(input.userId, input.drop.id, answer.ideas);
  return answer;
}
