import { createAvatar } from "@dicebear/core";
import * as lorelei from "@dicebear/lorelei";
import type { AvatarParams } from "@/lib/types";

/**
 * Every account has a picture (PRODUCT_MODEL §2). In order:
 * 1. avatar.photo: an uploaded photo, a path in the public "avatars" bucket ("<user id>/<file>.webp").
 * 2. Organisers (artists, brands, festivals… with avatar.mark or a non-fan kind) and a palette:
 *    a designed mark, their initials in the display face on their palette, with a ring.
 * 3. Everyone else: an illustrated face, deterministic from the seed. DiceBear "Lorelei" by Lisa
 *    Wischofsky (design CC0 1.0, code MIT), generated locally, no network call.
 */
const BUCKET_BASE = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/avatars/`;

export function avatarPhotoUrl(avatar?: AvatarParams | null): string | null {
  const photo = avatar?.photo;
  if (typeof photo === "string" && /^[0-9a-f-]{36}\/[\w.-]+\.(webp|jpe?g|png)$/i.test(photo) && BUCKET_BASE.startsWith("http")) {
    return BUCKET_BASE + photo;
  }
  // Only our bucket: the database also checks the folder is the profile's own id
  // (migration 2026121216107_avatar_photo_owner), so nobody wears someone else's photo.
  return null;
}

export function avatarPalette(avatar?: AvatarParams | null): string[] {
  return Array.isArray(avatar?.palette) ? avatar.palette.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)) : [];
}

/** Stable 0..359 hue from any string. */
export function hueOf(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) % 360;
  return h;
}

const faces = new Map<string, string>();

/** The illustrated face as a data URI (cached: lists render the same people many times). */
export function illustratedFace(seed: string): string {
  let uri = faces.get(seed);
  if (!uri) {
    uri = createAvatar(lorelei, { seed, scale: 108, translateY: 4 }).toDataUri();
    if (faces.size > 2000) faces.clear();
    faces.set(seed, uri);
  }
  return uri;
}

/** Light, muted disc behind the black line art (Gallery Night: no neon): readable on dark surfaces. */
export function faceBackground(seed: string): string {
  const hue = hueOf(seed);
  return `linear-gradient(160deg, hsl(${hue} 34% 76%), hsl(${(hue + 42) % 360} 28% 64%))`;
}

/** "Global Records" → "GR", "Beach, Please!" → "BP", "Nibiru" → "N". */
export function initialsOf(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => [...w][0] ?? "").join("");
  return (letters || "D").toUpperCase();
}

/** Relative luminance, to pick a readable ink for the mark. */
export function isLight(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}

/** PALETTE_FINAL §6.3: pull a colour toward its own grey (k = 0.6 keeps 60% of its chroma). */
export const muteHex = (hex: string, k = 0.6) => { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, y = 0.299 * r + 0.587 * g + 0.114 * b, m = (c: number) => Math.round(y + (c - y) * k).toString(16).padStart(2, "0"); return "#" + m(r) + m(g) + m(b); };
