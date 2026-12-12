import "server-only";

/**
 * The private `event-media` bucket (SPEC §10): artists' own music from official sources, read
 * only through /api/media with the secret key. Paths are plain storage keys ("folder/file.mp3").
 */
export const MEDIA_BUCKET = "event-media";

const AUDIO_TYPES: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  webm: "audio/webm",
  flac: "audio/flac",
};

export function audioType(path: string): string | null {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return AUDIO_TYPES[ext] ?? null;
}

/** A storage key built from URL segments, or null when it is not a plain audio file path. */
export function mediaPath(segments: string[]): string | null {
  if (segments.length === 0 || segments.length > 6) return null;
  for (const s of segments) {
    if (s === "" || s === "." || s.includes("..") || s.includes("/") || s.length > 160 || /[\\\u0000-\u001f\u007f]/.test(s)) return null;
  }
  const path = segments.join("/");
  return path.length <= 400 && audioType(path) ? path : null;
}

/** "the-motans_inainte-sa-pleci_96bpm.mp3" → { title: "Inainte sa pleci", bpm: 96 } and so on. */
export function titleFromPath(path: string): { title: string; bpm: number | null } {
  const base = (path.split("/").pop() ?? path).replace(/\.[a-z0-9]+$/i, "");
  const bpmMatch = /(?:^|[-_ ])(\d{2,3})\s?bpm(?:$|[-_ ])/i.exec(base);
  const bpm = bpmMatch ? Number(bpmMatch[1]) : null;
  const words = base.replace(/(?:^|[-_ ])\d{2,3}\s?bpm(?=$|[-_ ])/i, " ").replace(/[-_]+/g, " ").trim();
  const title = words === "" ? base : words.charAt(0).toLocaleUpperCase("ro-RO") + words.slice(1);
  return { title, bpm: bpm !== null && bpm >= 40 && bpm <= 220 ? bpm : null };
}
