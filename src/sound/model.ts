import { z } from "zod";
import { audioSchema } from "@/drops/types/shared/audio";

/**
 * A Drop's sound (Daniel 13 Dec: "the artist, brand… must be able to choose the music, if any").
 * Kept in drops.config.sound, chosen by the owner when opening the Drop or later in its settings:
 *   { kind: "beat", mood, bpm }                       a Drops beat: original, synthesised in the
 *                                                     browser (no samples, royalty-free)
 *   { kind: "upload", path, title, owner_rights }     the owner's own audio, at most 30 s, in the
 *                                                     public `drop-sound` bucket under their folder
 * There is no "no sound": a Drop without a choice plays the beat the wizard suggests for it.
 * A Drop that already plays an artist's official excerpt (config.audio, organisers' OK) keeps it.
 */
export const MOODS = [
  { id: "anthem", label: "Anthem", bpm: 120, blurb: "Big chords, hands in the air" },
  { id: "festival", label: "Festival night", bpm: 126, blurb: "Four on the floor under the lights" },
  { id: "hype", label: "Hype", bpm: 140, blurb: "Hard kick, rolling hats" },
  { id: "chill", label: "Chill", bpm: 86, blurb: "Soft keys, lazy swing" },
  { id: "dreamy", label: "Dreamy", bpm: 96, blurb: "Wide pads, slow shimmer" },
  { id: "afterhours", label: "After hours", bpm: 122, blurb: "Deep, dark and minimal" },
] as const;

export type MoodId = (typeof MOODS)[number]["id"];
export const MOOD_IDS = MOODS.map((m) => m.id) as [MoodId, ...MoodId[]];
export const moodOf = (id: string) => MOODS.find((m) => m.id === id) ?? MOODS[0];

