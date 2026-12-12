// Test for C3-06 against the database in DATABASE_URL (staging), inside a transaction that is
// always rolled back: drop two seeded Drops from the "plan", one that real users touched and one
// they did not, run the loader's real pruneStale, and check that only the untouched one is gone
// and that no real user's row disappeared.   node scripts/seed/prune.test.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { pruneStale } from "./prune.mjs";
import { SEED_PREFIX } from "./plan.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const url = process.env.DATABASE_URL || fs.readFileSync(path.join(root, ".env.local"), "utf8").match(/^DATABASE_URL=(.*)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "");
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
const like = `${SEED_PREFIX}%`;
const ROLLBACK = new Error("rollback");
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${what}`); };

const realCounts = (tx) => tx`select
  (select count(*) from public.entries where id::text not like ${like})::int as entries,
  (select count(*) from public.votes where voter_id::text not like ${like})::int as votes,
  (select count(*) from public.drop_participants where user_id::text not like ${like})::int as participants,
  (select count(*) from public.profiles where id::text not like ${like})::int as profiles`;

try {
  await sql.begin(async (tx) => {
    await tx.unsafe("set local statement_timeout = 0");
    const [touched] = await tx`select d.id, d.title from public.drops d where d.id::text like ${like}
      and exists (select 1 from public.entries e where e.drop_id = d.id and e.id::text not like ${like}) limit 1`;
    const [untouched] = await tx`select d.id, d.title from public.drops d where d.id::text like ${like}
      and not exists (select 1 from public.entries e where e.drop_id = d.id and e.id::text not like ${like})
      and not exists (select 1 from public.votes v where v.drop_id = d.id and v.voter_id::text not like ${like})
      and not exists (select 1 from public.drop_participants p where p.drop_id = d.id and p.user_id::text not like ${like})
      and not exists (select 1 from public.shares s where s.drop_id = d.id and s.id::text not like ${like})
      and not exists (select 1 from public.comments c where c.author_id::text not like ${like} and c.target_kind = 'drop' and c.target_id = d.id)
      and not exists (select 1 from public.likes l where l.user_id::text not like ${like} and l.target_kind = 'drop' and l.target_id = d.id)
      and not exists (select 1 from public.entries e join public.likes l on l.target_kind = 'entry' and l.target_id = e.id
                      where e.drop_id = d.id and l.user_id::text not like ${like})
      and not exists (select 1 from public.entries e join public.comments c on c.target_kind = 'entry' and c.target_id = e.id
                      where e.drop_id = d.id and c.author_id::text not like ${like}) limit 1`;
    if (!touched || !untouched) throw new Error(`need one touched and one untouched seeded Drop (touched: ${!!touched}, untouched: ${!!untouched})`);
    console.log(`touched by real users: ${touched.title}\nuntouched: ${untouched.title}`);

    const gone = [touched.id, untouched.id];
    const dropIds = (await tx`select id from public.drops where id::text like ${like} and not (id = any(${gone}::uuid[]))`).map((r) => r.id);
    const entryIds = (await tx`select id from public.entries where id::text like ${like} and not (drop_id = any(${gone}::uuid[]))`).map((r) => r.id);
    const userIds = (await tx`select id from auth.users where id::text like ${like}`).map((r) => r.id);
    const before = (await realCounts(tx))[0];

    const result = await pruneStale(tx, { like, dropIds, entryIds, userIds });

    const after = (await realCounts(tx))[0];
    const exists = async (id) => (await tx`select 1 from public.drops where id = ${id}`).length === 1;
    check(await exists(touched.id), `the Drop real users touched is kept (${result.touchedDrops.length} kept)`);
    check(!(await exists(untouched.id)), "the untouched stale Drop is deleted");
    check(after.entries === before.entries, `real users' entries unchanged (${before.entries} → ${after.entries})`);
    check(after.votes === before.votes, `real users' votes unchanged (${before.votes} → ${after.votes})`);
    check(after.participants === before.participants, `real participants unchanged (${before.participants} → ${after.participants})`);
    check(after.profiles === before.profiles, `real profiles unchanged (${before.profiles} → ${after.profiles})`);
    throw ROLLBACK;
  });
} catch (error) {
  if (error !== ROLLBACK) { console.error(error.message); failed++; }
}
await sql.end();
console.log(failed ? `${failed} failed (rolled back)` : "all passed (rolled back, nothing changed)");
process.exit(failed ? 1 : 0);
