// "Every entry is checked to fit the Drop" becomes the default (13 Dec, src/ai/fit.ts): a Drop with
// no quality bar already reads as "checked" in the app; this script moves the Drops that carry an
// explicit "open" (the old default of the open flow) to the default (the key is removed: fit is
// judged, the type's stricter rules stay off as before). Owners can switch back in the Run panel.
// One bounded UPDATE per Drop, ids listed first; --undo puts "open" back on the marked ones.
//
//   node scripts/seed/fit-default.mjs [--env=drops|drops-staging]            dry run: lists what changes
//   node scripts/seed/fit-default.mjs [--env=drops|drops-staging] --apply    removes the explicit "open" (fit judged)
//   node scripts/seed/fit-default.mjs [--env=...] --undo --apply             back to "open" (marked ones only)
//   --env=X  the database of ops/.env.X (drops = prod); default DATABASE_URL, else .env.local
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = new Map(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? true]; }));
const APPLY = args.has("apply");
const UNDO = args.has("undo");
const MARK = "fit-default-2026-12-13";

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

const sql = postgres(DATABASE_URL, { max: 1, idle_timeout: 5, connect_timeout: 15 });
try {
  await sql`set statement_timeout = '15s'`;
  const rows = UNDO
    ? await sql`select d.id, d.type, d.status, d.title, p.handle from drops d left join profiles p on p.id = d.owner_id
                where d.config->>'fit_default' = ${MARK} order by d.created_at`
    : await sql`select d.id, d.type, d.status, d.title, p.handle from drops d left join profiles p on p.id = d.owner_id
                where d.config->>'quality_bar' = 'open' and d.hidden_at is null and d.status in ('draft', 'scheduled', 'live')
                order by d.created_at`;
  const [none] = await sql`select count(*)::int n from drops where hidden_at is null and status in ('draft', 'scheduled', 'live') and not (config ? 'quality_bar')`;
  console.log(`fit-default · ${REF} · ${UNDO ? "UNDO" : "explicit open → default"} · ${APPLY ? "APPLY" : "DRY RUN"}`);
  console.log(`${none.n} accepting Drops have no quality bar: they already read as "checked" (fit judged).`);
  for (const r of rows) console.log(`  ${r.id}  ${r.type.padEnd(10)} ${r.status.padEnd(9)} @${r.handle ?? "?"}  ${r.title}`);
  console.log(`${rows.length} Drop(s) ${UNDO ? "go back to open" : "explicitly open: move to the default (fit judged)"}.`);
  if (APPLY) {
    let n = 0;
    for (const r of rows) {
      const done = UNDO
        ? await sql`update drops set config = (config - 'fit_default') || jsonb_build_object('quality_bar', 'open') where id = ${r.id} and config->>'fit_default' = ${MARK} returning id`
        : await sql`update drops set config = (config - 'quality_bar') || jsonb_build_object('fit_default', ${MARK}::text) where id = ${r.id} and config->>'quality_bar' = 'open' returning id`;
      n += done.length;
    }
    console.log(`updated ${n}.`);
  } else console.log("dry run: nothing changed (add --apply).");
} finally {
  await sql.end();
}
