// Applies every migration and the minimal seed to an in-process Postgres (PGlite) with a stub of
process.on("unhandledRejection", (e) => { console.error("ERROR:", e?.message ?? e, e?.where ?? ""); process.exit(1); });
process.on("uncaughtException", (e) => { console.error("ERROR:", e?.message ?? e, e?.where ?? ""); process.exit(1); });
// Supabase's auth schema and roles, then drives the RPCs the way the app does:
// `set role authenticated` + request.jwt.claims, so GRANTs and RLS are really exercised.
//
//   pnpm db:test
//
// It proves the SQL, the rules and the permissions. It does not prove Supabase Auth or Realtime.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = new PGlite({ extensions: { pgcrypto } });

let passed = 0;
const failures = [];
function ok(cond, label) {
  if (cond) passed += 1;
  else failures.push(label);
  console.log(`${cond ? "  ok  " : "  FAIL"} ${label}`);
}
function eq(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  ok(a === e, a === e ? label : `${label} (expected ${e}, got ${a})`);
}

// --- Supabase stub: roles, auth schema, permissive default privileges (the worst case) ---------
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create schema extensions;
  create extension pgcrypto with schema extensions;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text unique,
    encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb,
    raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz,
    confirmation_token text, email_change text, email_change_token_new text, recovery_token text
  );
  create table auth.identities (
    id uuid primary key, user_id uuid references auth.users (id) on delete cascade,
    provider_id text, identity_data jsonb, provider text, last_sign_in_at timestamptz,
    created_at timestamptz, updated_at timestamptz
  );
  create function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
  $$;
  create schema storage;
  create table storage.buckets (
    id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
  grant usage on schema public, auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`);

const migrationsDir = path.join(root, "supabase", "migrations");
const migrations = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
for (const file of migrations) {
  const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  try {
    await db.exec(sql);
  } catch (e) {
    const pos = Number(e?.position ?? 0);
    console.error(`FAILED : ${e?.message}`);
    if (pos > 0) console.error(`near: ${JSON.stringify(sql.slice(Math.max(0, pos - 200), pos + 100))}`);
    process.exit(1);
  }
  console.log(`applied ${file}`);
}
await db.exec(fs.readFileSync(path.join(root, "supabase", "seed", "minimal.sql"), "utf8"));
await db.exec(fs.readFileSync(path.join(root, "supabase", "seed", "minimal.sql"), "utf8"));
console.log("loaded supabase/seed/minimal.sql twice (idempotent)\n");
// The posting rate (4 entries a minute per person) is real-time; this suite posts faster than a
// person, so it runs without it. The moderation pass (the server's "ok" for the exact text) is
// tested on its own in "security 4"; the other sections publish without one.
await db.exec(`alter table public.entries disable trigger entries_rate_limit;
  alter table public.comments disable trigger comments_rate_limit;
  alter table public.entries disable trigger entries_require_pass;
  alter table public.comments disable trigger comments_require_pass;`);

// --- helpers -----------------------------------------------------------------------------------
async function q(sql, params = []) {
  return (await db.query(sql, params)).rows;
}
async function one(sql, params = []) {
  return (await q(sql, params))[0];
}
/** Runs fn as a signed-in user (role authenticated) or as anon when userId is null. */
async function as(userId, fn) {
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [
    userId ? JSON.stringify({ sub: userId, role: "authenticated" }) : "",
  ]);
  await db.exec(`set role ${userId ? "authenticated" : "anon"}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
/** Calls a public RPC with named args; returns the single value. */
async function rpc(userId, name, args = {}) {
  const keys = Object.keys(args);
  const list = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
  const params = keys.map((k) => {
    const v = args[k];
    return v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v;
  });
  return as(userId, async () => (await one(`select public.${name}(${list}) as r`, params)).r);
}
async function fails(promise, code, label) {
  try {
    await promise;
    ok(false, `${label} (expected ${code}, but it succeeded)`);
  } catch (e) {
    const msg = String(e?.message ?? e);
    ok(msg.includes(code), msg.includes(code) ? label : `${label} (expected ${code}, got "${msg}")`);
  }
}
let userSeq = 0;
async function mkUser(handle, kind = "fan", extra = {}) {
  userSeq += 1;
  const id = `aaaa0000-0000-4000-8000-${String(userSeq).padStart(12, "0")}`;
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${handle}@t.local`]);
  await db.query(
    `insert into public.profiles (id, handle, display_name, kind, city, country_code, consent_insights)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [id, handle, handle, kind, extra.city ?? null, extra.cc ?? null, extra.consent ?? false],
  );
  return id;
}
const T = { p_terms_accepted: true };
const entry = (uid, dropId, payload, parent = null) =>
  rpc(uid, "create_entry", { p_drop_id: dropId, p_payload: payload, p_parent_id: parent, ...T });
/** Composite-returning RPCs come back as a tuple string in PGlite; re-read the row instead. */
const dropRow = (id) => one(`select * from public.drops where id = $1`, [id]);
async function newEntry(uid, dropId, payload, parent = null) {
  await entry(uid, dropId, payload, parent);
  return one(
    `select * from public.entries where drop_id = $1 and author_id = $2 order by created_at desc, generation desc limit 1`,
    [dropId, uid],
  );
}
async function openDrop(uid, rules, type = "choice") {
  await rpc(uid, "open_drop", {
    p_type: type, p_title: `Drop ${Math.random().toString(36).slice(2, 8)}`, p_brief: "Pick one.",
    p_config: { options: ["A", "B"] }, p_rules: { owner_terms_accepted: true, ...rules },
  });
  return one(`select * from public.drops where owner_id = $1 order by created_at desc limit 1`, [uid]);
}

