/**
 * The 9:16 story card (1080x1920): what a fan posts to Instagram Stories, TikTok or WhatsApp
 * Status. Server only. Real data only; no photos at all (an artist's picture never appears:
 * the card is the Drop's art and a drawn initial). A QR and the host lead back to the page.
 * Safe zones: nothing important in the top 200 px or the bottom 260 px (the apps draw over them).
 */
import { ImageResponse } from "next/og";
import qrcode from "qrcode-generator";
import { Stamp, artOf, clip, compact, displayFont, labelOf, ogClient, payloadText } from "@/components/social/og";
import { SITE_URL } from "@/lib/env";
import { requestOrigin } from "@/lib/server/origin";
import { PALETTE, TYPE_ART, type Art } from "@/lib/palette";

export const STORY_SIZE = { width: 1080, height: 1920 };

const { paper: PAPER, ink: INK, win: WIN, winInk: WIN_INK } = PALETTE;

export type StoryCard = {
  art: Art;
  label: string;
  kicker: string;
  headline: string;
  credit: string;
  stats: string[];
  madeReal?: boolean;
  initial?: string;
  /** Where the QR points (absolute, with utm). */
  url: string;
  cta: string;
};

function qrDataUri(url: string): string {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path d="${d}" fill="#0B0B0D"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export async function renderStory(card: StoryCard): Promise<ImageResponse> {
  const headline = clip(card.headline, 80);
  const host = card.url.replace(/^https?:\/\//, "").split("/")[0];
  const words = `${card.label}${card.kicker}${headline}${card.credit}${card.stats.join("")}${card.cta}${host}DROPSMADEREALSCANTOJOIN`;
  const font = await displayFont(words);
  const family = font ? "Big Shoulders" : undefined;
  const len = headline.length;
  const fontSize = len > 56 ? 112 : len > 34 ? 144 : len > 18 ? 184 : 232;
  const qr = qrDataUri(card.url);
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", fontFamily: family, color: INK, background: `radial-gradient(circle at 25% 15%, ${card.art.glow} 0%, transparent 52%), linear-gradient(165deg, ${card.art.a} 0%, ${card.art.b} 100%)` }}>
        <div style={{ display: "flex", position: "absolute", left: 0, right: 0, bottom: 0, height: 1000, background: `linear-gradient(180deg, transparent 0%, rgba(5,5,7,0.78) 55%, ${PAPER} 100%)` }} />
        {card.madeReal ? <div style={{ display: "flex", position: "absolute", right: 56, top: 250 }}><Stamp size={300} /></div> : null}
        <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: 72, right: 72, top: 220, bottom: 270, justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap", maxWidth: card.madeReal ? 640 : 936 }}>
            <div style={{ display: "flex", background: INK, color: PAPER, padding: "8px 20px", borderRadius: 8, fontSize: 48, letterSpacing: 1 }}>{card.label.toUpperCase()}</div>
            <div style={{ display: "flex", fontSize: 42, letterSpacing: 2 }}>{card.kicker.toUpperCase()}</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 30 }}>
            {card.initial ? (
              <div style={{ display: "flex", width: 168, height: 168, borderRadius: 168, background: `linear-gradient(160deg, ${card.art.glow}, ${card.art.b})`, border: `6px solid ${card.madeReal ? WIN : INK}`, alignItems: "center", justifyContent: "center", fontSize: 92 }}>{card.initial}</div>
            ) : null}
            <div style={{ display: "flex", fontSize, lineHeight: 0.9, textTransform: "uppercase", letterSpacing: -2, maxWidth: 936 }}>{headline}</div>
            <div style={{ display: "flex", fontSize: 46, lineHeight: 1.1, maxWidth: 936 }}>{card.credit}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              {card.stats.map((s, i) => (
                <div key={s} style={{ display: "flex", padding: "10px 26px", borderRadius: 999, fontSize: 38, background: i === 0 && card.madeReal ? WIN : "rgba(14,14,19,0.72)", color: i === 0 && card.madeReal ? WIN_INK : INK, border: `3px solid ${i === 0 && card.madeReal ? WIN : "rgba(246,246,241,0.2)"}` }}>{s}</div>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 36, padding: 28, borderRadius: 36, background: "rgba(14,14,19,0.86)", border: "3px solid rgba(246,246,241,0.18)" }}>
            <div style={{ display: "flex", padding: 16, borderRadius: 24, background: "#FFFFFF" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} width={236} height={236} alt="" />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
              <div style={{ display: "flex", fontSize: 76, lineHeight: 0.92, textTransform: "uppercase" }}>{card.cta}</div>
              <div style={{ display: "flex", fontSize: 40, opacity: 0.85 }}>{host}</div>
              <div style={{ display: "flex", fontSize: 54, letterSpacing: 3, color: card.madeReal ? WIN : INK }}>DROPS</div>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...STORY_SIZE,
      fonts: font ? [{ name: "Big Shoulders", data: font, weight: 900, style: "normal" }] : undefined,
      headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" },
    },
  );
}

export function storyFallback(): Promise<ImageResponse> {
  return renderStory({
    art: TYPE_ART.song_title, label: "Drops", kicker: "Fans make it real", headline: "Vote. Remix. Make it real.",
    credit: "Artists open a Drop, fans create, the winner becomes real.", stats: [], url: `${SITE_URL || "https://drops-black.vercel.app"}/?utm_source=share&utm_medium=story_card`, cta: "Join the Drop",
  });
}

