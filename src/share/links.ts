/**
 * Links that leave the app. Every shared link carries utm_source=share&utm_medium=<channel>
 * (so a brand can see where fans came from) and, for a Drop or an entry, ?ref=<code>, the code
 * logged in `shares`. Nothing here talks to a platform: each channel is a plain web link.
 */
import type { ShareChannel } from "@/lib/types";

export type LinkChannel = "whatsapp" | "x" | "facebook" | "telegram";

export function withUtm(url: string, medium: ShareChannel | string, campaign?: string): string {
  const u = new URL(url);
  u.searchParams.set("utm_source", "share");
  u.searchParams.set("utm_medium", medium);
  if (campaign) u.searchParams.set("utm_campaign", campaign);
  return u.toString();
}

/** The public web share intent for each network (Instagram and TikTok have none). */
export function channelHref(channel: LinkChannel, url: string, text: string): string {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  switch (channel) {
    case "whatsapp": return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
    case "x": return `https://twitter.com/intent/tweet?text=${t}&url=${u}`;
    case "facebook": return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case "telegram": return `https://t.me/share/url?url=${u}&text=${t}`;
  }
}

export function newRefCode(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}
