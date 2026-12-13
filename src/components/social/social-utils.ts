"use client";

import type { CSSProperties } from "react";
import { avatarArtUrl, avatarPhotoUrl } from "@/components/ui/avatarArt";
import { artStyleVars, coverArtOf, wordmarkUrl, type ArtMotion } from "@/drops/cover-art";
import { getSupabase } from "@/lib/supabase/browser";
import type { DropWithOwner, ProfileLite } from "@/lib/types";
import { openShare, storyPathFor } from "@/share/open";

/** `data-owner` palette key (globals.css) for the partner accounts that have one. */
export function ownerPalette(owner: Pick<ProfileLite, "handle"> | null | undefined): string | undefined {
  const handle = owner?.handle ?? "";
  if (handle === "beachplease" || handle === "beach-please" || handle === "beach_please") return "beach-please";
  if (handle === "nibiru") return "nibiru";
  return undefined;
}

/**
 * Logos and marks, not portraits: the fictional owners' marks (scripts/seed/logos.mjs names them
 * "<handle>-<md5 8>.webp") and the real labels and festivals among ops/brand-avatars.mjs. An
 * explicit `avatar.logo` boolean wins over the file name.
 */
const LOGO_PHOTO = /(?:-[0-9a-f]{8}|\/(?:beachplease|globalrecords|nibiru))\.webp$/i;
export function photoIsLogo(avatar: ProfileLite["avatar"] | null | undefined): boolean {
  if (typeof avatar?.logo === "boolean") return avatar.logo;
  return typeof avatar?.photo === "string" && LOGO_PHOTO.test(avatar.photo);
}

/**
 * The owner's picture drawn inside a Drop's art (globals.css @utility art), so every account
 * brings one: a portrait cover-cropped in the type's duotone, a logo shown whole (never cropped);
 * without a photo the art draws the type's motif. Spread on the element with the `art` class.
 */
export function artPhotoProps(owner: Pick<ProfileLite, "avatar"> | null | undefined): { "data-art-photo"?: "" | "logo"; style?: CSSProperties } {
  const photo = avatarArtUrl(owner?.avatar);
  if (!photo) return {};
  return { "data-art-photo": photoIsLogo(owner?.avatar) ? "logo" : "", style: { "--art-photo": `url("${photo}")` } as CSSProperties };
}

/** Art attributes for anything drawn in a Drop's colours (with the owner's photo in it). */
export function artProps(drop: Pick<DropWithOwner, "type" | "owner"> & { cover?: unknown; owner_id?: string | null }): {
  "data-type": string; "data-owner"?: string; "data-art-photo"?: "" | "logo"; "data-art-motion"?: ArtMotion; style?: CSSProperties;
} {
  const base = { "data-type": drop.type, "data-owner": ownerPalette(drop.owner), ...artPhotoProps(drop.owner) };
  // The Drop's own art (src/drops/cover-art.ts, made by /open): its palette, then its photo, or the
  // owner's photo or mark, or the owner's name as a wordmark. Seeded Drops have none: unchanged.
  const art = coverArtOf(drop);
  if (!art) return base;
  const style: Record<string, string> = { ...(base.style as Record<string, string> | undefined), ...artStyleVars(art) };
  const photo = art.photo ? avatarPhotoUrl({ photo: art.photo }) : null;
  if (photo) {
    style["--art-photo"] = `url("${photo}")`;
    style["--art-photo-pos"] = art.focus ? `${art.focus[0]}% ${art.focus[1]}%` : "center 30%";
    return { ...base, "data-art-photo": "", "data-art-motion": art.motion, style: style as CSSProperties };
  }
  if (!base["data-art-photo"] && art.wordmark) {
    style["--art-photo"] = wordmarkUrl(drop.owner?.display_name ?? "");
    return { ...base, "data-art-photo": "logo", "data-art-motion": art.motion, style: style as CSSProperties };
  }
  return { ...base, "data-art-motion": art.motion, style: style as CSSProperties };
}

/** Real artists' Drops are concepts made for the demo (DESIGN rule 8). */
export function isDemoConcept(owner: Pick<ProfileLite, "demo_note"> | null | undefined): boolean {
  return !!owner?.demo_note;
}

const ROMANIAN = /[ăâîșțşţĂÂÎȘȚŞŢ]/;

/**
 * lang="ro" for Romanian fan content (WCAG 3.1.2), so screen readers pronounce it: the type's
 * language setting when there is one, else Romanian letters in the text.
 */
export function langOf(text: string | null | undefined, hint?: unknown): "ro" | "en" | undefined {
  if (hint === "ro" || hint === "en") return hint;
  return text && ROMANIAN.test(text) ? "ro" : undefined;
}

