import { NotConfiguredError } from "@/lib/env";
import { json } from "@/lib/server/accounts";
import { MEDIA_BUCKET, audioType, titleFromPath } from "@/lib/server/media";
import { clientIp, takeToken } from "@/lib/server/rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

type Track = { path: string; title: string; artist: string; bpm?: number };

/**
 * GET /api/media → { tracks: [{ path, title, artist, bpm? }] }: the audio files in the private
 * `event-media` bucket (two folder levels). Title, artist and BPM come from the Drop whose
 * config.audio uses the file, else from the file name ("…_96bpm.mp3"). Bytes: /api/media/<path>.
 */
export async function GET(request: Request) {
  if (!takeToken(`media-list:${clientIp(request)}`, 30, 0.5)) return json({ error: "rate_limited" }, 429);
  try {
    const admin = getSupabaseAdmin();
    const bucket = admin.storage.from(MEDIA_BUCKET);
    const paths: string[] = [];
    const walk = async (prefix: string, depth: number) => {
      const { data, error } = await bucket.list(prefix, { limit: 1000, sortBy: { column: "name", order: "asc" } });
      if (error) throw error;
      for (const item of data ?? []) {
        const path = prefix ? `${prefix}/${item.name}` : item.name;
        if (item.id === null) {
          if (depth < 2) await walk(path, depth + 1);
        } else if (audioType(path)) {
          paths.push(path);
        }
      }
    };
    await walk("", 0);

    // What the Drops already say about each file.
    const { data: drops } = await admin.from("drops").select("config").not("config->audio", "is", null).limit(500);
    const known = new Map<string, Record<string, unknown>>();
    for (const row of drops ?? []) {
      const audio = (row.config as Record<string, unknown> | null)?.audio as Record<string, unknown> | undefined;
      if (audio && typeof audio.path === "string") known.set(audio.path.replace(/^\/+/, ""), audio);
    }

    const tracks: Track[] = paths.map((path) => {
      const fromName = titleFromPath(path);
      const fromDrop = known.get(path);
      const bpm = Number(fromDrop?.bpm);
      const track: Track = {
        path,
        title: typeof fromDrop?.title === "string" && fromDrop.title.trim() !== "" ? fromDrop.title.trim() : fromName.title,
        artist: typeof fromDrop?.artist === "string" ? fromDrop.artist.trim() : "",
      };
      if (Number.isFinite(bpm) && bpm >= 40 && bpm <= 220) track.bpm = bpm;
      else if (fromName.bpm !== null) track.bpm = fromName.bpm;
      return track;
    });
    return Response.json({ tracks }, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (error) {
    if (error instanceof NotConfiguredError) return json({ error: "not_configured" }, 503);
    return json({ error: "unavailable" }, 503);
  }
}
