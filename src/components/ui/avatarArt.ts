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

/**
 * The large picture for a Drop's art (a full-card portrait, up to 1170 device px wide on a phone):
 * `avatar.art`, a high-resolution portrait, when it sits in the same folder as `avatar.photo` (whose
 * folder the database checks is the profile's own id); otherwise the photo itself. The photo stays
 * a small square for round avatars. Daniel 13 Dec: artist images were soft on phones (a 512 px
 * square cover-scaled to a 390 x 750 card at DPR 3).
 */
export function avatarArtUrl(avatar?: AvatarParams | null): string | null {
  const photo = avatarPhotoUrl(avatar);
  const art = avatar?.art;
  if (!photo || typeof art !== "string") return photo;
  const folder = String(avatar?.photo).split("/")[0];
  return art.split("/")[0] === folder && avatarPhotoUrl({ photo: art }) ? BUCKET_BASE + art : photo;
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

// Daniel 13 Dec: "the avatars are only women only, fix". Lorelei's 48 hair variants, sorted by
// rendering all of them (scratchpad s8_hair48.png): short cuts that read masculine, longer hair that
// reads feminine. The ambiguous medium cuts (11, 20, 43) and the joke ones (27, 34) are left out.
type Hair = NonNullable<lorelei.Options["hair"]>[number];
type Eyes = NonNullable<lorelei.Options["eyes"]>[number];
const SHORT_HAIR = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 22, 25, 28, 39, 44, 47].map((n) => variant(n) as Hair);
const LONG_HAIR = [10, 13, 14, 15, 16, 17, 18, 19, 21, 23, 24, 26, 29, 30, 31, 32, 33, 35, 37, 38, 40, 41, 42, 45, 46, 48].map((n) => variant(n) as Hair);
// Short-hair faces skip the eyes drawn with lashes (9, 12, 21, 23; s8_eyes.png), earrings and flowers.
const PLAIN_EYES = Array.from({ length: 24 }, (_, i) => i + 1).filter((n) => ![9, 12, 21, 23].includes(n)).map((n) => variant(n) as Eyes);
/** Six skin tones, light to deep; the black line art stays readable on all of them. */
export const SKIN_TONES = ["f8d9c0", "eec1a0", "d9a07a", "b97a55", "8f5a3c", "6b4128"] as const;
function variant(n: number): string {
  return `variant${String(n).padStart(2, "0")}`;
}

/** FNV-1a: a stable 32-bit hash of the seed, independent of DiceBear's own PRNG. */
function hash32(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * What a seed's face looks like, before DiceBear draws it: one bit picks the short-hair or the
 * long-hair set (about half each), about a third of the short-hair faces wear a beard, and the
 * skin tone is one of six. Deterministic, so every handle keeps the same face.
 */
export function faceTraits(seed: string): { short: boolean; beard: boolean; skin: number } {
  const h = hash32(seed);
  const short = (h & 1) === 0;
  return { short, beard: short && ((h >>> 1) % 3 === 0), skin: (h >>> 3) % SKIN_TONES.length };
}

const faces = new Map<string, string>();

/** The illustrated face as a data URI (cached: lists render the same people many times). */
export function illustratedFace(seed: string): string {
  let uri = faces.get(seed);
  if (!uri) {
    const t = faceTraits(seed);
    uri = createAvatar(lorelei, {
      seed, scale: 108, translateY: 4,
      hair: t.short ? SHORT_HAIR : LONG_HAIR,
      beardProbability: t.beard ? 100 : 0,
      ...(t.short ? { eyes: PLAIN_EYES, earringsProbability: 0, hairAccessoriesProbability: 0 } : {}),
      skinColor: [SKIN_TONES[t.skin]],
    }).toDataUri();
    if (faces.size > 2000) faces.clear();
    faces.set(seed, uri);
  }
  return uri;
}

/** Which faces the picker offers. Only filters the picker: never stored, never sent anywhere. */
export type FaceSet = "any" | "man" | "woman";

/**
 * The six faces the picker offers for a handle, each from a seed `handle`, `handle·2`, `handle·3` …
 * (the face is drawn from the seed alone, so the saved seed is all we keep), each with a different
 * skin tone where the seeds allow:
 * - any: the handle's own face first, then three short-hair faces (one or two bearded) and three
 *   long-hair faces in all, alternating;
 * - man: six short-hair faces, two or three bearded (Daniel 13 Dec: "ask for gender so we can cut
 *   them in half");
 * - woman: six long-hair faces.
 */
export function pickerSeeds(handle: string, set: FaceSet = "any"): string[] {
  const candidates = Array.from({ length: 160 }, (_, i) => (i === 0 ? handle : `${handle}·${i + 1}`));
  const want = { any: { short: 3, long: 3, beards: [1, 2] }, man: { short: 6, long: 0, beards: [2, 3] }, woman: { short: 0, long: 6, beards: [0, 0] } }[set];
  for (const distinctSkin of [true, false]) {
    const out: string[] = [];
    let short = 0, beards = 0;
    const skins = new Set<number>();
    for (const seed of candidates) {
      if (out.length === 6) break;
      const t = faceTraits(seed);
      const mustTake = set === "any" && seed === handle;
      if (!mustTake && distinctSkin && skins.has(t.skin)) continue;
      if (t.short) {
        if (short === want.short) continue;
        const left = want.short - short; // short slots left, this one included
        if (t.beard && beards === want.beards[1]) continue;
        if (!t.beard && want.beards[0] - beards >= left) continue;
        short += 1;
        if (t.beard) beards += 1;
      } else if (out.length - short === want.long) continue;
      out.push(seed);
      skins.add(t.skin);
    }
    if (out.length < 6) continue;
    if (set !== "any") return out;
    // Alternate the two sets so the row reads balanced at a glance (the handle's own face first).
    const s = out.filter((x) => faceTraits(x).short), l = out.filter((x) => !faceTraits(x).short);
    return out[0] === s[0] ? [s[0], l[0], s[1], l[1], s[2], l[2]] : [l[0], s[0], l[1], s[1], l[2], s[2]];
  }
  return candidates.slice(0, 6);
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
