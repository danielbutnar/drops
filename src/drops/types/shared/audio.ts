import { z } from "zod";

/**
 * An artist's official track excerpt (SPEC §10): Global Records audio sent by the organisers
 * (full songs with vocals, cut to 30-second excerpts), kept in the private `event-media` bucket and served by /api/media/<path> (signed, short-lived).
 */
export const audioSchema = z.object({
  title: z.string().trim().max(120).default(""),
  artist: z.string().trim().max(80).default(""),
  /** Path inside the `event-media` bucket. */
  path: z.string().trim().min(1).max(300),
  start_s: z.number().min(0).max(1200).catch(0).default(0),
  bpm: z.number().min(50).max(200),
});
export type LineAudio = z.infer<typeof audioSchema>;
