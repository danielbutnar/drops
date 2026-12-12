// Fictional owners' logos as their avatar photos (Daniel 12 Dec: "each brand still needs an actual
// picture or logo"). The design director's marks live OUTSIDE the repo, read at seed time:
//   C:/Users/danie/hackathon-2026-12-13/media/brand/fictional/<handle>.webp   (SEED_LOGO_DIR overrides)
// Each goes to the public `avatars` bucket at <profile uuid>/<handle>-<md5 8>.webp, the only shape
// avatarArt.ts and the profiles_avatar_photo_owner check accept (the folder is the profile's own id);
// the content hash in the name means a changed logo is a new URL, never a stale CDN copy.
// Only fictional owners (kind ≠ fan, no demo note): fans keep their illustrated faces, and real
// accounts get their official photos from ops/brand-avatars.mjs. Idempotent (upsert by key).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const LOGO_DIR = process.env.SEED_LOGO_DIR || "C:/Users/danie/hackathon-2026-12-13/media/brand/fictional";

/** Project ref of a Supabase database URL (pooler user postgres.<ref>, or host db.<ref>.supabase.co). */
function dbRef(databaseUrl) {
  const u = new URL(databaseUrl);
  const user = decodeURIComponent(u.username);
  return user.includes(".") ? user.split(".").pop() : /^db\.([a-z0-9]+)\./.exec(u.hostname)?.[1] ?? null;
}

/**
 * Plans and uploads the logos. Returns Map(accountId → avatar.photo key). Throws before any write if
 * the storage project is not the database's project (a prod seed must never put logos on staging).
 */
export async function uploadLogos(accounts, { databaseUrl, supabaseUrl, secretKey, dry = false }) {
  const owners = accounts.filter((a) => a.kind !== "fan" && !a.demo_note);
  const planned = new Map();
  for (const a of owners) {
    const file = path.join(LOGO_DIR, `${a.handle}.webp`);
    if (!fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file);
    if (bytes.length > 1048576) throw new Error(`logo ${a.handle}: ${bytes.length} bytes, over the avatars bucket's 1 MB`);
    const md5 = crypto.createHash("md5").update(bytes).digest("hex").slice(0, 8);
    planned.set(a.id, { handle: a.handle, key: `${a.id}/${a.handle}-${md5}.webp`, bytes });
  }
  if (!planned.size || dry) return new Map([...planned].map(([id, p]) => [id, p.key]));
  if (!supabaseUrl || !secretKey) {
    throw new Error("logos: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are needed (same project as DATABASE_URL); --no-logos skips the step");
  }
  const storageRef = new URL(supabaseUrl).hostname.split(".")[0];
  const ref = dbRef(databaseUrl);
  if (ref && storageRef !== ref) {
    throw new Error(`logos: storage project ${storageRef.slice(0, 6)}… is not the database's ${ref.slice(0, 6)}…: set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY for the database's project, or pass --no-logos`);
  }
  for (const { handle, key, bytes } of planned.values()) {
    const res = await fetch(`${supabaseUrl}/storage/v1/object/avatars/${key}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secretKey}`, apikey: secretKey, "Content-Type": "image/webp", "x-upsert": "true", "cache-control": "max-age=31536000" },
      body: bytes,
    });
    if (!res.ok) throw new Error(`logo ${handle}: upload ${res.status} ${(await res.text()).slice(0, 120)}`);
    // read it back the way the app does: the public URL serves the same bytes as webp
    const back = await fetch(`${supabaseUrl}/storage/v1/object/public/avatars/${key}`);
    const got = Buffer.from(await back.arrayBuffer());
    if (!back.ok || !/image\/webp/.test(back.headers.get("content-type") ?? "") || !got.equals(bytes)) {
      throw new Error(`logo ${handle}: public URL gave ${back.status} ${back.headers.get("content-type")} ${got.length} bytes`);
    }
  }
  console.log(`  logos ${planned.size}: ${[...planned.values()].map((p) => p.handle).join(", ")}`);
  return new Map([...planned].map(([id, p]) => [id, p.key]));
}
