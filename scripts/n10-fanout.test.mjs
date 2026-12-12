// N-10 proof: open_drop by the most-followed account, timed, inside a transaction that is always
// rolled back (nothing persists, no load is written). Prints the time, the notifications made and
// the realtime broadcasts queued (one per follower, on topic user:<id>).
//   node scripts/n10-fanout.test.mjs [--max-ms=300] [--old]   (DATABASE_URL, else .env.local; staging)
// --old swaps the previous FOR EACH ROW trigger back in, inside the same rolled-back transaction.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.DATABASE_URL || fs.readFileSync(path.join(root, ".env.local"), "utf8").match(/^DATABASE_URL=(.*)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "");
const maxMs = Number(process.argv.find((a) => a.startsWith("--max-ms="))?.slice(9) ?? 300);
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
const ROLLBACK = new Error("rollback");
let result;
try {
  await sql.begin(async (tx) => {
    const [owner] = await tx`select p.id, p.handle, count(f.*)::int as followers from public.profiles p
      join public.follows f on f.followee_id = p.id group by p.id order by followers desc limit 1`;
        const before = 0;
    // --old: measure the previous per-row trigger in the same conditions (the swap is rolled back too).
    if (process.argv.includes("--old")) {
      await tx`drop trigger notifications_broadcast on public.notifications`;
      await tx`create trigger notifications_broadcast after insert on public.notifications for each row execute function app_private.broadcast_notification()`;
    }
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: owner.id, role: "authenticated" })}, true)`;
    await tx.unsafe("set local role authenticated");
    const config = { options: [{ id: "o1", label: "One" }, { id: "o2", label: "Two" }] };
    const rules = { owner_terms_accepted: true, decision: "crowd", rewards: [{ kind: "credit", label: "Credit in the clip" }] };
    const t0 = performance.now();
    const [drop] = await tx`select (d).id from (select public.open_drop('choice', 'Pick the encore', 'Fan-out timing probe, rolled back.',
      ${tx.json(config)}, ${tx.json(rules)}, '{}'::jsonb, null, true) d) x`;
    const ms = performance.now() - t0;
    // Server-side time of the same call (no network), on a second probe Drop in the same transaction.
    const t1 = performance.now();
    await tx`select 1`;
    const rtt = performance.now() - t1;
    const plan = await tx.unsafe(`explain (analyze, timing off, format text) select public.open_drop('choice', 'Pick the encore', 'Fan-out timing probe 2, rolled back.',
      '${JSON.stringify(config)}'::jsonb, '${JSON.stringify(rules)}'::jsonb, '{}'::jsonb, null, true)`);
    const serverMs = Number(/Execution Time: ([\d.]+) ms/.exec(plan.map((r) => r["QUERY PLAN"]).join("\n"))?.[1]);
    await tx.unsafe("reset role");
    const [{ n }] = await tx`select count(*)::int as n from public.notifications where drop_id = ${drop.id}`;
    const [{ after }] = await tx`select count(*)::int as after from realtime.messages where topic like 'user:%' and payload->>'drop_id' = ${drop.id}::text`;
    const [trigger] = await tx`select pg_get_triggerdef(t.oid) d from pg_trigger t
      where t.tgrelid = 'public.notifications'::regclass and t.tgname = 'notifications_broadcast'`;
    const [sample] = await tx`select topic, event, private, extension, payload->>'kind' as kind from realtime.messages
      where topic like 'user:%' and payload->>'drop_id' = ${drop.id}::text limit 1`;
    result = { owner: owner.handle, followers: owner.followers, ms: Math.round(ms), rtt: Math.round(rtt), serverMs: Math.round(serverMs), notifications: n, broadcasts: after - before, sample, trigger: trigger?.d };
    throw ROLLBACK;
  });
} catch (error) {
  if (error !== ROLLBACK) throw error;
}
await sql.end();
console.log(`trigger: ${result.trigger}`);
console.log(`open_drop by @${result.owner} (${result.followers} followers): ${result.serverMs} ms on the server (EXPLAIN ANALYZE); ${result.ms} ms seen by the client incl. a ~${result.rtt} ms round trip; ${result.notifications} notifications, ${result.broadcasts} broadcasts queued`);
console.log(`sample broadcast: ${JSON.stringify(result.sample)}`);
console.log("rolled back: nothing persisted");
const ok = result.serverMs < maxMs && result.notifications === result.followers && result.broadcasts === result.followers;
console.log(ok ? `PASS (< ${maxMs} ms, one notification and one broadcast per follower)` : `FAIL (target < ${maxMs} ms, ${result.followers} notifications and broadcasts)`);
process.exit(ok ? 0 : 1);