// --- 0. structure ------------------------------------------------------------------------------
console.log("structure");
const noRls = await q(
  `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
);
eq(noRls.map((r) => r.relname), [], "every public table has RLS enabled");
const seedDrop = await dropRow("5eed0000-0000-4000-8000-0000000000d1");
eq([seedDrop.entries_count, seedDrop.remixes_count, seedDrop.participants_count], [3, 1, 2],
  "minimal seed: 3 entries, 1 remix, 2 participants after recount");
const seedRemix = await one(`select generation, root_id, parent_id from public.entries where id = '5eed0000-0000-4000-8000-0000000000e3'`);
eq([seedRemix.generation, seedRemix.root_id === seedRemix.parent_id], [1, true], "minimal seed: remix is generation 1 under its root");

const owner = await mkUser("brand_owner", "brand");
const artist = await mkUser("artist_owner", "artist");
const F = [];
for (let i = 1; i <= 9; i += 1) {
  F.push(await mkUser(`fan_${i}`, "fan", i === 5 ? { city: "Iasi", cc: "RO", consent: true } : { city: "Cluj", cc: "RO" }));
}
const [f1, f2, f3, f4, f5, f6, f7, f8, f9] = F;

// --- 1. permissions ----------------------------------------------------------------------------
console.log("\npermissions");
const crowd = await openDrop(owner, {
  vote_threshold: 2,
  rewards: [
    { label: "Prize", kind: "cash", amount: 1000, shared_along_chain: true },
    { label: "Two tickets", kind: "tickets", shared_along_chain: false },
  ],
  credit: "Called by @handle",
});
eq([crowd.status, crowd.rules.decision, crowd.phase], ["live", "crowd", "open"], "open_drop: live, crowd by default for a brand");
ok((await one(`select count(*)::int as n from public.drop_tallies where drop_id = $1`, [crowd.id])).n === 1, "open_drop creates the tally row");
await fails(rpc(null, "cast_vote", { p_entry_id: "5eed0000-0000-4000-8000-0000000000e1" }), "permission denied", "anon cannot call cast_vote");
await fails(rpc(null, "open_drop", { p_type: "choice", p_title: "x", p_brief: "y" }), "permission denied", "anon cannot call open_drop");
await fails(rpc(f1, "recount_counters", {}), "permission denied", "users cannot call recount_counters");
await fails(as(null, () => q(`select * from public.votes`)), "permission denied", "anon cannot read votes");
await fails(as(f1, () => q(`select * from public.blocked_terms`)), "permission denied", "users cannot read blocked_terms");
await fails(as(f1, () => q(`insert into public.entries (drop_id, author_id) values ($1, $2)`, [crowd.id, f1])), "permission denied", "users cannot insert entries directly");
await fails(as(f1, () => q(`update public.drops set status = 'closed' where id = $1`, [crowd.id])), "permission denied", "users cannot update drops directly");
await fails(as(f1, () => q(`update public.profiles set verified = true where id = $1`, [f1])), "permission denied", "users cannot set verified on their profile");
await fails(as(f1, () => q(`update public.profiles set followers_count = 999 where id = $1`, [f1])), "permission denied", "users cannot edit their counters");
await as(f1, () => q(`update public.profiles set bio = 'hello' where id = $1`, [f1]));
eq((await one(`select bio from public.profiles where id = $1`, [f1])).bio, "hello", "users can edit their own bio");
await as(f1, () => q(`update public.profiles set bio = 'hacked' where id = $1`, [f2]));
eq((await one(`select bio from public.profiles where id = $1`, [f2])).bio, "", "users cannot edit someone else's profile (RLS)");
ok((await as(null, () => q(`select id from public.drops where id = $1`, [crowd.id]))).length === 1, "anon can read a live Drop");
ok((await as(null, () => one(`select public.get_drop_state($1) as r`, [crowd.id]))).r.title === crowd.title, "anon can read get_drop_state");

// --- 2. entries, remix chain, votes ------------------------------------------------------------
console.log("\nentries, remixes, votes (crowd)");
await fails(rpc(f1, "create_entry", { p_drop_id: crowd.id, p_payload: { option: "A" } }), "terms_required", "create_entry needs the terms ticked");
const e1 = await newEntry(f1, crowd.id, { option: "A" });
eq([e1.generation, e1.root_id === e1.id, e1.parent_id], [0, true, null], "root entry: generation 0, root_id = id");
await fails(entry(f2, crowd.id, { option: "A" }, e1.id), "remix_identical", "a remix must differ from its parent");
const e2 = await newEntry(f2, crowd.id, { option: "A", why: "louder" }, e1.id);
const e3 = await newEntry(f3, crowd.id, { option: "A", why: "louder, with strings" }, e2.id);
const e4 = await newEntry(f4, crowd.id, { option: "A", why: "louder, with strings and a choir" }, e3.id);
eq([e2.generation, e3.generation, e4.generation], [1, 2, 3], "remix generations 1, 2, 3");
eq([e2.root_id, e3.root_id, e4.root_id], [e1.id, e1.id, e1.id], "root_id inherited down the chain");
eq((await one(`select count(*)::int as n from public.notifications where user_id = $1 and kind = 'remix' and actor_id = $2`, [f1, f2])).n, 1, "parent author notified of the remix");
eq((await one(`select remixes_count from public.entries where id = $1`, [e1.id])).remixes_count, 1, "parent remixes_count bumped");

await fails(rpc(f1, "cast_vote", { p_entry_id: e1.id }), "own_entry", "no voting on your own entry");
const v1 = await rpc(f5, "cast_vote", { p_entry_id: e4.id, p_ref_entry_id: e4.id });
eq([v1.voted, v1.entry_votes, v1.votes_left, v1.tally.votes_count], [true, 1, 2, 1], "cast_vote returns entry votes, votes left and the tally");
const v1again = await rpc(f5, "cast_vote", { p_entry_id: e4.id });
eq([v1again.voted, v1again.votes_left], [true, 2], "double tap is idempotent");
await rpc(f5, "cast_vote", { p_entry_id: e1.id });
await rpc(f5, "cast_vote", { p_entry_id: e2.id });
await fails(rpc(f5, "cast_vote", { p_entry_id: e3.id }), "no_votes_left", "votes_per_user (3) enforced");
const un = await rpc(f5, "unvote", { p_entry_id: e1.id });
eq([un.voted, un.votes_left, un.entry_votes], [false, 1, 0], "unvote gives the vote back");
await rpc(f6, "cast_vote", { p_entry_id: e4.id });
const voteRow = await one(`select city, country_code, ref_entry_id from public.votes where voter_id = $1 and entry_id = $2`, [f5, e4.id]);
eq([voteRow.city, voteRow.country_code, voteRow.ref_entry_id], ["Iasi", "RO", e4.id], "vote stores city (with consent) and the ref entry");
const voteRow6 = await one(`select city, country_code from public.votes where voter_id = $1`, [f6]);
eq([voteRow6.city, voteRow6.country_code], [null, null], "no city on a vote without consent");
eq((await as(f6, () => q(`select id from public.votes`))).length, 1, "a user reads only their own votes (RLS)");
eq((await as(owner, () => q(`select id from public.votes where drop_id = $1`, [crowd.id]))).length, 0, "the Drop owner cannot read individual votes");
const tally = await as(null, () => one(`select public.get_drop_tally($1) as r`, [crowd.id]));
eq([tally.r.votes_count, tally.r.entry_votes[e4.id], tally.r.entries_count, tally.r.participants_count], [3, 2, 4, 6], "tally: 3 votes, 2 on the leader, 4 entries, 6 participants");

// --- 3. social ---------------------------------------------------------------------------------
console.log("\nlikes, follows, comments, onboarding");
const l1 = await rpc(f5, "toggle_like", { p_target_kind: "entry", p_target_id: e4.id });
const l2 = await rpc(f5, "toggle_like", { p_target_kind: "entry", p_target_id: e4.id });
const l3 = await rpc(f5, "toggle_like", { p_target_kind: "entry", p_target_id: e4.id });
eq([l1.liked, l1.likes_count, l2.liked, l2.likes_count, l3.likes_count], [true, 1, false, 0, 1], "toggle_like flips and counts");
eq((await one(`select count(*)::int as n from public.notifications where user_id = $1 and kind = 'like'`, [f4])).n, 1, "one like notification despite re-liking");
const fo = await rpc(f5, "toggle_follow", { p_followee_id: owner });
eq([fo.following, fo.followers_count], [true, 1], "toggle_follow follows and counts");
await fails(rpc(f5, "toggle_follow", { p_followee_id: f5 }), "invalid_input", "cannot follow yourself");
await rpc(f5, "add_comment", { p_target_kind: "entry", p_target_id: e4.id, p_body: "This one." });
eq((await one(`select comments_count from public.entries where id = $1`, [e4.id])).comments_count, 1, "add_comment bumps comments_count");
await db.exec(`insert into public.blocked_terms (term) values ('badword')`);
await rpc(f5, "add_comment", { p_target_kind: "entry", p_target_id: e4.id, p_body: "what a BadWord" });
const held = await one(`select status from public.comments where body = 'what a BadWord'`);
eq([held.status, (await one(`select comments_count from public.entries where id = $1`, [e4.id])).comments_count], ["pending", 1], "blocklisted comment is held and not counted");
eq((await as(f6, () => q(`select id from public.comments where target_id = $1`, [e4.id]))).length, 1, "held comment is invisible to others");
const ob = await rpc(f9, "complete_onboarding", { p_interests: ["music", "brands"], p_city: "Timisoara", p_country_code: "ro", p_consent_insights: true });
const f9p = await one(`select city, country_code, consent_insights, following_count, onboarded_at is not null as done from public.profiles where id = $1`, [f9]);
eq([ob.followed, f9p.city, f9p.country_code, f9p.consent_insights, f9p.following_count, f9p.done], [2, "Timisoara", "RO", true, 2, true], "complete_onboarding saves city/consent and auto-follows (test accounts excluded)");
await as(f5, () => q(`insert into public.shares (user_id, entry_id, kind) values ($1, $2, 'entry_clip')`, [f5, e4.id]));
await fails(as(f5, () => q(`insert into public.shares (user_id, entry_id, kind) values ($1, $2, 'entry_clip')`, [f6, e4.id])), "row-level security", "a share cannot be attributed to someone else");
ok((await one(`select ref_code from public.shares where user_id = $1`, [f5])).ref_code.length === 10, "share gets a ref_code");

// --- 4. close (crowd) + made real + credits ------------------------------------------------------
console.log("\nclose (crowd), made real, credit split");
await fails(rpc(f1, "close_drop", { p_drop_id: crowd.id }), "not_owner", "only the owner closes");
await fails(rpc(owner, "mark_made_real", { p_drop_id: crowd.id, p_proof: { kind: "release", text: "Out now" } }), "invalid_state", "made real needs a closed Drop with a winner");
await fails(rpc(owner, "start_final", { p_drop_id: crowd.id }), "invalid_state", "start_final only for live_final Drops");
await rpc(owner, "close_drop", { p_drop_id: crowd.id });
let d = await dropRow(crowd.id);
eq([d.status, d.winner_entry_id, d.result.decided_by], ["closed", e4.id, "open_votes"], "crowd: most votes wins when the threshold is reached");
eq((await one(`select count(*)::int as n from public.notifications where user_id = $1 and kind = 'winner'`, [f4])).n, 1, "winner notified");
await fails(rpc(f7, "cast_vote", { p_entry_id: e1.id }), "drop_not_live", "no votes after close");
await fails(entry(f7, crowd.id, { option: "B" }), "drop_not_live", "no entries after close");
await fails(rpc(f1, "mark_made_real", { p_drop_id: crowd.id, p_proof: { kind: "release", text: "Out now" } }), "not_owner", "only the owner marks made real");
await fails(rpc(owner, "mark_made_real", { p_drop_id: crowd.id, p_proof: { kind: "magic", text: "Out now" } }), "invalid_input", "proof kind validated");
await rpc(owner, "mark_made_real", { p_drop_id: crowd.id, p_proof: { kind: "release", text: "Played as the encore", url: "https://example.com/proof" } });
d = await dropRow(crowd.id);
eq([d.status, d.made_real.kind, typeof d.made_real.at], ["made_real", "release", "string"], "made real stores the proof");
const credits = await q(`select e.generation, c.role, c.share_pct::float8 as share, c.rewards from public.credits c join public.entries e on e.id = c.entry_id where c.drop_id = $1 order by e.generation desc`, [crowd.id]);
eq(credits.map((c) => [c.generation, c.role, c.share]), [[3, "winner", 50], [2, "chain", 12.5], [1, "chain", 12.5], [0, "chain", 25]], "split: winner 50, root 25, the middle shares 25");
eq(credits.reduce((s, c) => s + c.share, 0), 100, "shares sum to 100");
eq(credits.map((c) => c.rewards.map((r) => `${r.kind}:${r.amount ?? "-"}`).join("|")), ["cash:500|tickets:-", "cash:125", "cash:125", "cash:250"], "shared cash splits by share; tickets go to the winner only");
eq((await one(`select count(*)::int as n from public.notifications where drop_id = $1 and kind = 'made_real'`, [crowd.id])).n, 6, "every participant (4 authors + 2 voters) gets the made-real notification");
eq((await one(`select count(*)::int as n from public.notifications where drop_id = $1 and kind = 'credit'`, [crowd.id])).n, 4, "each chain author gets a credit notification");
await fails(rpc(owner, "mark_made_real", { p_drop_id: crowd.id, p_proof: { kind: "release", text: "Again" } }), "invalid_state", "made real happens once");
eq(await rpc(f5, "mark_notifications_seen", { p_ids: null }) >= 1, true, "mark_notifications_seen marks own notifications");
eq((await as(null, () => one(`select public.get_drop_state($1) as r`, [crowd.id]))).r.got_it, 1, "state: one phone got the made-real notification");
eq(await rpc(f5, "mark_notifications_read", {}) >= 1, true, "mark_notifications_read marks own notifications");
eq((await as(f6, () => q(`select id from public.notifications`))).every((n) => n), true, "notifications readable by their owner");
eq((await as(f6, () => q(`select id from public.notifications where user_id <> $1`, [f6]))).length, 0, "nobody reads another user's notifications");

// two generations = 50/50, single = 100, threshold not reached = no winner
const two = await openDrop(owner, { vote_threshold: 1 });
const t1 = await newEntry(f1, two.id, { option: "A" });
const t2 = await newEntry(f2, two.id, { option: "B" }, t1.id);
await rpc(f3, "cast_vote", { p_entry_id: t2.id });
await rpc(owner, "close_drop", { p_drop_id: two.id });
await rpc(owner, "mark_made_real", { p_drop_id: two.id, p_proof: { kind: "announcement", text: "Announced" } });
eq((await q(`select share_pct::float8 as s from public.credits where drop_id = $1 order by role desc`, [two.id])).map((r) => r.s), [50, 50], "two generations: 50 / 50");
const solo = await openDrop(owner, { vote_threshold: 1 });
const s1 = await newEntry(f1, solo.id, { option: "A" });
await rpc(f3, "cast_vote", { p_entry_id: s1.id });
await rpc(owner, "close_drop", { p_drop_id: solo.id });
await rpc(owner, "mark_made_real", { p_drop_id: solo.id, p_proof: { kind: "announcement", text: "Announced" } });
eq((await q(`select share_pct::float8 as s from public.credits where drop_id = $1`, [solo.id])).map((r) => r.s), [100], "no ancestors: 100");
const quiet = await openDrop(owner, { vote_threshold: 5 });
const q1 = await newEntry(f1, quiet.id, { option: "A" });
await rpc(f3, "cast_vote", { p_entry_id: q1.id });
await rpc(owner, "close_drop", { p_drop_id: quiet.id });
d = await dropRow(quiet.id);
eq([d.status, d.winner_entry_id, d.result.reason, d.result_note], ["closed", null, "threshold_not_reached", "Closed without a winner: no entry reached 5 votes"], "below vote_threshold: closed with no winner, and it says why");
const locked = await openDrop(owner, { vote_threshold: 1 });
const lk1 = await newEntry(f1, locked.id, { option: "A" });
await fails(rpc(f2, "lock_entries", { p_drop_id: locked.id }), "not_owner", "only the owner locks entries");
await rpc(owner, "lock_entries", { p_drop_id: locked.id });
await fails(entry(f2, locked.id, { option: "B" }), "entries_locked", "entries lock while the Drop stays live");
eq((await rpc(f3, "cast_vote", { p_entry_id: lk1.id })).voted, true, "open voting continues after entries lock");
await rpc(f1, "create_entry", { p_drop_id: solo.id, p_payload: { option: "Z" }, p_terms_accepted: true, p_ai_assisted: true }).catch(() => {});
const ai = await openDrop(owner, {});
await rpc(f1, "create_entry", { p_drop_id: ai.id, p_payload: { option: "Z" }, p_terms_accepted: true, p_ai_assisted: true });
eq((await one(`select ai_assisted from public.entries where drop_id = $1`, [ai.id])).ai_assisted, true, "ai_assisted is stored on the entry");

// --- 5. artist_pick ------------------------------------------------------------------------------
console.log("\nartist_pick");
const pick = await openDrop(artist, { shortlist_size: 2 });
eq(pick.rules.decision, "artist_pick", "artist-owned Drops default to artist_pick");
const p1 = await newEntry(f1, pick.id, { option: "A" });
const p2 = await newEntry(f2, pick.id, { option: "B" });
const p3 = await newEntry(f3, pick.id, { option: "C" });
await rpc(f5, "cast_vote", { p_entry_id: p2.id });
await rpc(f6, "cast_vote", { p_entry_id: p2.id });
await rpc(f7, "cast_vote", { p_entry_id: p1.id });
await rpc(artist, "close_drop", { p_drop_id: pick.id });
d = await dropRow(pick.id);
eq([d.status, d.final_shortlist], ["finalists", [p2.id, p1.id]], "first close shortlists the top 2 by votes");
await fails(rpc(f8, "cast_vote", { p_entry_id: p1.id }), "drop_not_live", "no open votes while the artist is picking");
await fails(rpc(artist, "close_drop", { p_drop_id: pick.id, p_winner_entry_id: p3.id }), "not_finalist", "the artist can only pick from the shortlist");
await rpc(artist, "close_drop", { p_drop_id: pick.id, p_winner_entry_id: p1.id });
d = await dropRow(pick.id);
eq([d.status, d.winner_entry_id, d.result.decided_by], ["closed", p1.id, "artist"], "the artist's pick wins, even with fewer votes");

// --- 6. live_final -------------------------------------------------------------------------------
console.log("\nlive_final");
async function finalDrop(minVotes) {
  const fd = await openDrop(owner, { decision: "live_final", final_min_votes: minVotes });
  const a = await newEntry(f1, fd.id, { option: "A" });
  const b = await newEntry(f2, fd.id, { option: "B" });
  const c = await newEntry(f3, fd.id, { option: "C" });
  const dd = await newEntry(f4, fd.id, { option: "D" });
  await rpc(f5, "cast_vote", { p_entry_id: a.id });
  await rpc(f6, "cast_vote", { p_entry_id: a.id });
  await rpc(f7, "cast_vote", { p_entry_id: b.id });
  await rpc(f8, "cast_vote", { p_entry_id: c.id });
  return { fd, a, b, c, dd };
}
{
  const { fd, a, b, c, dd } = await finalDrop(3);
  eq(fd.final_min_votes, 3, "final_min_votes taken from the rules");
  await fails(rpc(f5, "cast_vote", { p_entry_id: a.id, p_phase: "final" }), "drop_not_live", "no final votes before the final starts");
  await fails(rpc(f1, "start_final", { p_drop_id: fd.id }), "not_owner", "only the owner starts the final");
  await rpc(owner, "start_final", { p_drop_id: fd.id });
  d = await dropRow(fd.id);
  eq([d.status, d.phase, d.final_shortlist, d.final_started_at !== null], ["finalists", "final", [a.id, b.id, c.id], true], "start_final: top 3 by open votes, ties to the earlier entry");
  await fails(entry(f9, fd.id, { option: "E" }), "drop_not_live", "entries lock in the final");
  await fails(rpc(f9, "cast_vote", { p_entry_id: a.id }), "drop_not_live", "open votes lock in the final");
  await rpc(f5, "cast_vote", { p_entry_id: b.id, p_phase: "final" });
  await fails(rpc(f5, "cast_vote", { p_entry_id: a.id, p_phase: "final" }), "no_votes_left", "one final vote per account");
  await fails(rpc(f7, "cast_vote", { p_entry_id: dd.id, p_phase: "final" }), "not_finalist", "final votes only on the shortlist");
  await fails(rpc(f2, "cast_vote", { p_entry_id: b.id, p_phase: "final" }), "own_entry", "finalists cannot vote for themselves");
  await rpc(f6, "cast_vote", { p_entry_id: b.id, p_phase: "final" });
  const fv = await rpc(f1, "cast_vote", { p_entry_id: c.id, p_phase: "final" });
  eq([fv.entry_votes, fv.tally.final_votes_count, fv.tally.result], [null, 3, null], "final vote returns the total only, never the split");
  const st = (await as(null, () => one(`select public.get_drop_state($1) as r`, [fd.id]))).r;
  eq([st.phase, st.final_votes_count, st.result, st.shortlist_entries.length, "entry_votes" in st], ["final", 3, null, 3, false], "public state during the final: total and ballot, no split");
  eq((await one(`select votes_count from public.entries where id = $1`, [b.id])).votes_count, 1, "final votes do not touch the open-phase counts");
  await rpc(owner, "close_drop", { p_drop_id: fd.id });
  d = await dropRow(fd.id);
  eq([d.status, d.winner_entry_id, d.result.decided_by, d.result.split[b.id], d.result.split[c.id], d.result.split[a.id]], ["closed", b.id, "final_votes", 2, 1, 0], "final: most final votes wins; the split is revealed at close");
}
{
  const { fd, a, c } = await finalDrop(3);
  await rpc(owner, "start_final", { p_drop_id: fd.id });
  await rpc(f5, "cast_vote", { p_entry_id: c.id, p_phase: "final" });
  await rpc(owner, "close_drop", { p_drop_id: fd.id });
  d = await dropRow(fd.id);
  eq([d.winner_entry_id, d.result.decided_by, d.result.reason, d.result.final_votes, d.result_note], [a.id, "open_votes", "final_below_min_votes", 1, "Decided by last night's votes"], "final below final_min_votes: the open-phase leader wins and the result says why");
}
{
  const { fd, a, b } = await finalDrop(2);
  await rpc(owner, "start_final", { p_drop_id: fd.id, p_duration_seconds: 120 });
  ok((await dropRow(fd.id)).final_closes_at !== null, "start_final can set a final deadline");
  await rpc(f5, "cast_vote", { p_entry_id: b.id, p_phase: "final" });
  await rpc(f6, "cast_vote", { p_entry_id: a.id, p_phase: "final" });
  await rpc(owner, "close_drop", { p_drop_id: fd.id });
  d = await dropRow(fd.id);
  eq([d.winner_entry_id, d.result.decided_by], [a.id, "final_votes"], "final tie: more open-phase votes wins");
}

// --- 7. recount is a fixed point -------------------------------------------------------------------
console.log("\nrecount");
const snap = () => q(`select id, entries_count, remixes_count, votes_count, final_votes_count, participants_count, likes_count, comments_count from public.drops order by id`);
const snapE = () => q(`select id, votes_count, likes_count, comments_count, remixes_count from public.entries order by id`);
const snapP = () => q(`select id, followers_count, following_count from public.profiles order by id`);
const snapT = () => q(`select drop_id, status, phase, votes_count, final_votes_count, entries_count, participants_count, entry_votes, winner_entry_id from public.drop_tallies order by drop_id`);
const before = [await snap(), await snapE(), await snapP(), await snapT()];
await db.exec(`select public.recount_counters()`);
const after = [await snap(), await snapE(), await snapP(), await snapT()];
eq(after[0], before[0], "recount_counters leaves Drop counters unchanged (RPC counters were exact)");
eq(after[1], before[1], "recount_counters leaves entry counters unchanged");
eq(after[2], before[2], "recount_counters leaves follow counters unchanged");
eq(after[3], before[3], "recount_counters leaves tallies unchanged");

// --- 8. what the client code assumes about the schema ----------------------------------------------
console.log("\nclient contract");
{
  // PostgREST embeds name their foreign key (profiles!drops_owner_id_fkey): every name used in
  // src/ must be a real constraint, or the embed fails at runtime.
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [path.join(dir, e.name)] : []);
  const used = new Set();
  for (const file of walk(path.join(root, "src"))) {
    for (const m of fs.readFileSync(file, "utf8").matchAll(/[!"]([a-z_]+_fkey)\b/g)) used.add(m[1]);
  }
  const real = new Set((await q(`select conname from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace`)).map((r) => r.conname));
  const missing = [...used].filter((name) => !real.has(name));
  ok(used.size > 0 && missing.length === 0, missing.length === 0 ? `all ${used.size} foreign-key names used by the client exist` : `foreign-key names used by the client but missing in the schema: ${missing.join(", ")}`);

  // The explicit column lists the client selects, read as the roles the browser uses.
  const anonReads = [
    ["profiles (PROFILE_LITE)", `select id, handle, display_name, kind, avatar, accent_color, verified, demo_note, followers_count, following_count, bio, city from public.profiles limit 1`],
    ["drops", `select id, title, type, status, phase, participants_count, entries_lock_at, final_shortlist, result_note, is_live_real, made_real, winner_entry_id, likes_count from public.drops limit 1`],
    ["entries", `select id, drop_id, author_id, parent_id, root_id, generation, payload, caption, votes_count, likes_count, remixes_count, ai_assisted, status from public.entries limit 1`],
    ["comments", `select id, author_id, target_kind, target_id, body, status, created_at from public.comments limit 1`],
    ["credits", `select id, drop_id, entry_id, user_id, role, share_pct, rewards, created_at from public.credits limit 1`],
    ["drop_participants", `select drop_id, user_id from public.drop_participants limit 1`],
    ["shares", `select ref_code, kind, channel from public.shares limit 1`],
  ];
  for (const [label, sql] of anonReads) {
    let error = null;
    try { await as(null, () => q(sql)); } catch (e) { error = String(e?.message ?? e); }
    ok(error === null, error === null ? `anon can read ${label} with the columns the client selects` : `anon read of ${label} failed: ${error}`);
  }
  let shareError = null;
  try { await as(null, () => q(`insert into public.shares (drop_id, entry_id, user_id, kind, channel) values ($1, $2, null, 'entry_clip', 'link') returning ref_code`, [crowd.id, e1.id])); } catch (e) { shareError = String(e?.message ?? e); }
  ok(shareError === null, shareError === null ? "anon can record a share and read back its ref_code" : `anon share insert failed: ${shareError}`);
  const ownReads = [
    ["notifications", `select id, kind, data, actor_id, drop_id, entry_id, read_at, seen_at, created_at from public.notifications where user_id = $1 limit 1`],
    ["votes", `select entry_id, phase from public.votes where voter_id = $1 limit 1`],
    ["likes", `select target_id from public.likes where user_id = $1 limit 1`],
    ["follows", `select followee_id from public.follows where follower_id = $1 limit 1`],
  ];
  for (const [label, sql] of ownReads) {
    let error = null;
    try { await as(f5, () => q(sql, [f5])); } catch (e) { error = String(e?.message ?? e); }
    ok(error === null, error === null ? `a signed-in user can read their own ${label}` : `own read of ${label} failed: ${error}`);
  }
}

// --- security 1. room votes: one network's devices per Drop phase ----------------------------------
console.log("\nroom votes per network");
{
  /** Runs fn with the service role, as the vote route does. */
  async function asService(fn) {
    await db.exec("set role service_role");
    try {
      return await fn();
    } finally {
      await db.exec("reset role");
    }
  }
  const ro = await mkUser("room_owner", "artist");
  const rf = await mkUser("room_fan");
  const roomDrop = await openDrop(ro, {});
  const roomEntry = await newEntry(rf, roomDrop.id, { option: "A" });
  const dev = (n) => `bbbb0000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const roomVote = (n, key) => asService(() => q(
    `insert into public.room_votes (drop_id, phase, device_id, entry_id, voter_key) values ($1, 'open', $2, $3, $4)
     on conflict (drop_id, phase, device_id) do nothing returning device_id`,
    [roomDrop.id, dev(n), roomEntry.id, key],
  ));
  for (let n = 1; n <= 300; n += 1) await roomVote(n, "net-one");
  eq((await one(`select count(*)::int as n from public.room_votes where drop_id = $1`, [roomDrop.id])).n, 300, "room vote: 300 devices on one network (a venue behind one NAT) all count");
  await fails(roomVote(301, "net-one"), "room_network_cap", "room vote: the 301st device on the same network in the phase is refused");
  eq((await roomVote(1, "net-one")).length, 0, "room vote: a repeat tap by a device that voted is a quiet no-op, not an error");
  eq((await roomVote(301, "net-two")).length, 1, "room vote: a device on another network still votes");
  eq((await roomVote(302, null)).length, 1, "room vote: a row without a network key (written before the cap) is not refused");
  await fails(as(rf, () => q(`insert into public.room_votes (drop_id, phase, device_id, entry_id, voter_key) values ($1, 'open', $2, $3, 'x')`, [roomDrop.id, dev(999), roomEntry.id])), "permission denied", "room vote: users cannot insert room votes directly");
}

