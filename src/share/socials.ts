/**
 * The social handles on a profile (Instagram, TikTok, YouTube, Spotify, X). Plain links: no
 * OAuth, nothing is "connected", nothing is verified. The same rules run in the editor and in
 * the database (public.socials_ok), so a value that passes here is accepted there.
 */
import type { Json } from "@/lib/database.types";

export const SOCIAL_KEYS = ["instagram", "tiktok", "youtube", "spotify", "x"] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];
export type Socials = Partial<Record<SocialKey, string>>;

export const SOCIAL_META: Record<SocialKey, { label: string; placeholder: string; hint: string }> = {
  instagram: { label: "Instagram", placeholder: "yourhandle", hint: "Your handle or profile link" },
  tiktok: { label: "TikTok", placeholder: "yourhandle", hint: "Your handle or profile link" },
  youtube: { label: "YouTube", placeholder: "yourchannel", hint: "Your @handle or channel link" },
  spotify: { label: "Spotify", placeholder: "open.spotify.com/artist/…", hint: "Paste your artist or profile link" },
  x: { label: "X", placeholder: "yourhandle", hint: "Your handle or profile link" },
};

const HANDLE: Record<Exclude<SocialKey, "spotify">, RegExp> = {
  instagram: /^[A-Za-z0-9._]{1,30}$/,
  tiktok: /^[A-Za-z0-9._]{1,24}$/,
  youtube: /^(?:[A-Za-z0-9._-]{3,30}|UC[A-Za-z0-9_-]{22})$/,
  x: /^[A-Za-z0-9_]{1,15}$/,
};

const HOSTS: Record<SocialKey, RegExp> = {
  instagram: /(^|\.)instagram\.com$/i,
  tiktok: /(^|\.)tiktok\.com$/i,
  youtube: /(^|\.)youtube\.com$/i,
  spotify: /(^|\.)spotify\.com$/i,
  x: /(^|\.)(x|twitter)\.com$/i,
};

export type NormalizedSocial = { ok: true; value: string | null } | { ok: false; error: string };

/** "@name", "name" or a profile link in; the stored handle out (null = cleared). */
export function normalizeSocial(key: SocialKey, input: string): NormalizedSocial {
  const raw = input.trim();
  if (raw === "") return { ok: true, value: null };
  const label = SOCIAL_META[key].label;
  let candidate = raw;
  if (/^(https?:\/\/|www\.|[a-z0-9.-]+\.(com|co|fm|tv)\/)/i.test(raw)) {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    } catch {
      return { ok: false, error: `That ${label} link doesn't look right.` };
    }
    if (!HOSTS[key].test(url.hostname)) return { ok: false, error: `That isn't a ${label} link.` };
    const parts = url.pathname.split("/").filter(Boolean);
    if (key === "spotify") {
      const at = parts.findIndex((p) => p === "artist" || p === "user");
      const id = at >= 0 ? parts[at + 1] : undefined;
      if (!id || !/^[A-Za-z0-9]{1,40}$/.test(id)) return { ok: false, error: "Paste a Spotify artist or profile link." };
      return { ok: true, value: `${parts[at]}/${id}` };
    }
    if (key === "youtube" && parts[0] === "channel" && parts[1]) candidate = parts[1];
    else candidate = (parts[0] ?? "").replace(/^@/, "");
  } else if (key === "spotify") {
    return { ok: false, error: "Paste your Spotify artist or profile link." };
  }
  candidate = candidate.replace(/^@/, "");
  if (key === "spotify") return { ok: false, error: "Paste your Spotify artist or profile link." };
  return HANDLE[key].test(candidate) ? { ok: true, value: candidate } : { ok: false, error: `That isn't a valid ${label} handle.` };
}

/** What the editor shows for a stored value. */
export function displayHandle(key: SocialKey, value: string): string {
  if (key === "spotify") return value.startsWith("artist/") ? "Artist page" : "Profile";
  return key === "youtube" && /^UC/.test(value) ? "Channel" : `@${value}`;
}

export function socialUrl(key: SocialKey, value: string): string {
  switch (key) {
    case "instagram": return `https://www.instagram.com/${value}/`;
    case "tiktok": return `https://www.tiktok.com/@${value}`;
    case "youtube": return /^UC[A-Za-z0-9_-]{22}$/.test(value) ? `https://www.youtube.com/channel/${value}` : `https://www.youtube.com/@${value}`;
    case "spotify": return `https://open.spotify.com/${value}`;
    case "x": return `https://x.com/${value}`;
  }
}

/** Only well-formed values survive, whatever the column holds. */
export function readSocials(json: Json | undefined | null): Socials {
  const out: Socials = {};
  if (json === null || typeof json !== "object" || Array.isArray(json)) return out;
  for (const key of SOCIAL_KEYS) {
    const v = (json as Record<string, Json | undefined>)[key];
    if (typeof v !== "string") continue;
    const n = key === "spotify" ? (/^(artist|user)\/[A-Za-z0-9]{1,40}$/.test(v) ? { ok: true as const, value: v } : { ok: false as const }) : normalizeSocial(key, v);
    if (n.ok && n.value) out[key] = n.value;
  }
  return out;
}
