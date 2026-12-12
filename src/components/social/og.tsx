/**
 * Share-card images (Open Graph) for /d/[id], /e/[id] and /u/[handle]. Server only: no client
 * modules (the Drop-type registry is client code, so text is read from the payload here).
 * Night look: the Drop's own art gradient, poster type in Big Shoulders, Volt for the made-real stamp.
 */
import { createClient } from "@supabase/supabase-js";
import { ImageResponse } from "next/og";
import type { Database } from "@/lib/database.types";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/env";

export const OG_SIZE = { width: 1200, height: 630 };

const PAPER = "#050507";
const INK = "#F6F6F1";
const VOLT = "#C9FF2F";
const VOLT_INK = "#0B0F00";

type Art = { a: string; b: string; glow: string };
const TYPE_ART: Record<string, Art> = {
  line: { a: "#7A1BFF", b: "#2E6BFF", glow: "#FF2E7E" },
  song_title: { a: "#FF2E7E", b: "#7A1BFF", glow: "#FFE45C" },
  lineup: { a: "#FF7A1F", b: "#FFE45C", glow: "#FF2E7E" },
  choice: { a: "#FF7A1F", b: "#FF2E7E", glow: "#FFE45C" },
  design: { a: "#2EE6D6", b: "#FF2E7E", glow: "#7A1BFF" },
  merch: { a: "#FFE45C", b: "#FF7A1F", glow: "#FF2E7E" },
  video_moment: { a: "#2E6BFF", b: "#2EE6D6", glow: "#FF2E7E" },
};
const OWNER_ART: Record<string, Art> = {
  beachplease: { a: "#2A0B5E", b: "#FF2E7E", glow: "#FFB224" },
  nibiru: { a: "#140B2E", b: "#5A1E8C", glow: "#FF5FB4" },
};
const LABELS: Record<string, string> = {
  line: "Write the line", song_title: "Name the song", lineup: "Book the lineup", choice: "Call the shot",
  design: "Design it", merch: "Wear it", video_moment: "Shape the video",
};
const TEXT_KEYS = ["title", "line", "text", "option_label", "option", "pick", "name", "artist"];

export function artOf(type: string, ownerHandle?: string | null): Art {
  return (ownerHandle ? OWNER_ART[ownerHandle] : undefined) ?? TYPE_ART[type] ?? TYPE_ART.line;
}

export function labelOf(type: string): string {
  return LABELS[type] ?? "Drop";
}