// --- security 2. the owner's approval of held entries ----------------------------------------------
console.log("\nowner approval");
{
  const ao = await mkUser("approve_owner", "artist");
  const af = await mkUser("approve_fan");
  const aDrop = await openDrop(ao, { max_entries_per_user: 10 });
  const blocked = await newEntry(ao, aDrop.id, { option: "A", why: "a badword on stage" });
  eq([blocked.status, blocked.moderation?.held_by], ["pending", "blocklist"], "approval: the owner's own blocklisted entry is held");
  await fails(rpc(ao, "hide_entry", { p_entry_id: blocked.id, p_hidden: false }), "content_blocked", "approval: the owner cannot publish an entry with a blocked term");
  eq((await one(`select status from public.entries where id = $1`, [blocked.id])).status, "pending", "approval: the blocked entry stays held");
  await rpc(ao, "hide_entry", { p_entry_id: blocked.id, p_hidden: true });
  eq((await one(`select status from public.entries where id = $1`, [blocked.id])).status, "hidden", "approval: the owner can still hide it");
  await q(`insert into public.moderation_flags (user_id, kind, text_norm, text_json, category) values ($1, 'entry', 'a line the model held', 'a line the model held', 'copied_lyrics')`, [af]);
  const aiHeld = await newEntry(af, aDrop.id, { option: "B", why: "A line the model held" });
  eq([aiHeld.status, aiHeld.moderation?.held_by], ["pending", "ai_precheck"], "approval: an AI-held entry waits for the owner");
  await rpc(ao, "hide_entry", { p_entry_id: aiHeld.id, p_hidden: false });
  eq((await one(`select status from public.entries where id = $1`, [aiHeld.id])).status, "published", "approval: the owner still approves an AI hold (the owner is the reviewer)");
  await fails(rpc(af, "hide_entry", { p_entry_id: aiHeld.id, p_hidden: true }), "not_owner", "approval: only the Drop's owner");
}