/** Owner uploads: one short clip, never a full song. */
export const MAX_UPLOAD_S = 30;
export const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
export const SOUND_BUCKET = "drop-sound";
export const UPLOAD_EXT = { mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", webm: "audio/webm" } as const;
export type UploadExt = keyof typeof UPLOAD_EXT;

export const beatSoundSchema = z.object({
  kind: z.literal("beat"),
  mood: z.enum(MOOD_IDS),
  bpm: z.number().int().min(60).max(180),
});
export const uploadSoundSchema = z.object({
  kind: z.literal("upload"),
  path: z.string().min(10).max(300),
  title: z.string().trim().min(1).max(80),
  owner_rights: z.literal(true),
  /** Where the 15 s fans hear start (the owner's trimmer; the hook is suggested). */
  start_s: z.number().min(0).max(1200).optional(),
});
export const dropSoundSchema = z.discriminatedUnion("kind", [beatSoundSchema, uploadSoundSchema]);
export type BeatSound = z.infer<typeof beatSoundSchema>;
export type UploadSound = z.infer<typeof uploadSoundSchema>;
export type DropSound = z.infer<typeof dropSoundSchema>;

/** What the feed plays for one Drop. */
export type Playable =
  | { kind: "beat"; key: string; mood: MoodId; bpm: number; seed: number; credit: string; palette?: string[]; type?: string }
  | { kind: "file"; key: string; url: string; /** null = find the hook when decoded. */ startS: number | null; credit: string; remote: true };

type SoundDrop = {
  id: string; owner_id: string; config?: unknown; type?: string; title?: string; brief?: string; cover?: unknown;
  owner?: { display_name?: string | null; handle?: string | null } | null;
};

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The owner's choice: a sound, null ("No sound"), or undefined (never chosen). */
export function chosenSound(config: unknown): DropSound | null | undefined {
  const raw = (config as { sound?: unknown } | null | undefined)?.sound;
  if (raw === null) return null;
  if (raw === undefined) return undefined;
  const parsed = dropSoundSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

export function soundPublicUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return `${base}/storage/v1/object/public/${SOUND_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

function mediaUrl(path: string): string {
  return `/api/media/${path.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")}`;
}

/** The sound line as TikTok shows it: "♪ Drops beat · Festival night" or "♪ <title> · <owner>". */
export function beatCredit(mood: string): string {
  return `Drops beat · ${moodOf(mood).label}`;
}

/** What to play for a Drop in the feed, or null (no sound). */
export function playableOf(drop: SoundDrop): Playable | null {
  // Every Drop has sound (Daniel 13 Dec): an old "no sound" (null) gets the suggested beat too.
  const sound = chosenSound(drop.config) ?? undefined;
  const palette = (drop.cover as { palette?: unknown } | null | undefined)?.palette;
  const sig = { palette: Array.isArray(palette) ? palette.map(String) : undefined, type: drop.type };
  const owner = drop.owner?.display_name || (drop.owner?.handle ? `@${drop.owner.handle}` : "");
  if (sound?.kind === "beat") {
    return { kind: "beat", key: `beat:${sound.mood}:${sound.bpm}:${drop.id}`, mood: sound.mood, bpm: sound.bpm, seed: hashSeed(drop.id), credit: beatCredit(sound.mood), ...sig };
  }
  // An upload is played only from its owner's own folder.
  if (sound?.kind === "upload" && sound.path.startsWith(`${drop.owner_id}/`)) {
    return { kind: "file", key: `upload:${sound.path}`, url: soundPublicUrl(sound.path), startS: sound.start_s ?? null, credit: [sound.title, owner].filter(Boolean).join(" · "), remote: true };
  }
  // The artist's official excerpt the app already plays for this Drop (organisers' OK, ≤ 30 s).
  const track = audioSchema.safeParse((drop.config as { audio?: unknown } | null | undefined)?.audio);
  if (track.success) {
    return { kind: "file", key: `track:${track.data.path}`, url: mediaUrl(track.data.path), startS: null, credit: [track.data.title, track.data.artist].filter(Boolean).join(" · ") || "Official audio", remote: true };
  }
  // Never chosen (a Drop opened before sound existed, or by a script): the beat the wizard would
  // suggest for it.
  if (sound === undefined) {
    const mood = suggestMood({ type: drop.type, title: drop.title, brief: drop.brief, palette: (drop.cover as { palette?: unknown } | null | undefined)?.palette });
    return { kind: "beat", key: `beat:${mood}:${moodOf(mood).bpm}:${drop.id}`, mood, bpm: moodOf(mood).bpm, seed: hashSeed(drop.id), credit: beatCredit(mood), ...sig };
  }
  return null;
}

type MoodHints = { type?: string | null; tags?: unknown; palette?: unknown; title?: string | null; brief?: string | null };

/** A fitting mood for a Drop that has none yet: its type, words, tags and palette (used by the wizard and the backfill). */
export function suggestMood(drop: MoodHints): MoodId {
  const words = [drop.title ?? "", drop.brief ?? "", ...(Array.isArray(drop.tags) ? drop.tags.map(String) : [])].join(" ").toLowerCase();
  const has = (...w: string[]) => w.some((x) => words.includes(x));
  if (has("festival", "untold", "neversea", "electric castle", "rave", " dj", "techno", "house music", "club")) return has("techno", "dark", "club", "underground") ? "afterhours" : "festival";
  if (has("hype", "trap", "drill", "rap", "hip hop", "hip-hop", "fight", "sport", "game", "match")) return "hype";
  if (has("chill", "lofi", "lo-fi", "acoustic", "coffee", "cafe", "café", "morning", "jazz", "unplugged")) return "chill";
  if (has("dream", "winter", "snow", "slow", "ballad", "love", "moon", "sky", "ambient")) return "dreamy";
  if (has("anthem", "tour", "arena", "concert")) return "anthem";
  // No telling words: the format and the palette, varied by the title so neighbours differ.
  const dark = paletteIsDark(drop.palette);
  const options: MoodId[] =
    drop.type === "design" || drop.type === "merch" ? (dark ? ["afterhours", "chill"] : ["chill", "dreamy"])
    : drop.type === "choice" ? ["festival", "dreamy", "hype"]
    : drop.type === "song_title" ? (dark ? ["dreamy", "anthem", "festival"] : ["anthem", "hype", "festival"])
    : drop.type === "video" ? ["hype"]
    : drop.type === "lineup" ? ["festival"]
    : dark ? ["festival", "afterhours"] : ["anthem", "chill"];
  return options[hashSeed(drop.title ?? "") % options.length];
}

function paletteIsDark(palette: unknown): boolean {
  const first = Array.isArray(palette) ? String(palette[0] ?? "") : "";
  const m = /^#?([0-9a-f]{6})$/i.exec(first.trim());
  if (!m) return true;
  const n = parseInt(m[1], 16);
  const luminance = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return luminance < 90;
}
