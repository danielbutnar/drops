// Loads ONE Drop and its entries from seed/content.json, without a full reseed:
//
//   node scripts/seed/one-drop.mjs drop_nibiru_globe            dry run against .env.local's DATABASE_URL
//   node scripts/seed/one-drop.mjs drop_nibiru_globe --apply    writes it there
//   DATABASE_URL=<prod url> node scripts/seed/one-drop.mjs drop_nibiru_globe --prod            dry run on prod
//   DATABASE_URL=<prod url> node scripts/seed/one-drop.mjs drop_nibiru_globe --prod --apply    writes prod
//
// --prod refuses .env.local (it must be given DATABASE_URL in the environment), and both modes
// are dry runs unless --apply. The rows are exactly what scripts/seed/run.mjs would write for this
// Drop (same planner, same ids: 5eed5eed-… from the local ids), upserted by id, so this is
// idempotent and a later full reseed agrees with it. Nothing else is touched: no votes, comments,
// likes or other Drops. The owner and authors must already exist (seeded accounts).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { applyPatches } from "./patches.mjs";
import { buildPlan, SEED_PREFIX } from "./plan.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const local = argv.find((a) => !a.startsWith("--"));
const apply = argv.includes("--apply");
const prod = argv.includes("--prod");
if (!local) { console.error("usage: node scripts/seed/one-drop.mjs <local drop id> [--apply] [--prod]"); process.exit(2); }