// --- security 3. the AI budget keeps room for moderation -------------------------------------------
console.log("\nAI budget");
{
  const spender = await mkUser("ai_spender");
  const poster = await mkUser("ai_poster");
  /** ai_reserve as the server calls it: the service role. */
  async function reserve(uid, feature) {
    await db.exec("set role service_role");
    try {
      return (await one(`select public.ai_reserve($1, $2, 'claude-haiku-5-5', 0.01) as r`, [uid, feature])).r;
    } finally {
      await db.exec("reset role");
    }
  }
  await fails(rpc(spender, "ai_reserve", { p_user_id: spender, p_feature: "spark", p_model: "m", p_reserve_usd: 0.01 }), "permission denied", "ai_reserve: not callable by users");
  eq((await reserve(spender, "spark")).ok, true, "ai_reserve: spark is served while the day is young");
  // Someone spends $15 of today's $20 on Spark (rows as the server writes them).
  await q(`insert into public.ai_calls (user_id, feature, model, status, cost_usd) select $1, 'spark', 'claude-sonnet-5-5', 'done', 0.5 from generate_series(1, 30)`, [spender]);
  eq((await reserve(poster, "spark")).reason, "day_cap", "ai_reserve: spark stops $5 short of the day cap");
  eq((await reserve(poster, "draft")).reason, "day_cap", "ai_reserve: drafts stop there too");
  eq((await reserve(poster, "moderation")).ok, true, "ai_reserve: moderation still runs in the $5 kept for it");
  // Earlier days: the event total reaches $56 of $60 (today is quiet again).
  await q(`insert into public.ai_calls (user_id, feature, model, status, cost_usd, created_at) select $1, 'spark', 'claude-sonnet-5-5', 'done', 1, now() - interval '3 days' from generate_series(1, 56)`, [spender]);
  await q(`delete from public.ai_calls where user_id = $1 and created_at > now() - interval '1 day'`, [spender]);
  await q(`delete from public.ai_calls where user_id = $1 and status = 'reserved'`, [poster]);
  eq((await reserve(poster, "spark")).reason, "event_cap", "ai_reserve: spark stops $5 short of the event cap");
  eq((await reserve(poster, "moderation")).ok, true, "ai_reserve: moderation still runs near the event cap");
  await q(`delete from public.ai_calls where user_id in ($1, $2)`, [spender, poster]);
}