/** "2d 14h", "3h 12m", "9m"; null when there is no deadline or it passed. */
export function leftLabel(closesAt: string | null, now: number | null): string | null {
  if (!closesAt || now === null) return null;
  const s = Math.floor((new Date(closesAt).getTime() - now) / 1000);
  if (s <= 0) return null;
  if (s >= 86_400) return `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.max(1, Math.floor(s / 60))}m`;
}

/** Hours left when under a day (the burst sticker), else null. */
export function burstHours(closesAt: string | null, now: number | null): number | null {
  if (!closesAt || now === null) return null;
  const s = (new Date(closesAt).getTime() - now) / 1000;
  return s > 0 && s < 86_400 ? Math.max(1, Math.ceil(s / 3600)) : null;
}

/** One status line for a Drop: "Live · 2d 14h left", "Final vote on now", "Made real". */
export function statusLabel(drop: DropWithOwner, now: number | null): string {
  if (drop.status === "made_real") return "Made real";
  if (drop.status === "closed") return drop.winner_entry_id ? "Winner picked" : "Closed";
  if (drop.status === "finalists") return drop.phase === "final" ? "Final vote on now" : "Finalists picked";
  const left = leftLabel(drop.closes_at, now);
  return left ? `Live · ${left} left` : "Live";
}

export type ShareOutcome = "shared" | "copied" | "cancelled" | "failed";

/**
 * Shares a link with the real share sheet (Web Share API); falls back to copying it. Entry and
 * moment shares are logged in `shares` and the link carries the ref code (?ref=) for attribution.
 */
/** A phone or tablet: a coarse pointer and no hover (a touch laptop with a mouse is a laptop). */
export function isTouchDevice(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse) and (hover: none)").matches === true;
}

export async function shareLink(input: {
  path: string;
  title: string;
  text: string;
  userId: string | null;
  dropId?: string;
  entryId?: string | null;
  kind?: "entry_clip" | "winner_clip";
}): Promise<ShareOutcome> {
  // The Share sheet (native share with the story card, WhatsApp, X, copy link...) when it is mounted.
  const entryPath = input.path.startsWith("/e/");
  const opened = openShare({
    title: input.path.startsWith("/u/") ? "Share this profile" : entryPath ? "Share this entry" : "Share this Drop",
    path: input.path, text: input.text, shareTitle: input.title,
    kind: input.path.startsWith("/u/") ? null : input.kind ?? (entryPath ? "entry_link" : "drop_link"),
    dropId: input.dropId ?? null, entryId: input.entryId ?? null, storyPath: storyPathFor(input.path),
  });
  if (opened) return "shared";
  // The OS share panel only on touch devices; a laptop copies the link (DESKTOP_AUDIT #14).
  const canNative = typeof navigator !== "undefined" && typeof navigator.share === "function" && isTouchDevice();
  let url = `${window.location.origin}${input.path}`;
  if (input.entryId) {
    try {
      const { data } = await getSupabase().from("shares")
        .insert({ drop_id: input.dropId ?? null, entry_id: input.entryId, user_id: input.userId, kind: input.kind ?? "entry_clip", channel: canNative ? "web_share" : "link" })
        .select("ref_code").single();
      if (data?.ref_code) url += `${url.includes("?") ? "&" : "?"}ref=${data.ref_code}`;
    } catch {
      // Attribution is best effort; the link still works without it.
    }
  }
  try {
    if (canNative) {
      await navigator.share({ title: input.title, text: input.text, url });
      return "shared";
    }
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    return "failed";
  }
}

/**
 * Only seeded Drops are demo data: they carry cover.demo_data = true. Everything people open
 * through the app, and every entry in it, is real ("Real people").
 */
/**
 * A seeded made-real result staged for the demo carries `made_real.demo_disclaimer` ("Demo scenario: …"). Every
 * surface that shows the proof shows it too (Q23): the full sentence where there is room, "Demo scenario" on tiles.
 */
export function demoScenario(drop: { status?: string; made_real?: unknown } | null | undefined): string | null {
  if (drop?.status !== "made_real") return null;
  const d = (drop.made_real as { demo_disclaimer?: unknown } | null)?.demo_disclaimer;
  return typeof d === "string" && d.trim() !== "" ? d.trim() : null;
}

export function isDemoData(drop: { is_live_real: boolean; cover: unknown }): boolean {
  const cover = drop.cover as { demo_data?: unknown } | null;
  return cover?.demo_data === true;
}

/** A live Drop past its deadline takes nothing more, even before its owner closes it. */
export function isExpired(drop: { status: string; closes_at: string | null }, now: number): boolean {
  return drop.status === "live" && drop.closes_at !== null && new Date(drop.closes_at).getTime() <= now;
}

export function sourceLabel(drop: { is_live_real: boolean; cover: unknown }): string {
  return isDemoData(drop) ? "Demo data" : "Real people";
}
