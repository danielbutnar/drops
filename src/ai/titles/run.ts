import "server-only";

import { aiEnabled, callClaude } from "@/ai/client";
import { MAX_TOKENS, MODELS } from "@/ai/pricing";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { recommendTitles, type TitleIdea, type TitlesAiCall, type TitlesResult, type TitlesStart } from "./recommend";
import { completedIdeas, parseTitles, type TitleMode } from "./prompt";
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

  const ai: TitlesAiCall | null = aiEnabled()
    ? async (request) => {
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
      return result.ok ? { ok: true, data: result.data, model: result.model } : { ok: false, reason: result.reason };
    }
    : null;

  return recommendTitles({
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
}