// --- security 4. entries and comments publish only with the server's moderation pass ----------------
console.log("\nmoderation pass");
{
  await db.exec(`alter table public.entries enable trigger entries_require_pass;
    alter table public.comments enable trigger comments_require_pass;`);
  const mo = await mkUser("pass_owner", "artist");
  const [ma, mb] = [await mkUser("pass_a"), await mkUser("pass_b")];
  const mDrop = await openDrop(mo, { max_entries_per_user: 20 });
  /** What the moderate route does after an "ok": record_moderation_pass with the service role. */
  async function pass(uid, kind, args) {
    await db.exec("set role service_role");
    try {
      const keys = Object.keys(args);
      const list = keys.map((k, i) => `${k} => $${i + 3}`).join(", ");
      const params = keys.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
      await q(`select public.record_moderation_pass(p_user_id => $1, p_kind => $2${list ? `, ${list}` : ""})`, [uid, kind, ...params]);
    } finally {
      await db.exec("reset role");
    }
  }
  const create = (uid, payload, caption = null, drop = mDrop.id) =>
    rpc(uid, "create_entry", { p_drop_id: drop, p_payload: payload, p_caption: caption, p_parent_id: null, ...T });
  const latest = (uid, drop = mDrop.id) => one(`select * from public.entries where drop_id = $1 and author_id = $2 order by created_at desc limit 1`, [drop, uid]);

  await fails(create(ma, { option: "A", why: "Straight to the stage" }), "check_unavailable", "pass: an entry sent without the check is refused");
  await pass(ma, "entry", { p_payload: { why: "Straight to the stage", option: "A" }, p_caption: "  Hear me  " });
  await create(ma, { option: "A", why: "Straight to the stage" }, "Hear me");
  eq((await latest(ma))?.status, "published", "pass: the checked entry publishes (key order and caption spaces don't matter)");
  await fails(create(ma, { option: "A", why: "Straight to the stage!" }, "Hear me"), "check_unavailable", "pass: a different text than the one checked is refused");
  await fails(create(ma, { option: "A", why: "Straight to the stage" }, "Hear me now"), "check_unavailable", "pass: a different caption than the one checked is refused");
  await fails(create(mb, { option: "A", why: "Straight to the stage" }, "Hear me"), "check_unavailable", "pass: another person's pass does not count");
  await pass(mb, "entry", { p_payload: { option: "B", why: "Older pass" } });
  await q(`update public.moderation_passes set expires_at = now() - interval '1 second' where user_id = $1`, [mb]);
  await fails(create(mb, { option: "B", why: "Older pass" }), "check_unavailable", "pass: an expired pass does not count");
  await pass(mb, "comment", { p_body: "Older pass" });
  await fails(create(mb, { option: "B", why: "Older pass" }), "check_unavailable", "pass: a comment's pass does not publish an entry");

  // Held rows need no pass: the blocklist, the AI's hold, a curated Drop.
  const held = await newEntry(mb, mDrop.id, { option: "B", why: "a badword again" });
  eq([held?.status, held?.moderation?.held_by], ["pending", "blocklist"], "pass: a blocklisted entry is still stored as held, without a pass");
  await q(`insert into public.moderation_flags (user_id, kind, text_norm, text_json, category) values ($1, 'entry', 'the model held this', 'the model held this', 'harassment')`, [mb]);
  const aiHeld = await newEntry(mb, mDrop.id, { option: "B", why: "The model held this" });
  eq([aiHeld?.status, aiHeld?.moderation?.held_by], ["pending", "ai_precheck"], "pass: an AI-held entry is still stored as held, without a pass");
  await rpc(mo, "hide_entry", { p_entry_id: aiHeld.id, p_hidden: false });
  eq((await one(`select status from public.entries where id = $1`, [aiHeld.id])).status, "published", "pass: the owner's approval of a held entry needs no pass");
  await rpc(mo, "set_drop_quality_bar", { p_drop_id: mDrop.id, p_bar: "curated" });
  const curated = await newEntry(mb, mDrop.id, { option: "A", why: "For the owner to see" });
  eq([curated?.status, curated?.moderation?.held_by], ["pending", "owner_review"], "pass: a curated Drop's entry waits for the owner, without a pass");
  await rpc(mo, "set_drop_quality_bar", { p_drop_id: mDrop.id, p_bar: "open" });

  // Edits: new words need a new pass; the same words don't.
  const mine = await latest(ma);
  await fails(rpc(ma, "edit_entry", { p_entry_id: mine.id, p_payload: { option: "A", why: "Straight to the back" }, p_caption: "Hear me" }), "check_unavailable", "pass: an edit to unchecked words is refused");
  eq((await one(`select payload ->> 'why' as why from public.entries where id = $1`, [mine.id])).why, "Straight to the stage", "pass: the refused edit changed nothing");
  await pass(ma, "entry", { p_payload: { option: "A", why: "Straight to the back" }, p_caption: "Hear me" });
  await rpc(ma, "edit_entry", { p_entry_id: mine.id, p_payload: { option: "A", why: "Straight to the back" }, p_caption: "Hear me" });
  eq((await one(`select status, payload ->> 'why' as why from public.entries where id = $1`, [mine.id])), { status: "published", why: "Straight to the back" }, "pass: an edit to checked words is saved");

  // Comments.
  await fails(rpc(mb, "add_comment", { p_target_kind: "entry", p_target_id: mine.id, p_body: "Loud and clear" }), "check_unavailable", "pass: a comment sent without the check is refused");
  await pass(mb, "comment", { p_body: "Loud and clear " });
  await rpc(mb, "add_comment", { p_target_kind: "entry", p_target_id: mine.id, p_body: " Loud and clear" });
  eq((await one(`select status from public.comments where author_id = $1 order by created_at desc limit 1`, [mb])).status, "published", "pass: the checked comment publishes");
  await rpc(mb, "add_comment", { p_target_kind: "drop", p_target_id: mDrop.id, p_body: "what a BadWord" });
  eq((await one(`select status from public.comments where author_id = $1 order by created_at desc limit 1`, [mb])).status, "pending", "pass: a blocklisted comment is still stored as held, without a pass");

  // Only the server records passes; nobody reads them.
  await fails(rpc(ma, "record_moderation_pass", { p_user_id: ma, p_kind: "entry", p_payload: { option: "C" } }), "permission denied", "pass: users cannot record a pass");
  await fails(rpc(null, "record_moderation_pass", { p_user_id: ma, p_kind: "comment", p_body: "x" }), "permission denied", "pass: anon cannot record a pass");
  await fails(as(ma, () => q(`select * from public.moderation_passes`)), "permission denied", "pass: users cannot read passes");
  await fails(as(ma, () => q(`insert into public.moderation_passes (user_id, kind, subject) values ($1, 'entry', repeat('0', 64))`, [ma])), "permission denied", "pass: users cannot write passes");
  await fails(pass(ma, "entry", { p_body: "no payload" }), "invalid_input", "pass: an entry pass needs a payload");
  // Writes without a signed-in author (seeds, the server) are not affected.
  await q(`insert into public.entries (drop_id, author_id, payload, status) values ($1, $2, '{"option":"A"}', 'published')`, [mDrop.id, mb]);
  ok(true, "pass: a service write needs no pass");
  await db.exec(`alter table public.entries disable trigger entries_require_pass;
    alter table public.comments disable trigger comments_require_pass;`);
}

