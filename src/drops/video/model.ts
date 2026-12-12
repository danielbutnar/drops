/**
 * Short videos (PRODUCT_MODEL §6): a Drop posted as a short vertical video (drops.cover) and,
 * later, fans' video entries. No JSX here: shared by the cover picker, the players and the
 * video Drop type.
 */
import { z } from "zod";
import { SUPABASE_URL } from "@/lib/env";

export type VideoBucket = "drop-video" | "ugc-video";

/** Limits: a Drop cover is ≤ 30 s, a fan entry ≤ 20 s; uploads ≤ 40 MB / 25 MB. */
export const COVER_MAX_S = 30;
export const COVER_MAX_BYTES = 40 * 1024 * 1024;
export const ENTRY_MAX_S = 20;
export const ENTRY_MAX_BYTES = 25 * 1024 * 1024;

/** What the cover picker produces and drops.cover stores for a video Drop. */
export const videoCoverSchema = z.object({
  kind: z.literal("video"),
  video_path: z.string().min(10).max(300),
  poster_path: z.string().min(10).max(300).nullish(),
  duration_s: z.number().min(0).max(60).catch(0),
  /** Trim: playback starts here and loops back to it. */
  start_s: z.number().min(0).max(60).catch(0).default(0),
  /** 'track' plays the Drop's official track (config.audio) under the muted clip; 'original' its own sound. */
  sound: z.enum(["original", "track", "none"]).catch("original").default("original"),
  /** Written by the database only (video_checks): true once the frames cleared moderation. */
  cleared: z.boolean().catch(false).default(false),
});
export type VideoCover = z.infer<typeof videoCoverSchema>;

/** The picker's value: the art card ("post") or a short video. */
export type DropCoverValue = { kind: "post" } | Omit<VideoCover, "cleared">;

/** The video cover of a Drop, or null when it is posted as an art card. */
export function videoCoverOf(drop: { cover?: unknown } | null | undefined): VideoCover | null {
  const cover = drop?.cover;
  if (!cover || typeof cover !== "object" || (cover as { kind?: unknown }).kind !== "video") return null;
  const parsed = videoCoverSchema.safeParse(cover);
  return parsed.success ? parsed.data : null;
}

/** Public URL of an object in a video bucket (both buckets are public). */
export function videoUrl(bucket: VideoBucket, path: string): string {
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export const formatSeconds = (s: number) => `${Math.max(0, Math.round(s))} s`;
