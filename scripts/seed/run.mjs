// Seed loader: node scripts/seed/run.mjs [options]
//
// Loads seed/content.json into the database named by DATABASE_URL (environment, else .env.local),
// then runs the vote_plan expect checks against the rows and prints pass/fail.
//
//   --dry               build the plan and print its numbers; no database writes
//   --checks            only run the checks against what is loaded
//   --types=a,b         load only Drops of these types
//   --all-types         load every Drop, registered type or not
//                       (default: the types registered in src/drops/registry.ts — N-21)
//   --seed=N            random seed (default 20261214: the first that passes every check with the
//                       12 Dec content; on a failed check the next seeds are tried)
//   --attempts=N        how many seeds to try before giving up (default 4)
//   SEED_NOW=<iso>      the moment live Drops are measured from (default: now)
//   SEED_MIN_CLOSE=<iso> no live Drop closes before this (default 2026-12-14T10:00:00Z,
//                       noon on 14 Dec in Bucharest; the pitch is 13 Dec 11:00)
//
// Idempotent: every seeded row has an id starting 5eed5eed-; a run removes the previous seed's
// generated rows (votes, likes, follows, comments, shares, credits, notifications), upserts
// accounts, Drops and entries in place (so real users' votes, entries and follows that point
// at seeded rows survive), and never touches rows that are not the seed's.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { applyPatches } from "./patches.mjs";
import { buildPlan, SEED_PREFIX } from "./plan.mjs";
import { runChecks } from "./checks.mjs";
import { pruneStale } from "./prune.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? true];
  }),
);