// --- security 5. reports: what holds an entry or comment for review --------------------------------
console.log("\nreports");
{
  const ro = await mkUser("report_owner", "artist");
  const ra = await mkUser("report_author");
  const guests = [await mkUser("report_guest_1"), await mkUser("report_guest_2"), await mkUser("report_guest_3")];
  await q(`update public.profiles set is_guest = true where id = any($1::uuid[])`, [guests]);
  const accounts = [await mkUser("report_acct_1"), await mkUser("report_acct_2"), await mkUser("report_acct_3"), await mkUser("report_acct_4")];
  const rDrop = await openDrop(ro, { max_entries_per_user: 10 });
  const target = await newEntry(ra, rDrop.id, { option: "A", why: "Leading the vote" });
  const status = async (id, table = "entries") => (await one(`select status from public.${table} where id = $1`, [id])).status;
  const report = (uid, kind, id) => rpc(uid, "report_content", { p_target_kind: kind, p_target_id: id, p_reason: "spam" });

  for (const g of guests) await report(g, "entry", target.id);
  eq(await status(target.id), "published", "reports: three guest reports do not pull an entry");
  eq((await one(`select count(*)::int as n from public.reports where target_id = $1`, [target.id])).n, 3, "reports: the guests' reports are still recorded");
  for (const a of accounts.slice(0, 3)) await report(a, "entry", target.id);
  const pulled = await one(`select status, moderation ->> 'held_by' as held_by from public.entries where id = $1`, [target.id]);
  eq([pulled.status, pulled.held_by], ["pending", "reports"], "reports: three accounts' reports still hold it for review");
  await rpc(ro, "hide_entry", { p_entry_id: target.id, p_hidden: false });
  await report(accounts[3], "entry", target.id);
  eq(await status(target.id), "published", "reports: after the owner's approval, reports alone don't pull it again");
  await rpc(ra, "edit_entry", { p_entry_id: target.id, p_payload: { option: "A", why: "Leading the vote, edited" } });
  await report(accounts[2], "entry", target.id);
  eq(await status(target.id), "pending", "reports: an approved entry edited since can be held by reports again");

  const other = await newEntry(ra, rDrop.id, { option: "B", why: "Another one" });
  await rpc(ra, "add_comment", { p_target_kind: "entry", p_target_id: other.id, p_body: "A comment to report" });
  const c = await one(`select id from public.comments where author_id = $1 order by created_at desc limit 1`, [ra]);
  for (const g of guests) await report(g, "comment", c.id);
  eq(await status(c.id, "comments"), "published", "reports: three guest reports do not pull a comment");
  for (const a of accounts.slice(0, 3)) await report(a, "comment", c.id);
  eq(await status(c.id, "comments"), "pending", "reports: three accounts' reports hold a comment");
}

