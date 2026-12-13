// 13 Dec (Daniel: "we must keep music for all, or at least the majority, of current posts"):
// gives every visible Drop that has no sound yet a fitting Drops beat (config.sound).
//
//   node scripts/seed/sound.mjs [--env=drops|drops-staging] [--apply] [--undo]
//
//   (no flag)  dry run: prints the counts and every change, changes nothing
//   --apply    writes it, in one transaction (statement_timeout 20 s)
//   --env=X    the database of ops/.env.X (drops = prod); default DATABASE_URL, else .env.local
//   --undo     removes only the sounds this script wrote (config.sound.by), with --apply
//
// The mood comes from src/sound/model.ts suggestMood (the wizard's suggestion too): the Drop's
// words and tags first (festival, chill, hype…), then its type and how dark its palette is. The
// tempo is the Drop's own config.bpm when it has one (60–180), else the mood's.
// Skipped, so nothing the owner chose is overwritten:
//   - a Drop with config.sound already (a beat, an upload, or null = "No sound");
//   - a Drop that already plays the artist's official excerpt (config.audio);
//   - a Drop posted as a video with its own sound (cover.kind = video, sound <> none).
// Idempotent: a second run changes nothing. Never prints a secret: only the project ref.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { loadTs } from "../load-ts.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = new Map(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? true]; }));
const APPLY = args.has("apply");
const UNDO = args.has("undo");
const BY = "sound-backfill-2026-12-13";

function envFile(name) {
  for (let dir = ROOT; ; dir = path.dirname(dir)) {
    const file = path.join(dir, "ops", `.env.${name}`);
    if (fs.existsSync(file)) return file;
    if (path.dirname(dir) === dir) throw new Error(`ops/.env.${name} not found above ${ROOT}`);
  }
}
function readVar(file, key) {
  if (!fs.existsSync(file)) return "";
  const m = fs.readFileSync(file, "utf8").match(new RegExp(`^${key}=(.*)$`, "m"));
  return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
}
const DATABASE_URL = args.has("env") ? readVar(envFile(args.get("env")), "DATABASE_URL")
  : process.env.DATABASE_URL || readVar(path.join(ROOT, ".env.local"), "DATABASE_URL");
if (!DATABASE_URL) throw new Error("no DATABASE_URL (pass --env=drops-staging, set DATABASE_URL, or add it to .env.local)");
const REF = (DATABASE_URL.match(/postgres\.([a-z0-9]+)[:@]/) ?? DATABASE_URL.match(/db\.([a-z0-9]+)\.supabase/) ?? [])[1] ?? "unknown";

const { suggestMood, moodOf, beatSoundSchema } = await loadTs("src/sound/model.ts");
const sql = postgres(DATABASE_URL, { max: 1, prepare: false, onnotice: () => {} });

try {
  await sql`set statement_timeout = '20s'`;
  const rows = await sql`
    select id, type, title, brief, status, config, cover
    from drops
    where status <> 'draft' and hidden_at is null
    order by created_at`;
  console.log(`${APPLY ? "APPLY" : "DRY RUN"}${UNDO ? " (undo)" : ""} on ${REF}: ${rows.length} visible Drops`);

  if (UNDO) {
    const mine = rows.filter((r) => r.config?.sound?.by === BY);
    console.log(`  written by this script: ${mine.length}`);
    if (APPLY && mine.length) {
      await sql.begin(async (tx) => {
        await tx`set local statement_timeout = '20s'`;
        await tx`update drops set config = config - 'sound' where id = any(${mine.map((r) => r.id)}::uuid[]) and config -> 'sound' ->> 'by' = ${BY}`;
      });
      console.log(`  removed ${mine.length}`);
    }
  } else {
    const skip = { chosen: 0, official: 0, video: 0 };
    const plan = [];
    for (const r of rows) {
      const config = r.config ?? {};
      if (Object.prototype.hasOwnProperty.call(config, "sound")) { skip.chosen += 1; continue; }
      if (config.audio && typeof config.audio === "object" && config.audio.path) { skip.official += 1; continue; }
      if (r.cover?.kind === "video" && r.cover?.sound !== "none") { skip.video += 1; continue; }
      const mood = suggestMood({ type: r.type, title: r.title, brief: r.brief, tags: r.config?.tags ?? r.cover?.tags, palette: r.cover?.palette });
      const own = Number(config.bpm);
      const bpm = Number.isFinite(own) && own >= 60 && own <= 180 ? Math.round(own) : moodOf(mood).bpm;
      const sound = { kind: "beat", mood, bpm, by: BY };
      if (!beatSoundSchema.safeParse(sound).success) throw new Error(`bad sound for ${r.id}`);
      plan.push({ id: r.id, type: r.type, title: r.title, sound });
    }
    const byMood = {};
    for (const p of plan) byMood[p.sound.mood] = (byMood[p.sound.mood] ?? 0) + 1;
    console.log(`  to set: ${plan.length} · already chosen by the owner: ${skip.chosen} · official excerpt: ${skip.official} · video with own sound: ${skip.video}`);
    console.log(`  moods: ${Object.entries(byMood).map(([m, n]) => `${m} ${n}`).join(" · ") || "-"}`);
    for (const p of plan) console.log(`    ${p.id}  ${p.type.padEnd(11)} ${p.sound.mood.padEnd(10)} ${String(p.sound.bpm).padStart(3)} bpm  ${String(p.title).slice(0, 60)}`);
    const playing = plan.length + skip.official + skip.video + rows.filter((r) => r.config?.sound && typeof r.config.sound === "object").length;
    console.log(`  after: ${playing} of ${rows.length} visible Drops have music (${rows.length ? Math.round((100 * playing) / rows.length) : 0}%)`);
    if (APPLY && plan.length) {
      await sql.begin(async (tx) => {
        await tx`set local statement_timeout = '20s'`;
        for (const p of plan) {
          await tx`update drops set config = jsonb_set(coalesce(config, '{}'::jsonb), '{sound}', ${tx.json(p.sound)}, true)
                   where id = ${p.id} and not (coalesce(config, '{}'::jsonb) ? 'sound')`;
        }
      });
      console.log(`  applied ${plan.length}`);
    }
  }
} finally {
  await sql.end();
}
