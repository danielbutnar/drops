/**
 * After the lyric cut (no-lines.mjs), two kinds of rows still advertise something that isn't real
 * (social bar S13 / Q16 / Q37):
 *
 * 1. Staging test-run leftovers: Drops that smoke and demo rehearsals made real from guest
 *    accounts, with the canned proof "Recorded for the album: the fans' line is in verse 2."
 *    They are hidden (drops.hidden_at, the same reversible switch as no-lines) and their guest
 *    owners are marked is_test, so they leave every public shelf and count. Only guest accounts
 *    (handle like adjective-animal-1234) are touched, never a seeded or real account.
 * 2. Emptied owners: the five fictional owners whose only Drops were line Drops now have an empty
 *    page. They are unlisted (profiles.is_test: out of search, Discover, suggestions and counts);
 *    the page still opens by its link. Owners that have a visible Drop again are left alone.
 *
 * usage: node scripts/seed/tidy-leftovers.mjs [--env=drops-staging|drops] [--apply] [--undo]
 *   dry run by default; --apply writes; --undo --apply reverses exactly what this script set.
 *   Without --env it uses DATABASE_URL or .env.local (staging). Prints only the project ref.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = new Map(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? true]; }));
const APPLY = args.has("apply");
const UNDO = args.has("undo");
const NOTE = "tidy-2026-12-13: test-run leftover (canned proof text)";
const CANNED = "Recorded for the album: the fans' line is in verse 2.";
const GUEST = "^[a-z]+-[a-z]+-[0-9]{3,5}$";
const EMPTIED = ["fccometa", "pescarusfilms", "anamariasec", "noravant", "zeta21"];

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
console.log(`tidy-leftovers · project ${REF} · ${UNDO ? "undo" : "tidy"} · ${APPLY ? "APPLY" : "DRY RUN (pass --apply to change it)"}`);

const sql = postgres(DATABASE_URL, { max: 1, idle_timeout: 5, prepare: false, onnotice: () => {} });
try {
  await sql.begin(async (tx) => {
    await tx`set local statement_timeout = '20s'`;
    await tx`set local lock_timeout = '5s'`;
    if (UNDO) {
      const drops = await tx`select d.id, o.handle from public.drops d join public.profiles o on o.id = d.owner_id where d.hidden_note = ${NOTE}`;
      console.log(`undo: ${drops.length} leftover Drops to show again (${[...new Set(drops.map((d) => d.handle))].join(", ") || "none"})`);
      if (APPLY && drops.length) {
        await tx`update public.drops set hidden_at = null, hidden_note = null where hidden_note = ${NOTE}`;
        await tx`update public.profiles set is_test = false where handle in ${tx([...new Set(drops.map((d) => d.handle))])} and handle ~ ${GUEST}`;
      }
      const owners = await tx`select handle from public.profiles where handle in ${tx(EMPTIED)} and is_test`;
      console.log(`undo: ${owners.length} owners to list again (${owners.map((o) => o.handle).join(", ") || "none"})`);
      if (APPLY && owners.length) await tx`update public.profiles set is_test = false where handle in ${tx(EMPTIED)}`;
    } else {
      // 1. Test-run leftovers: made real by a guest account with the canned proof text.
      const left = await tx`
        select d.id, d.type, d.title, o.handle, o.is_test, d.hidden_at is not null as hidden
        from public.drops d join public.profiles o on o.id = d.owner_id
        where d.status = 'made_real' and d.made_real->>'text' = ${CANNED} and o.handle ~ ${GUEST}
        order by o.handle`;
      console.log(`\n1. test-run leftovers (made real, canned proof, guest owner): ${left.length}`);
      for (const d of left) console.log(`   ${d.hidden ? "hidden " : "HIDE   "} @${d.handle} ${d.type} "${d.title}"${d.is_test ? " (owner is_test)" : ""}`);
      const toHide = left.filter((d) => !d.hidden).map((d) => d.id);
      const owners = [...new Set(left.filter((d) => !d.is_test).map((d) => d.handle))];
      if (APPLY && toHide.length) await tx`update public.drops set hidden_at = now(), hidden_note = ${NOTE} where id in ${tx(toHide)} and hidden_at is null`;
      if (APPLY && owners.length) await tx`update public.profiles set is_test = true where handle in ${tx(owners)} and handle ~ ${GUEST}`;
      console.log(`   → ${toHide.length} to hide, ${owners.length} guest owners to mark is_test`);

      // 2. Emptied owners: unlist only while they have no visible Drop.
      const rows = await tx`
        select o.handle, o.is_test,
               (select count(*)::int from public.drops d where d.owner_id = o.id and d.hidden_at is null and d.status <> 'draft') as visible,
               (select count(*)::int from public.drops d where d.owner_id = o.id and d.hidden_at is not null) as hidden
        from public.profiles o where o.handle in ${tx(EMPTIED)} order by o.handle`;
      console.log(`\n2. emptied owners: ${rows.length} of ${EMPTIED.length} found`);
      for (const r of rows) console.log(`   ${r.visible > 0 ? "keep   " : r.is_test ? "unlisted" : "UNLIST "} @${r.handle} · ${r.visible} visible, ${r.hidden} hidden Drops`);
      const unlist = rows.filter((r) => r.visible === 0 && !r.is_test).map((r) => r.handle);
      if (APPLY && unlist.length) await tx`update public.profiles set is_test = true where handle in ${tx(unlist)}`;
      console.log(`   → ${unlist.length} to unlist`);
    }
    if (!APPLY) throw Object.assign(new Error("dry run"), { dry: true });
  });
  console.log("\napplied.");
} catch (e) {
  if (!e.dry) throw e;
  console.log("\ndry run: nothing changed.");
} finally {
  await sql.end({ timeout: 5 });
}