export function payloadText(payload: unknown): string | null {
  if (payload === null || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  for (const key of TEXT_KEYS) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return null;
}

export function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** A read-only anon client: share cards show public rows only (RLS applies). */
export function ogClient() {
  if (!isSupabaseConfigured) return null;
  return createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

/**
 * Big Shoulders 900 from Google Fonts, subset to the characters on the card (only the set of
 * characters is sent, never the text). Falls back to the built-in font if the fetch fails.
 */
async function displayFont(text: string): Promise<ArrayBuffer | null> {
  try {
    const chars = [...new Set(text.toUpperCase() + text)].sort().join("");
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Big+Shoulders:wght@900&text=${encodeURIComponent(chars)}`, { signal: AbortSignal.timeout(2500) })).text();
    const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype|woff)'\)/)?.[1];
    if (!url) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

function Stamp({ size }: { size: number }) {
  return (
    <div style={{ display: "flex", width: size, height: size, borderRadius: size, background: PAPER, alignItems: "center", justifyContent: "center", transform: "rotate(-12deg)" }}>
      <div style={{ display: "flex", flexDirection: "column", width: size - 16, height: size - 16, borderRadius: size, border: `6px solid ${VOLT}`, alignItems: "center", justifyContent: "center", color: VOLT }}>
        <div style={{ display: "flex", fontSize: size * 0.17, letterSpacing: 4 }}>MADE</div>
        <div style={{ display: "flex", width: size * 0.62, height: 4, background: VOLT, margin: "4px 0" }} />
        <div style={{ display: "flex", fontSize: size * 0.27 }}>REAL</div>
      </div>
    </div>
  );
}

export type Card = {
  art: Art;
  label: string;
  kicker: string;
  headline: string;
  credit: string;
  stats: string[];
  madeReal?: boolean;
  avatar?: { initial: string };
};

/** One festival-poster card: art gradient, printed label, giant poster line, credit, Volt stamp. */
export async function renderCard(card: Card): Promise<ImageResponse> {
  const headline = clip(card.headline, 90);
  const words = `${card.label}${card.kicker}${headline}${card.credit}${card.stats.join("")}DROPSMADEREAL`;
  const font = await displayFont(words);
  const family = font ? "Big Shoulders" : undefined;
  const size = headline.length > 60 ? 84 : headline.length > 34 ? 104 : 132;
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", fontFamily: family, color: INK, background: `radial-gradient(circle at 22% 18%, ${card.art.glow} 0%, transparent 46%), linear-gradient(160deg, ${card.art.a} 0%, ${card.art.b} 100%)` }}>
        <div style={{ display: "flex", position: "absolute", left: 0, right: 0, bottom: 0, height: 420, background: `linear-gradient(180deg, transparent 0%, rgba(5,5,7,0.82) 70%, ${PAPER} 100%)` }} />
        <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: 64, top: 56, right: 64, bottom: 52, justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ display: "flex", background: INK, color: PAPER, padding: "6px 14px", borderRadius: 6, fontSize: 34, letterSpacing: 1 }}>{card.label.toUpperCase()}</div>
            <div style={{ display: "flex", fontSize: 30, letterSpacing: 2, color: INK, opacity: 0.9 }}>{card.kicker.toUpperCase()}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {card.avatar ? (
              <div style={{ display: "flex", width: 132, height: 132, borderRadius: 132, background: `linear-gradient(160deg, ${card.art.glow}, ${card.art.b})`, border: `5px solid ${card.madeReal ? VOLT : INK}`, alignItems: "center", justifyContent: "center", fontSize: 72 }}>{card.avatar.initial}</div>
            ) : null}
            <div style={{ display: "flex", fontSize: size, lineHeight: 0.92, maxWidth: card.madeReal ? 860 : 1060, textTransform: "uppercase", letterSpacing: -1 }}>{headline}</div>
            <div style={{ display: "flex", fontSize: 34, color: INK, fontFamily: family }}>{card.credit}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              {card.stats.map((s, i) => (
                <div key={s} style={{ display: "flex", padding: "6px 16px", borderRadius: 999, fontSize: 28, background: i === 0 && card.madeReal ? VOLT : "rgba(14,14,19,0.72)", color: i === 0 && card.madeReal ? VOLT_INK : INK, border: `2px solid ${i === 0 && card.madeReal ? VOLT : "rgba(246,246,241,0.18)"}` }}>{s}</div>
              ))}
              <div style={{ display: "flex", marginLeft: "auto", fontSize: 40, letterSpacing: 2, color: VOLT }}>DROPS</div>
            </div>
          </div>
        </div>
        {card.madeReal ? <div style={{ display: "flex", position: "absolute", right: 56, top: 120 }}><Stamp size={230} /></div> : null}
        <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: 12, height: "100%", background: card.madeReal ? VOLT : "transparent" }} />
      </div>
    ),
    { ...OG_SIZE, fonts: font ? [{ name: "Big Shoulders", data: font, weight: 900, style: "normal" }] : undefined },
  );
}

/** Fallback card when the row is missing or private. */
export function fallbackCard(): Promise<ImageResponse> {
  return renderCard({ art: TYPE_ART.song_title, label: "Drops", kicker: "Fans make it real", headline: "Vote. Remix. Make it real.", credit: "Artists open a Drop, fans create, the winner becomes real.", stats: [] });
}
