import "server-only";

/**
 * Short videos (PRODUCT_MODEL §6): Drop covers live in the public `drop-video` bucket at
 * '<owner>/<uuid>.<ext>', fans' video entries in `ugc-video` at '<drop>/<user>/<uuid>.<ext>'.
 * Each video has a JPEG poster next to it ('<same>.jpg') and a row in video_checks.
 */
export const VIDEO_BUCKETS = ["drop-video", "ugc-video"] as const;
export type VideoBucket = (typeof VIDEO_BUCKETS)[number];

export const VIDEO_EXT: Record<string, string> = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" };

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** True when `path` is a video key the caller owns in that bucket. */
export function ownsVideoPath(bucket: VideoBucket, path: string, userId: string): boolean {
  const re = bucket === "drop-video"
    ? new RegExp(`^${userId}/${UUID}\\.(mp4|webm|mov)$`)
    : new RegExp(`^${UUID}/${userId}/${UUID}\\.(mp4|webm|mov)$`);
  return re.test(path);
}

/** The poster key that goes with a video key. */
export const posterKey = (path: string) => path.replace(/\.(mp4|webm|mov)$/, ".jpg");