function readEnvLocal(name) {
  const file = path.join(root, ".env.local");
  if (!fs.existsSync(file)) return "";
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = new RegExp(`^${name}=(.*)$`).exec(line.trim());
    if (m) return m[1].replace(/^["']|["']$/g, "");
  }
  return "";
}

/** N-21: the Drop types this build registers (folder names imported by the registry). */
function registeredTypes() {
  const file = path.join(root, "src", "drops", "registry.ts");
  const text = fs.readFileSync(file, "utf8");
  const imports = new Map();
  for (const m of text.matchAll(/import\s+(\w+)\s+from\s+["']@\/drops\/types\/([a-z0-9_]+)["']/g)) imports.set(m[1], m[2]);
  const list = /const TYPES[^=]*=\s*\[([\s\S]*?)\]/.exec(text)?.[1] ?? "";
  return new Set([...imports].filter(([name]) => new RegExp(`\\b${name}\\b`).test(list)).map(([, key]) => key));
}

const content = applyPatches(JSON.parse(fs.readFileSync(path.join(root, "seed", "content.json"), "utf8")));
const now = args.now ? Date.parse(args.now) : process.env.SEED_NOW ? Date.parse(process.env.SEED_NOW) : Date.now();
const minCloseAt = Date.parse(process.env.SEED_MIN_CLOSE || "2026-12-14T10:00:00Z");
let enabledTypes = null;
if (typeof args.types === "string") enabledTypes = new Set(args.types.split(","));
else if (!args["all-types"]) enabledTypes = registeredTypes();

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const iso = (ms) => new Date(ms).toISOString();

function printPlan(plan) {
  console.log(`accounts ${plan.accounts.length} · fans ${plan.fans.length} (${plan.fans.filter((f) => f.visible).length} visible)`);
  console.log(`drops ${plan.drops.length} · entries ${plan.entries.length} (remixes ${plan.entries.filter((e) => e.generation > 0).length}) · comments ${plan.comments.length}`);
  console.log(`votes ${plan.votes.length} · follows ${plan.follows.length} · likes ${plan.likes.length} · shares ${plan.shares.length} · credits ${plan.credits.length} · demo inbox ${plan.notifications.length} · share sign-ups ${plan.shareSignups.length}`);
  if (plan.skippedDrops.length) console.log(`skipped (type not enabled): ${plan.skippedDrops.join(", ")}`);
  for (const l of plan.log) console.log(`note: ${l}`);
}

// ---------------------------------------------------------------------------------------------
// database
// ---------------------------------------------------------------------------------------------
const url = process.env.DATABASE_URL || readEnvLocal("DATABASE_URL");
if (!url && !args.dry) {
  console.error("DATABASE_URL is not set (environment or .env.local).");
  process.exit(1);
}

/** jsonb_to_recordset insert: one parameter per batch, typed by the column list. */
async function insertRows(tx, table, columns, rows, suffix = "") {
  const cols = columns.map(([c]) => c).join(", ");
  const defs = columns.map(([c, t]) => `${c} ${t}`).join(", ");
  for (let i = 0; i < rows.length; i += 4000) {
    const batch = rows.slice(i, i + 4000);
    await tx.unsafe(
      `insert into ${table} (${cols}) select ${cols} from jsonb_to_recordset($1::text::jsonb) as x(${defs}) ${suffix}`,
      [JSON.stringify(batch)],
    );
  }
}

async function load(sql, plan) {
  const people = [...plan.accounts, ...plan.fans];
  const dropIds = plan.drops.map((d) => d.id);
  const entryIds = plan.entries.map((e) => e.id);
  const userIds = people.map((p) => p.id);
  const like = `${SEED_PREFIX}%`;

  await sql.begin(async (tx) => {
    await tx.unsafe("set local statement_timeout = 0");
    // 1. the previous seed's generated rows (identified by seed ids only)
    await tx`delete from public.votes where voter_id::text like ${like}`;
    await tx`delete from public.likes where user_id::text like ${like}`;
    await tx`delete from public.follows where follower_id::text like ${like}`;
    await tx`delete from public.comments where id::text like ${like}`;
    await tx`delete from public.notifications where id::text like ${like}`;
    await tx`delete from public.credits where id::text like ${like}`;
    await tx`delete from public.shares where id::text like ${like}`;
    await tx`delete from public.drop_participants where user_id::text like ${like}`;
    // 2. seeded rows no longer in the plan; never one a real user touched (C3-06, scripts/seed/prune.mjs)
    await pruneStale(tx, { like, dropIds, entryIds, userIds });

    // 3. auth users (one throwaway password hash: nobody signs in with a password; demo
    //    accounts sign in through /api/auth/demo, which needs app_metadata.demo = true)
    const [{ h }] = await tx`select extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')) as h`;
    const authRows = people.map((p) => ({
      id: p.id,
      email: `${p.handle}@seed.drops.local`,
      encrypted_password: h,
      raw_app_meta_data: { provider: "email", providers: ["email"], seed: true, ...(p.demo ? { demo: true } : {}) },
      created_at: iso(p.created),
    }));
    // emails move between seed rows across runs: free them first so the unique index never trips
    await tx`update auth.users set email = id::text || '@seed-old.drops.local' where id::text like ${like}`;
    for (let i = 0; i < authRows.length; i += 4000) {
      await tx.unsafe(
        `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
           raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
           confirmation_token, email_change, email_change_token_new, recovery_token)
         select '00000000-0000-0000-0000-000000000000', x.id, 'authenticated', 'authenticated', x.email,
           x.encrypted_password, x.created_at, x.raw_app_meta_data, '{}'::jsonb, x.created_at, now(), '', '', '', ''
         from jsonb_to_recordset($1::text::jsonb) as x(id uuid, email text, encrypted_password text, raw_app_meta_data jsonb,
                                                 created_at timestamptz)
         on conflict (id) do update set email = excluded.email, raw_app_meta_data = excluded.raw_app_meta_data,
           email_confirmed_at = excluded.email_confirmed_at, created_at = excluded.created_at, updated_at = now()`,
        [JSON.stringify(authRows.slice(i, i + 4000))],
      );
    }
    // identities for the hand-written accounts (the demo login signs them in by magic link)
    const loginIds = plan.accounts.map((a) => a.id);
    await tx`insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      select gen_random_uuid(), u.id, u.id::text,
             jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', null, now(), now()
      from auth.users u where u.id = any(${loginIds}::uuid[])
        and not exists (select 1 from auth.identities i where i.user_id = u.id)`;
    await tx`update auth.identities i set identity_data = jsonb_set(i.identity_data, '{email}', to_jsonb(u.email))
      from auth.users u where i.user_id = u.id and u.id = any(${loginIds}::uuid[])`;
    console.log(`  auth users ${authRows.length}`);

    // 4. profiles
    const profileRows = people.map((p) => ({
      id: p.id, handle: p.handle, display_name: p.display_name, kind: p.kind, bio: p.bio, avatar: p.avatar,
      accent_color: p.accent_color, city: p.city, country_code: p.country_code, lat: p.lat, lng: p.lng,
      verified: false, demo_note: p.demo_note, official_links: p.official_links, consent_insights: p.consent_insights,
      is_test: false, is_guest: false, joined_via: p.joinedVia ?? null, interests: p.interests,
      onboarded_at: p.visible === false ? null : iso(p.created), created_at: iso(p.created),
    }));
    const profileCols = [["id", "uuid"], ["handle", "text"], ["display_name", "text"], ["kind", "text"], ["bio", "text"],
      ["avatar", "jsonb"], ["accent_color", "text"], ["city", "text"], ["country_code", "text"], ["lat", "float8"],
      ["lng", "float8"], ["verified", "boolean"], ["demo_note", "text"], ["official_links", "jsonb"],
      ["consent_insights", "boolean"], ["is_test", "boolean"], ["is_guest", "boolean"], ["joined_via", "text"],
      ["interests", "text[]"], ["onboarded_at", "timestamptz"], ["created_at", "timestamptz"]];
    // handles move between seed rows across runs: free them first so the unique index never trips
    await tx`update public.profiles set handle = 'x' || substr(md5(id::text), 1, 20) where id::text like ${like}`;
    await insertRows(tx, "public.profiles", profileCols, profileRows,
      `on conflict (id) do update set ${profileCols.slice(1).map(([c]) => `${c} = excluded.${c}`).join(", ")}`);
    console.log(`  profiles ${profileRows.length}`);

    // 5. Drops (winner set after the entries exist)
    const dropRows = plan.drops.map((d) => {
      const s = d.src;
      const decided = s.status === "closed" || s.status === "made_real";
      const decision = s.rules.decision ?? "crowd";
      const result = decided
        ? decision === "artist_pick"
          ? { mode: "artist_pick", decided_by: "artist" }
          : { mode: decision, decided_by: "open_votes", vote_threshold: s.rules.vote_threshold ?? 10 }
        : null;
      return {
        id: d.id, owner_id: d.owner.id, type: s.type, title: d.title, brief: d.brief, cover: d.cover, config: d.config,
        rules: d.rules, status: s.status, opens_at: iso(d.openedAt), closes_at: iso(d.closesAt),
        closed_at: decided ? iso(d.closesAt) : null, phase: "open",
        final_shortlist: (s.finalist_entry_ids ?? []).map((x) => plan.entries.find((e) => e.local === x)?.id).filter(Boolean),
        result,
        result_note: decided ? (decision === "artist_pick" ? "Picked by the owner from the fans' top entries" : "Decided by the fans' votes") : null,
        is_live_real: false,
        made_real: d.madeReal ?? null,
        created_at: iso(d.openedAt - 2 * 3600e3),
      };
    });
    const dropCols = [["id", "uuid"], ["owner_id", "uuid"], ["type", "text"], ["title", "text"], ["brief", "text"],
      ["cover", "jsonb"], ["config", "jsonb"], ["rules", "jsonb"], ["status", "text"], ["opens_at", "timestamptz"],
      ["closes_at", "timestamptz"], ["closed_at", "timestamptz"], ["phase", "text"], ["final_shortlist", "uuid[]"],
      ["result", "jsonb"], ["result_note", "text"], ["is_live_real", "boolean"], ["made_real", "jsonb"], ["created_at", "timestamptz"]];
    // cover is MERGED, never replaced: other tools add to a seeded Drop's cover after the seed (slice 11
    // posts video covers with scripts/seed/video-covers.mjs), and a reseed must keep what they added.
    // The seed's own keys (style, motif, palette, …) update; the video keys are never written here.
    const COVER_KEEP = ["kind", "video_path", "poster_path", "duration_s", "start_s", "sound", "cleared"];
    const setCol = (c) => c === "cover"
      ? `cover = coalesce(public.drops.cover, '{}'::jsonb) || (excluded.cover - array[${COVER_KEEP.map((k) => `'${k}'`).join(", ")}]::text[])`
      : `${c} = excluded.${c}`;
    await insertRows(tx, "public.drops", dropCols, dropRows,
      `on conflict (id) do update set ${dropCols.slice(1).map(([c]) => setCol(c)).join(", ")}, final_votes_count = 0, entries_lock_at = null, final_started_at = null, final_closes_at = null`);
    console.log(`  drops ${dropRows.length}`);

    // 6. entries, parents first
    const entryRows = [...plan.entries].sort((a, b) => a.generation - b.generation).map((e) => ({
      id: e.id, drop_id: e.drop.id, author_id: e.author.id, parent_id: e.parent?.id ?? null, root_id: e.root.id,
      generation: e.generation, payload: e.payload, caption: e.caption, ai_assisted: false, status: "published",
      created_at: iso(e.at),
    }));
    const entryCols = [["id", "uuid"], ["drop_id", "uuid"], ["author_id", "uuid"], ["parent_id", "uuid"], ["root_id", "uuid"],
      ["generation", "int"], ["payload", "jsonb"], ["caption", "text"], ["ai_assisted", "boolean"], ["status", "text"],
      ["created_at", "timestamptz"]];
    await insertRows(tx, "public.entries", entryCols, entryRows,
      `on conflict (id) do update set ${entryCols.slice(1).map(([c]) => `${c} = excluded.${c}`).join(", ")}, moderation = null`);
    for (const d of plan.drops) {
      if (!d.src.winner_entry_id) continue;
      const w = plan.entries.find((e) => e.local === d.src.winner_entry_id);
      await tx`update public.drops set winner_entry_id = ${w.id} where id = ${d.id}`;
    }
    console.log(`  entries ${entryRows.length}`);

    // 7. everything generated
    await insertRows(tx, "public.comments",
      [["id", "uuid"], ["target_kind", "text"], ["target_id", "uuid"], ["author_id", "uuid"], ["body", "text"], ["status", "text"], ["created_at", "timestamptz"]],
      plan.comments.map((c) => ({ id: c.id, target_kind: c.target_kind, target_id: c.target.id, author_id: c.author.id, body: c.body, status: "published", created_at: iso(c.at) })));
    await insertRows(tx, "public.follows", [["follower_id", "uuid"], ["followee_id", "uuid"], ["created_at", "timestamptz"]],
      plan.follows.map((f) => ({ follower_id: f.follower.id, followee_id: f.followee.id, created_at: iso(f.at) })),
      "on conflict do nothing");
    await insertRows(tx, "public.likes", [["user_id", "uuid"], ["target_kind", "text"], ["target_id", "uuid"], ["created_at", "timestamptz"]],
      plan.likes.map((l) => ({ user_id: l.user.id, target_kind: l.kind, target_id: l.target.id, created_at: iso(l.at) })),
      "on conflict do nothing");
    await insertRows(tx, "public.shares",
      [["id", "uuid"], ["user_id", "uuid"], ["drop_id", "uuid"], ["entry_id", "uuid"], ["kind", "text"], ["channel", "text"], ["ref_code", "text"], ["created_at", "timestamptz"]],
      plan.shares.map((s) => ({ id: s.id, user_id: s.user.id, drop_id: s.drop.id, entry_id: s.entry.id, kind: s.kind, channel: s.channel, ref_code: s.ref_code, created_at: iso(s.at) })),
      "on conflict (ref_code) do nothing");
    await insertRows(tx, "public.votes",
      [["drop_id", "uuid"], ["entry_id", "uuid"], ["voter_id", "uuid"], ["phase", "text"], ["ref_entry_id", "uuid"], ["city", "text"], ["country_code", "text"], ["created_at", "timestamptz"]],
      plan.votes.map((v) => ({
        drop_id: v.drop.id, entry_id: v.entry.id, voter_id: v.voter.id, phase: "open", ref_entry_id: v.ref?.id ?? null,
        city: v.voter.consent_insights ? v.voter.city : null, country_code: v.voter.consent_insights ? v.voter.country_code : null,
        created_at: iso(v.at),
      })));
    await insertRows(tx, "public.credits",
      [["id", "uuid"], ["drop_id", "uuid"], ["entry_id", "uuid"], ["user_id", "uuid"], ["role", "text"], ["share_pct", "numeric"], ["rewards", "jsonb"], ["created_at", "timestamptz"]],
      plan.credits.map((c) => ({ id: c.id, drop_id: c.drop.id, entry_id: c.entry.id, user_id: c.user.id, role: c.role, share_pct: c.share_pct, rewards: c.rewards, created_at: iso(c.at) })));
    await insertRows(tx, "public.notifications",
      [["id", "uuid"], ["user_id", "uuid"], ["kind", "text"], ["actor_id", "uuid"], ["drop_id", "uuid"], ["entry_id", "uuid"], ["data", "jsonb"], ["read_at", "timestamptz"], ["seen_at", "timestamptz"], ["created_at", "timestamptz"]],
      plan.notifications.map((n) => ({
        id: n.id, user_id: n.user.id, kind: n.kind, actor_id: n.actor?.id ?? null, drop_id: n.drop?.id ?? null, entry_id: n.entry?.id ?? null,
        data: n.data, read_at: n.read ? iso(n.at + 3600e3) : null, seen_at: n.read ? iso(n.at + 3600e3) : null, created_at: iso(n.at),
      })));
    console.log(`  comments ${plan.comments.length} · follows ${plan.follows.length} · likes ${plan.likes.length} · shares ${plan.shares.length} · votes ${plan.votes.length} · credits ${plan.credits.length} · notifications ${plan.notifications.length}`);

    // 8. counters, then the proof texts that quote them
    const [{ n }] = await tx`select public.recount_counters() as n`;
    await tx`update public.drops set made_real = jsonb_set(made_real, '{text}', to_jsonb(
        replace(replace(made_real->>'text', '{votes}', to_char(votes_count, 'FM999,999,999')),
                '{participants}', to_char(participants_count, 'FM999,999,999'))))
      where id::text like ${like} and made_real is not null and made_real->>'text' like '%{%'`;
    console.log(`  recount_counters: ${n} Drops`);
  });
}

// ---------------------------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------------------------
const sql = url ? postgres(url, { max: 1, prepare: false, onnotice: () => {}, connect_timeout: 30 }) : null;
try {
  let reserved = new Set();
  if (sql) {
    const host = new URL(url).hostname;
    const user = decodeURIComponent(new URL(url).username);
    console.log(`database: ${user}@${host}`);
    reserved = new Set((await sql`select handle from public.profiles where id::text not like ${`${SEED_PREFIX}%`}`).map((r) => r.handle));
  }
  console.log(`now ${iso(now)} · live Drops close no earlier than ${iso(minCloseAt)}`);
  console.log(`types: ${enabledTypes ? [...enabledTypes].join(", ") : "all"}`);

  const baseSeed = Number(args.seed ?? 20261214);
  const attempts = args.dry || args.checks ? 1 : Number(args.attempts ?? 4);
  let failed = 0;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const randomSeed = baseSeed + attempt;
    const plan = buildPlan(content, { now, minCloseAt, enabledTypes, randomSeed, reservedHandles: reserved });
    console.log(`\nrandom seed ${randomSeed}`);
    printPlan(plan);
    if (args.dry) break;
    if (!args.checks) {
      const t0 = Date.now();
      await load(sql, plan);
      console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
    const loaded = new Set(plan.drops.map((d) => d.local));
    const results = await runChecks(sql, {
      segments: plan.segments,
      loadedDrops: loaded,
      contentDrops: content.drops,
      totalPlannedVotes: sum(plan.drops.map((d) => content.vote_plan.drops[d.local]?.votes ?? 0)),
      minCloseAt,
    });
    console.log("\nchecks");
    for (const r of results) console.log(`${r.pass === null ? "SKIP" : r.pass ? "PASS" : "FAIL"}  ${r.id}  ${r.check}: ${r.result}`);
    failed = results.filter((r) => r.pass === false).length;
    console.log(`\n${results.filter((r) => r.pass).length} passed, ${failed} failed, ${results.filter((r) => r.pass === null).length} skipped`);
    if (!failed) break;
    if (attempt + 1 < attempts) console.log("a check failed: reseeding with the next random seed");
  }
  if (failed) process.exitCode = 1;
} catch (e) {
  console.error(`seed error: ${e?.message ?? e}`);
  if (e?.stack && process.env.SEED_DEBUG) console.error(e.stack);
  process.exitCode = 1;
} finally {
  await sql?.end({ timeout: 5 });
}