function envLocal(name) {
  const file = path.join(root, ".env.local");
  if (!fs.existsSync(file)) return "";
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = new RegExp(`^${name}=(.*)$`).exec(line.trim());
    if (m) return m[1].replace(/^["']|["']$/g, "");
  }
  return "";
}
const url = prod ? process.env.DATABASE_URL : process.env.DATABASE_URL || envLocal("DATABASE_URL");
if (!url) { console.error(prod ? "--prod needs DATABASE_URL in the environment (never read from .env.local)" : "no DATABASE_URL"); process.exit(2); }

const content = applyPatches(JSON.parse(fs.readFileSync(path.join(root, "seed", "content.json"), "utf8")));
const src = content.drops.find((d) => d.id === local);
if (!src) { console.error(`no Drop ${local} in seed/content.json`); process.exit(2); }

const iso = (ms) => new Date(ms).toISOString();
const now = process.env.SEED_NOW ? Date.parse(process.env.SEED_NOW) : Date.now();
const minCloseAt = Date.parse(process.env.SEED_MIN_CLOSE || "2026-12-14T11:00:00Z");

const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {}, connect_timeout: 30 });
try {
  const host = new URL(url).hostname;
  console.log(`database: ${decodeURIComponent(new URL(url).username)}@${host}${prod ? " (PROD)" : ""} · ${apply ? "APPLY" : "dry run"}`);
  const reserved = new Set((await sql`select handle from public.profiles where id::text not like ${`${SEED_PREFIX}%`}`).map((r) => r.handle));
  const plan = buildPlan(content, { now, minCloseAt, enabledTypes: new Set(src.type === "merch" ? ["merch", "design"] : [src.type]), randomSeed: 20261215, reservedHandles: reserved });
  const d = plan.drops.find((x) => x.local === local);
  if (!d) throw new Error(`the planner skipped ${local}`);
  const entries = plan.entries.filter((e) => e.drop === d).sort((a, b) => a.generation - b.generation);

  const decided = src.status === "closed" || src.status === "made_real";
  const decision = src.rules.decision ?? "crowd";
  const dropRow = {
    id: d.id, owner_id: d.owner.id, type: src.type, title: d.title, brief: d.brief, cover: d.cover, config: d.config,
    rules: d.rules, status: src.status, opens_at: iso(d.openedAt), closes_at: iso(d.closesAt),
    closed_at: decided ? iso(d.closesAt) : null, phase: "open",
    final_shortlist: (src.finalist_entry_ids ?? []).map((x) => plan.entries.find((e) => e.local === x)?.id).filter(Boolean),
    result: decided ? (decision === "artist_pick" ? { mode: "artist_pick", decided_by: "artist" } : { mode: decision, decided_by: "open_votes", vote_threshold: src.rules.vote_threshold ?? 10 }) : null,
    result_note: decided ? (decision === "artist_pick" ? "Picked by the owner from the fans' top entries" : "Decided by the fans' votes") : null,
    is_live_real: false, made_real: d.madeReal ?? null, created_at: iso(d.openedAt - 2 * 3600e3),
  };
  const entryRows = entries.map((e) => ({
    id: e.id, drop_id: d.id, author_id: e.author.id, parent_id: e.parent?.id ?? null, root_id: e.root.id,
    generation: e.generation, payload: e.payload, caption: e.caption, ai_assisted: false, status: "published", created_at: iso(e.at),
  }));

  // The people must exist: this script never creates accounts.
  const people = [...new Set([dropRow.owner_id, ...entryRows.map((e) => e.author_id)])];
  const found = new Set((await sql`select id from public.profiles where id = any(${people}::uuid[])`).map((r) => r.id));
  const missing = people.filter((p) => !found.has(p));
  const [existing] = await sql`select id, status, closes_at from public.drops where id = ${d.id}`;
  console.log(`drop ${local} → ${d.id} (${existing ? `exists, ${existing.status}` : "new"}) · ${src.status} · opens ${dropRow.opens_at} · closes ${dropRow.closes_at}`);
  console.log(`  "${dropRow.title}" · config ${JSON.stringify(dropRow.config).slice(0, 160)}`);
  console.log(`  brief: ${dropRow.brief}`);
  console.log(`  rewards: ${(dropRow.rules?.rewards ?? []).map((r) => `${r.kind}: ${r.label}`).join(" | ")}`);
  for (const e of entryRows) console.log(`  entry ${e.id} gen ${e.generation} by ${e.author_id} · „${e.payload.name ?? ""}” · ${e.created_at}`);
  if (missing.length) throw new Error(`missing profiles (seed the accounts first): ${missing.join(", ")}`);
  if (!apply) { console.log("dry run: nothing written (add --apply)"); process.exit(0); }

  const dropCols = [["id", "uuid"], ["owner_id", "uuid"], ["type", "text"], ["title", "text"], ["brief", "text"],
    ["cover", "jsonb"], ["config", "jsonb"], ["rules", "jsonb"], ["status", "text"], ["opens_at", "timestamptz"],
    ["closes_at", "timestamptz"], ["closed_at", "timestamptz"], ["phase", "text"], ["final_shortlist", "uuid[]"],
    ["result", "jsonb"], ["result_note", "text"], ["is_live_real", "boolean"], ["made_real", "jsonb"], ["created_at", "timestamptz"]];
  const COVER_KEEP = ["kind", "video_path", "poster_path", "duration_s", "start_s", "sound", "cleared"];
  const setCol = (c) => c === "cover"
    ? `cover = coalesce(public.drops.cover, '{}'::jsonb) || (excluded.cover - array[${COVER_KEEP.map((k) => `'${k}'`).join(", ")}]::text[])`
    : `${c} = excluded.${c}`;
  const insert = (table, cols, rows, suffix) => sql.unsafe(
    `insert into ${table} (${cols.map(([c]) => c).join(", ")}) select ${cols.map(([c]) => c).join(", ")} from jsonb_to_recordset($1::text::jsonb) as x(${cols.map(([c, t]) => `${c} ${t}`).join(", ")}) ${suffix}`,
    [JSON.stringify(rows)]);
  await insert("public.drops", dropCols, [dropRow],
    `on conflict (id) do update set ${dropCols.slice(1).map(([c]) => setCol(c)).join(", ")}, final_votes_count = 0, entries_lock_at = null, final_started_at = null, final_closes_at = null`);
  const entryCols = [["id", "uuid"], ["drop_id", "uuid"], ["author_id", "uuid"], ["parent_id", "uuid"], ["root_id", "uuid"],
    ["generation", "int"], ["payload", "jsonb"], ["caption", "text"], ["ai_assisted", "boolean"], ["status", "text"], ["created_at", "timestamptz"]];
  for (const row of entryRows) {
    await insert("public.entries", entryCols, [row], `on conflict (id) do update set ${entryCols.slice(1).map(([c]) => `${c} = excluded.${c}`).join(", ")}, moderation = null`);
  }
  await sql`select public.recount_counters(${d.id}::uuid)`;
  const [after] = await sql`select id, status, entries_count, closes_at from public.drops where id = ${d.id}`;
  console.log(`written: ${JSON.stringify(after)}`);
} catch (e) {
  console.error(`FAILED: ${e.message}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}