const UUID = /^[0-9a-f-]{36}$/i;
const siteOrigin = (request: Request) => requestOrigin(request);
const qrUrl = (origin: string, path: string) => `${origin}${path}?utm_source=share&utm_medium=story_card`;

type OwnerRow = { handle: string; display_name: string; demo_note: string | null } | null;

export async function dropStory(request: Request, id: string): Promise<ImageResponse> {
  const supabase = ogClient();
  if (!supabase || !UUID.test(id)) return storyFallback();
  const { data } = await supabase.from("drops")
    .select("title, type, status, participants_count, entries_count, winner_entry_id, owner:profiles!drops_owner_id_fkey(handle, display_name, demo_note)")
    .eq("id", id).neq("status", "draft").maybeSingle();
  const drop = data as unknown as { title: string; type: string; status: string; participants_count: number; entries_count: number; winner_entry_id: string | null; owner: OwnerRow } | null;
  if (!drop) return storyFallback();
  const url = qrUrl(siteOrigin(request), `/d/${id}`);
  const madeReal = drop.status === "made_real";
  let headline = drop.title;
  let credit = drop.status === "live" ? "Fans create it. Fans vote it. The winner becomes real." : `By ${drop.owner?.display_name ?? "an artist"} and the fans`;
  if (madeReal && drop.winner_entry_id) {
    const { data: win } = await supabase.from("entries")
      .select("payload, author:profiles!entries_author_id_fkey(handle)").eq("id", drop.winner_entry_id).eq("status", "published").maybeSingle();
    const w = win as unknown as { payload: unknown; author: { handle: string } | null } | null;
    const text = w ? payloadText(w.payload) : null;
    if (text) {
      headline = text;
      credit = `${w?.author ? `by @${w.author.handle} · ` : ""}the winner of ${drop.title}`;
    }
  }
  const state = madeReal ? "Made real" : drop.status === "live" ? "Live now" : drop.status === "finalists" ? "Final vote" : "Closed";
  return renderStory({
    art: artOf(drop.type, drop.owner?.handle),
    label: labelOf(drop.type),
    kicker: `${drop.owner?.display_name ?? "Drops"}${drop.owner?.demo_note ? " · demo concept" : ""}`,
    headline, credit, madeReal, url,
    stats: [state, `${compact(drop.participants_count)} fans in`, `${compact(drop.entries_count)} entries`],
    cta: madeReal ? "See who made it" : drop.status === "live" ? "Join the Drop" : "See the Drop",
  });
}

export async function entryStory(request: Request, id: string): Promise<ImageResponse> {
  const supabase = ogClient();
  if (!supabase || !UUID.test(id)) return storyFallback();
  const { data } = await supabase.from("entries")
    .select("id, payload, votes_count, generation, author:profiles!entries_author_id_fkey(handle, display_name), drop:drops!entries_drop_id_fkey(title, type, status, winner_entry_id, participants_count, owner:profiles!drops_owner_id_fkey(handle, display_name, demo_note))")
    .eq("id", id).eq("status", "published").maybeSingle();
  const row = data as unknown as {
    id: string; payload: unknown; votes_count: number; generation: number;
    author: { handle: string; display_name: string } | null;
    drop: { title: string; type: string; status: string; winner_entry_id: string | null; participants_count: number; owner: OwnerRow } | null;
  } | null;
  if (!row?.drop || !row.author) return storyFallback();
  const { drop } = row;
  const madeReal = drop.status === "made_real" && drop.winner_entry_id === row.id;
  return renderStory({
    art: artOf(drop.type, drop.owner?.handle),
    label: labelOf(drop.type),
    kicker: `${drop.owner?.display_name ?? "Drops"}${drop.owner?.demo_note ? " · demo concept" : ""}`,
    headline: payloadText(row.payload) ?? drop.title,
    credit: `by @${row.author.handle}${row.generation > 0 ? " · a remix" : ""} · in ${drop.title}`,
    stats: [madeReal ? "Made real" : `${compact(row.votes_count)} votes`, `${compact(drop.participants_count)} fans in`],
    madeReal, url: qrUrl(siteOrigin(request), `/e/${id}`), cta: madeReal ? "See who made it" : "Vote for it",
  });
}

export async function profileStory(request: Request, handle: string): Promise<ImageResponse> {
  const supabase = ogClient();
  if (!supabase || !/^[a-z0-9_.-]{2,40}$/i.test(handle) || handle === "me") return storyFallback();
  const { data: profile } = await supabase.from("profiles")
    .select("id, handle, display_name, kind, followers_count, demo_note").eq("handle", handle.toLowerCase()).maybeSingle();
  if (!profile) return storyFallback();
  const { data: made } = await supabase.from("drop_participants")
    .select("drop_id, drop:drops!drop_participants_drop_id_fkey!inner(status)").eq("user_id", profile.id).eq("drop.status", "made_real");
  const n = made?.length ?? 0;
  return renderStory({
    art: artOf("song_title", profile.handle),
    label: profile.kind === "fan" ? "Fan" : profile.kind,
    kicker: `@${profile.handle}${profile.demo_note ? " · demo concept" : ""}`,
    headline: profile.display_name,
    credit: n > 0 ? `Helped make ${n} ${n === 1 ? "thing" : "things"} real` : "On Drops: fans make it real",
    stats: [`${n} made real`, `${compact(profile.followers_count)} followers`],
    initial: profile.display_name.trim().charAt(0).toUpperCase() || "D",
    url: qrUrl(siteOrigin(request), `/u/${profile.handle}`), cta: "Follow on Drops",
  });
}