// --- 9. quality bar (slice 12): the 'checked' rules in SQL, the owner's switch ---------------------
console.log("\nquality bar");
{
  // Parity: the SQL port counts syllables and judges rhymes as the app does (text.ts).
  const text = await import(new URL("../src/drops/types/shared/text.ts", import.meta.url));
  const nbsp = String.fromCharCode(160);
  const lines = [
    "Și ne-am pierdut prin anii ce-au crescut", "Pe strada noastră plouă iar", "Mi-e dor de vara de pe mare",
    "Poezie fără nume", "Familia mea e departe", "Copiii aleargă prin parc", "Deși e frig, rămân cu tine",
    "Ochii tăi sunt două stele", "Cântăm până dimineața", "Ne vedem la ora cinci", "Pomii înfloresc în mai",
    "Iubirea noastră nu se termină", "Dacă-i noapte, nu-i nimic", "Și-un vis ce nu mai vine", "Trenul pleacă din gară",
    "Ea ia o cheie veche", "Să știi că eu te-aștept", "Luminile orașului se sting", "ŞI ŢARA E A NOASTRĂ",
    "We danced until the morning light", "The piano played a radio tune", "Tonight we're gonna lose control",
    "She changes her mind like the weather", "Little candles on the table", "Yes, you were there beyond the sea",
    "The nation's station in motion", "I hoped and wished and waited", "Midnight in the city lights",
    "Every heartbeat sounds like home", "Fly away to the golden coast", "Played it twice, the beat goes on",
    "Baby, vino-n club tonight", "la la la", "5:04 in the morning", "Ήλιος and sun", "Привет, my friend",
    `la${nbsp}noapte pe mare`, "  spaced   out  ", "!!!", "Café crème brûlée", "naïve résumé",
  ];
  const langs = ["ro", "en", "mixed", ""];
  const sylCases = lines.flatMap((l) => langs.map((g) => [l, g]));
  const sqlSyl = await q(
    `select app_private.qb_syllables(x ->> 0, x ->> 1) as n from jsonb_array_elements($1::jsonb) with ordinality as t(x, i) order by i`,
    [JSON.stringify(sylCases)],
  );
  const sylDiff = sylCases.filter(([l, g], i) => text.countSyllables(l, g) !== sqlSyl[i].n)
    .map(([l, g]) => `${g}:"${l}" ts=${text.countSyllables(l, g)} sql=${sqlSyl[sylCases.findIndex((c) => c[0] === l && c[1] === g)].n}`);
  eq(sylDiff, [], `SQL syllable count = the app's on ${sylCases.length} line/language pairs`);

  const targets = [["crescut", null], ["crescut", "-ut"], ["tine", null], ["light", "-ight|-ite"], ["home", null], ["mare", null], ["noapte", null], ["sea", null], ["", null]];
  const rhymeCases = lines.flatMap((l) => targets.flatMap(([t, s]) => ["ro", "en", "mixed"].map((g) => [l, t, g, s])));
  const sqlRhyme = await q(
    `select app_private.qb_rhyme(x ->> 0, x ->> 1, x ->> 2, x ->> 3) as k from jsonb_array_elements($1::jsonb) with ordinality as t(x, i) order by i`,
    [JSON.stringify(rhymeCases)],
  );
  const rhymeDiff = rhymeCases.flatMap(([l, t, g, s], i) => {
    const sounds = (s ?? "").split(/[|,/]/).map((x) => x.trim()).filter((x) => x !== "");
    const ts = text.rhymeCheck(l, t, g, sounds[0] ?? null).kind;
    return ts === sqlRhyme[i].k ? [] : [`${g}:"${l}"/${t}/${s} ts=${ts} sql=${sqlRhyme[i].k}`];
  });
  eq(rhymeDiff, [], `SQL rhyme verdict = the app's on ${rhymeCases.length} line/target pairs`);
  const squashCases = ["Șî ţară!", "Café", "  A  b-c ", "ÎNCĂ O DATĂ", "naïve", "5:04"];
  const sqlSquash = await q(`select app_private.qb_squash(x #>> '{}') as s from jsonb_array_elements($1::jsonb) with ordinality as t(x, i) order by i`, [JSON.stringify(squashCases)]);
  eq(sqlSquash.map((r) => r.s), squashCases.map((s) => text.squash(s)), "SQL squash = the app's");

  // The rules, through the RPCs a hand-made request would call.
  /** A 'checked' refusal: quality_rules, with the rule it broke as the detail. */
  async function refused(promise, rule, label) {
    try {
      await promise;
      ok(false, `${label} (expected quality_rules/${rule}, but it succeeded)`);
    } catch (e) {
      const got = `${String(e?.message ?? e)}/${e?.detail ?? ""}`;
      ok(got === `quality_rules/${rule}`, got === `quality_rules/${rule}` ? label : `${label} (expected quality_rules/${rule}, got "${got}")`);
    }
  }
  const qo = await mkUser("quality_owner", "artist");
  const [qa, qb, qc] = [await mkUser("quality_a"), await mkUser("quality_b"), await mkUser("quality_c")];
  async function qualityDrop(type, config) {
    await rpc(qo, "open_drop", {
      p_type: type, p_title: `Quality ${type} ${Math.random().toString(36).slice(2, 6)}`, p_brief: "Checked.",
      p_config: { ...config, quality_bar: "checked" }, p_rules: { owner_terms_accepted: true, max_entries_per_user: 10 },
    });
    return one(`select * from public.drops where owner_id = $1 order by created_at desc limit 1`, [qo]);
  }
  const lineDrop = await qualityDrop("line", { mode: "lyric", language: "ro", target_syllables: 9, syllable_tolerance: 1, rhyme_target: "crescut" });
  await refused(entry(qa, lineDrop.id, { line: "la la la" }), "syllables", "checked line: 3 of 9 syllables is refused");
  await refused(entry(qa, lineDrop.id, { line: "Și ne-am pierdut prin anii ce-au cântat" }), "rhyme", "checked line: no rhyme with the target is refused");
  await refused(entry(qa, lineDrop.id, { line: "Și ne-am pierdut prin anii ce-au crescut" }), "rhyme", "checked line: ending on the rhyme word itself is refused");
  await refused(entry(qa, lineDrop.id, { note: "no line at all" }), "format", "checked line: a payload without a line is refused");
  const good = await newEntry(qa, lineDrop.id, { line: "Și ne-am iubit prin anii ce-au trecut" });
  eq(good?.status, "published", "checked line: 9 syllables ending on a rhyme is published");
  await refused(entry(qb, lineDrop.id, { line: "Și ne-am iubit, prin anii ce-au trecut!" }, good.id), "remix", "checked remix: the same words with new punctuation are refused");
  await refused(entry(qb, lineDrop.id, { line: "la la la la" }, good.id), "syllables", "checked remix: a remix that breaks the rules is refused");
  const remix = await newEntry(qb, lineDrop.id, { line: "Și ne-am găsit prin anii ce-au trecut" }, good.id);
  eq([remix?.status, remix?.parent_id], ["published", good.id], "checked remix: a remix with new words that keeps the rules is published");
  await refused(rpc(qa, "edit_entry", { p_entry_id: good.id, p_payload: { line: "la" } }), "syllables", "checked edit: editing into a rule break is refused");

  const songDrop = await qualityDrop("song_title", { title_max_words: 3, working_title: "Demo 4" });
  await refused(entry(qa, songDrop.id, { title: "one two three four" }), "length", "checked song_title: 4 words over a 3-word limit is refused");
  await refused(entry(qa, songDrop.id, { title: "demo-4" }), "working_title", "checked song_title: the working title is refused");
  eq((await newEntry(qa, songDrop.id, { title: "Vara pe peron" }))?.status, "published", "checked song_title: a 3-word title is published");

  const choiceDrop = await qualityDrop("choice", { options: ["Encore", "Ballad"], fans_may_add: 0 });
  await refused(entry(qa, choiceDrop.id, { option_label: "Something else", why: "Because it is the best one" }), "pick", "checked choice: an option not on the list is refused");
  await refused(entry(qa, choiceDrop.id, { option_label: "Encore", why: "yes" }), "why", "checked choice: a 3-character why is refused");
  const call = await newEntry(qa, choiceDrop.id, { option_label: "Encore", why: "The crowd needs one more jump" });
  eq(call?.status, "published", "checked choice: a listed option with a real why is published");
  await refused(entry(qb, choiceDrop.id, { option_label: "Encore", why: "The crowd needs one more jumps" }, call.id), "yours", "checked choice remix: the original's why with one letter changed is refused");

  const lineupDrop = await qualityDrop("lineup", { candidates: [{ name: "Act One" }, { name: "Act Two" }] });
  await refused(entry(qa, lineupDrop.id, { artist: "Nobody Listed", reason: "They would close the night perfectly" }), "pick", "checked lineup: an act outside the pool is refused");
  eq((await newEntry(qa, lineupDrop.id, { artist: "Act Two", reason: "They would close the night perfectly" }))?.status, "published", "checked lineup: a pool act with a reason is published");

  const designDrop = await qualityDrop("design", {});
  await refused(entry(qa, designDrop.id, { name: "Grey", colors: { background: "#777777", primary: "#787878" } }), "readable", "checked design: unreadable letters are refused");
  eq((await newEntry(qa, designDrop.id, { name: "Night sign", colors: { background: "#0B0B2B", primary: "#FFD166" } }))?.status, "published", "checked design: a readable sign is published");

  const merchDrop = await qualityDrop("merch", { garments: ["tee"], colors_allowed: [{ name: "Black", hex: "#111111" }] });
  await refused(entry(qa, merchDrop.id, { garment: "hoodie", color: { name: "Black", hex: "#111111" }, print: { kind: "text", lines: ["HI"], colors: ["#FFFFFF"] } }), "allowed", "checked merch: a garment outside the range is refused");
  await refused(entry(qa, merchDrop.id, { garment: "tee", color: { name: "Black", hex: "#111111" }, print: { kind: "text", lines: ["HI"], colors: ["#151515"] } }), "readable", "checked merch: ink that disappears is refused");
  eq((await newEntry(qa, merchDrop.id, { garment: "tee", color: { name: "Black", hex: "#111111" }, print: { kind: "text", lines: ["HI"], colors: ["#FFFFFF"] } }))?.status, "published", "checked merch: an allowed, readable tee is published");

  // The owner's switch.
  const openLine = await qualityDrop("line", { mode: "lyric", language: "ro", target_syllables: 9 });
  await fails(rpc(qa, "set_drop_quality_bar", { p_drop_id: openLine.id, p_bar: "open" }), "not_owner", "set_drop_quality_bar: only the owner");
  await fails(rpc(null, "set_drop_quality_bar", { p_drop_id: openLine.id, p_bar: "open" }), "permission denied", "set_drop_quality_bar: not for anon");
  await fails(rpc(qo, "set_drop_quality_bar", { p_drop_id: openLine.id, p_bar: "strict" }), "invalid_input", "set_drop_quality_bar: only open | checked | curated");
  await rpc(qo, "set_drop_quality_bar", { p_drop_id: openLine.id, p_bar: "open" });
  eq((await dropRow(openLine.id)).config.quality_bar, "open", "set_drop_quality_bar: the owner switches to open");
  eq((await dropRow(openLine.id)).config.target_syllables, 9, "set_drop_quality_bar: the rest of the config stays");
  eq((await newEntry(qa, openLine.id, { line: "la la la" }))?.status, "published", "open again: the same short line is published");
  await rpc(qo, "set_drop_quality_bar", { p_drop_id: openLine.id, p_bar: "curated" });
  const held = await newEntry(qc, openLine.id, { line: "la la la la" });
  eq([held?.status, held?.moderation?.held_by], ["pending", "owner_review"], "curated: a new entry waits for the owner");
  const approved = await newEntry(qb, openLine.id, { line: "ne vedem la mare" });
  await rpc(qo, "hide_entry", { p_entry_id: approved.id, p_hidden: false });
  eq((await one(`select status from public.entries where id = $1`, [approved.id])).status, "published", "curated: the owner approves it");
  await rpc(qb, "edit_entry", { p_entry_id: approved.id, p_payload: { line: "ne vedem la munte" } });
  const reedited = await one(`select status, moderation from public.entries where id = $1`, [approved.id]);
  eq([reedited.status, reedited.moderation?.held_by], ["pending", "owner_review"], "curated: an approved entry that is edited goes back to the owner's review");
  await fails(as(qo, () => q(`update public.drops set config = config || '{"quality_bar":"open"}' where id = $1`, [openLine.id])), "permission denied", "the bar can't be changed with a direct table write");
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.log(`  FAILED: ${f}`);
  process.exit(1);
}
