// The vote_plan.expect checks (x01–x15) plus the loader's own guarantees (x16–x19), computed
// from the database rows after loading, never from the in-memory plan.
import { SEED_PREFIX, seedUuid } from "./plan.mjs";

const pct = (a, b) => (b ? (100 * a) / b : 0);
const f1 = (x) => `${x.toFixed(1)}%`;

/**
 * @param sql   postgres.js client
 * @param ctx   { segments, loadedDrops: Set<local id>, contentDrops, totalPlannedVotes, minCloseAt }
 * @returns [{ id, check, result, pass: true|false|null (skipped) }]
 */
export async function runChecks(sql, ctx) {
  const E = (local) => seedUuid(`entry:${local}`);
  const D = (local) => seedUuid(`drop:${local}`);
  const has = (local) => ctx.loadedDrops.has(local);
  const like = `${SEED_PREFIX}%`;
  const diaspora = ctx.segments.diaspora;
  const global = ctx.segments.global;
  const out = [];
  const add = (id, check, pass, result) => out.push({ id, check, pass, result });
  const skip = (id, check, why) => out.push({ id, check, pass: null, result: `skipped: ${why}` });

  // seed votes only: real users' votes on seed Drops never count here
  const seedVotes = sql`(select v.* from public.votes v where v.voter_id::text like ${like})`;

  // x01 total votes
  {
    const [{ n }] = await sql`select count(*)::int as n from ${seedVotes} v where v.phase = 'open'`;
    const target = ctx.totalPlannedVotes;
    add("x01", `total open-round votes (target ${target} ± 1%)`, Math.abs(n - target) <= target * 0.01, `${n}`);
  }

  // x02 ≤ 3 per voter per Drop, ≤ 1 per entry, never own entry or own chain
  {
    const [{ over }] = await sql`select count(*)::int as over from (
      select voter_id, drop_id from ${seedVotes} v where phase = 'open' group by 1, 2 having count(*) > 3) x`;
    const [{ dup }] = await sql`select count(*)::int as dup from (
      select voter_id, entry_id, phase from ${seedVotes} v group by 1, 2, 3 having count(*) > 1) x`;
    const [{ own }] = await sql`select count(*)::int as own from ${seedVotes} v
      join public.entries e on e.id = v.entry_id
      where exists (select 1 from public.entries m where m.author_id = v.voter_id
                    and m.root_id = e.root_id)`;
    add("x02", "≤ 3 votes per voter per Drop, ≤ 1 per entry, none on own entry/chain", over + dup + own === 0,
      `${over} over 3, ${dup} duplicates, ${own} on own chain`);
  }

  // x03 no vote before its entry or after close / now
  {
    const [{ bad }] = await sql`select count(*)::int as bad from ${seedVotes} v
      join public.entries e on e.id = v.entry_id join public.drops d on d.id = v.drop_id
      where v.created_at < e.created_at
         or (d.closes_at is not null and v.created_at > d.closes_at)
         or v.created_at > now()`;
    const where = bad ? (await sql`select d.title, count(*)::int as n,
        count(*) filter (where v.created_at < e.created_at)::int as before_entry,
        count(*) filter (where v.created_at > d.closes_at)::int as after_close,
        count(*) filter (where v.created_at > now())::int as future
      from ${seedVotes} v join public.entries e on e.id = v.entry_id join public.drops d on d.id = v.drop_id
      where v.created_at < e.created_at or (d.closes_at is not null and v.created_at > d.closes_at) or v.created_at > now()
      group by 1 order by 2 desc limit 4`).map((r) => `${r.title} ${r.n} (before entry ${r.before_entry}, after close ${r.after_close}, future ${r.future})`).join("; ") : "";
    add("x03", "no vote before its entry or after close/now", bad === 0, `${bad} violations${where ? `: ${where}` : ""}`);
  }

  // x04 artist_pick finalists = top 3 by votes (as a set)
  {
    const list = ctx.contentDrops
      .filter((d) => d.status === "finalists" || (["closed", "made_real"].includes(d.status) && d.rules.decision === "artist_pick"))
      .map((d) => d.id).filter(has);
    const bad = [];
    for (const local of list) {
      const [d] = await sql`select final_shortlist from public.drops where id = ${D(local)}`;
      const top = await sql`select id from public.entries where drop_id = ${D(local)} and status = 'published'
                            order by votes_count desc, created_at asc limit 3`;
      const a = new Set(d.final_shortlist);
      if (top.length !== a.size || !top.every((r) => a.has(r.id))) bad.push(local);
    }
    add("x04", "artist_pick finalists equal the top 3 by votes", bad.length === 0,
      bad.length ? `mismatch: ${bad.join(", ")}` : `${list.length} Drops ok`);
  }

  // x05 crowd winners are the top entry
  {
    const list = ctx.contentDrops
      .filter((d) => ["closed", "made_real"].includes(d.status) && (d.rules.decision ?? "crowd") === "crowd")
      .map((d) => d.id).filter(has);
    const bad = [];
    for (const local of list) {
      const [d] = await sql`select winner_entry_id from public.drops where id = ${D(local)}`;
      const [top] = await sql`select id from public.entries where drop_id = ${D(local)} and status = 'published'
                              order by votes_count desc, created_at asc limit 1`;
      if (!top || top.id !== d.winner_entry_id) bad.push(local);
    }
    add("x05", "crowd winners are the top entry by votes", bad.length === 0,
      bad.length ? `mismatch: ${bad.join(", ")}` : `${list.length} Drops ok`);
  }

  // x06 live leaders
  {
    const leaders = [["drop_nora_verse2", "e_nv_5"], ["drop_inna_title", "e_inn_3"], ["drop_antonia_title", "e_ant_1"],
      ["drop_bp_sunday_close", "e_bp_1"], ["drop_bp_tee", "e_tee_5"], ["drop_motans_verse2", "e_mt_10"]].filter(([d]) => has(d));
    const bad = [];
    for (const [d, e] of leaders) {
      const [top] = await sql`select id from public.entries where drop_id = ${D(d)} and status = 'published'
                              order by votes_count desc, created_at asc limit 1`;
      if (top?.id !== E(e)) bad.push(`${d} (want ${e})`);
    }
    if (has("drop_nibiru_nye_encore")) {
      const rows = await sql`select payload->>'option_id' as o, sum(votes_count)::int as n from public.entries
                             where drop_id = ${D("drop_nibiru_nye_encore")} group by 1 order by 2 desc`;
      if (rows[0]?.o !== "o1") bad.push(`drop_nibiru_nye_encore (want o1, got ${rows[0]?.o})`);
    }
    add("x06", "live leaders", bad.length === 0, bad.length ? bad.join("; ") : "all leaders as planned");
  }

  // x07 I1: refs on e_nv_5 and sign-ups through its shares
  if (has("drop_nora_verse2")) {
    const [{ refs, total }] = await sql`select count(*) filter (where ref_entry_id = entry_id)::int as refs,
      count(*)::int as total from ${seedVotes} v where entry_id = ${E("e_nv_5")}`;
    const [{ joined }] = await sql`select count(*)::int as joined from public.profiles p
      join public.shares s on p.joined_via = 'share:' || s.id::text where s.entry_id = ${E("e_nv_5")}`;
    const share = pct(refs, total);
    add("x07", "I1: e_nv_5 votes via its share 35–41%, ≥ 120 joined via e_nv_5", share >= 35 && share <= 41 && joined >= 120,
      `${f1(share)} (${refs}/${total}), ${joined} joined`);
  } else skip("x07", "I1", "drop_nora_verse2 not loaded");

  // x08 I2: share of all votes on remixes
  {
    const [{ remix, total }] = await sql`select count(*) filter (where e.generation >= 1)::int as remix, count(*)::int as total
      from ${seedVotes} v join public.entries e on e.id = v.entry_id`;
    const s = pct(remix, total);
    const [{ re, all }] = await sql`select count(*) filter (where parent_id is not null)::int as re, count(*)::int as "all"
      from public.entries where id::text like ${like}`;
    add("x08", "I2: remixes take 30–36% of votes", s >= 30 && s <= 36, `${f1(s)}; remixes ${re} of ${all} entries (${f1(pct(re, all))})`);
  }

  // x09 I3: Moldova on Irina Rimes
  if (has("drop_irina_title")) {
    const d = D("drop_irina_title");
    const [r] = await sql`select
        count(*) filter (where country_code = 'MD')::int as md,
        count(*) filter (where country_code is not null)::int as geo,
        count(*) filter (where country_code = 'MD' and entry_id = ${E("e_irt_4")})::int as md4,
        count(*) filter (where country_code = 'RO')::int as ro,
        count(*) filter (where country_code = 'RO' and entry_id = ${E("e_irt_4")})::int as ro4
      from ${seedVotes} v where drop_id = ${d}`;
    const mdShare = pct(r.md, r.geo);
    const md4 = pct(r.md4, r.md);
    const ro4 = pct(r.ro4, r.ro);
    add("x09", "I3: MD 19–23% of votes; MD → e_irt_4 ≥ 21%; RO → e_irt_4 ≤ 14%",
      mdShare >= 19 && mdShare <= 23 && md4 >= 21 && ro4 <= 14, `MD ${f1(mdShare)}, MD→irt_4 ${f1(md4)}, RO→irt_4 ${f1(ro4)}`);
  } else skip("x09", "I3", "drop_irina_title not loaded");

  // x10 I4: diaspora picks English/bilingual titles
  if (has("drop_irina_title")) {
    const en = ["e_irt_2", "e_irt_3", "e_irt_8", "e_irt_10"].map(E);
    const [r] = await sql`select
        count(*) filter (where city = any(${diaspora}))::int as dia,
        count(*) filter (where city = any(${diaspora}) and entry_id = any(${en}::uuid[]))::int as dia_en,
        count(*) filter (where country_code = 'RO')::int as ro,
        count(*) filter (where country_code = 'RO' and entry_id = any(${en}::uuid[]))::int as ro_en
      from ${seedVotes} v where drop_id = ${D("drop_irina_title")}`;
    const a = pct(r.dia_en, r.dia);
    const b = pct(r.ro_en, r.ro);
    add("x10", "I4: diaspora → EN/bilingual ≥ 46% (RO ≤ 37%)", a >= 46 && b <= 37, `diaspora ${f1(a)}, RO ${f1(b)}`);
  } else skip("x10", "I4", "drop_irina_title not loaded");

  // x11 I5: INNA global
  if (has("drop_inna_title")) {
    const d = D("drop_inna_title");
    const [r] = await sql`select count(*) filter (where city = any(${global}))::int as g,
        count(*) filter (where city is not null)::int as geo from ${seedVotes} v where drop_id = ${d}`;
    const cities = await sql`select city, count(*)::int as n from ${seedVotes} v
      where drop_id = ${d} and city is not null group by 1 order by 2 desc limit 3`;
    const g = pct(r.g, r.geo);
    add("x11", "I5: global 40–48% of INNA votes; Istanbul #2 after Bucharest",
      g >= 40 && g <= 48 && cities[0]?.city === "Bucharest" && cities[1]?.city === "Istanbul",
      `global ${f1(g)}; top cities ${cities.map((c) => `${c.city} ${c.n}`).join(", ")}`);
  } else skip("x11", "I5", "drop_inna_title not loaded");

  // x12 I6: Beach, Please! Sunday close by city
  if (has("drop_bp_sunday_close")) {
    const d = D("drop_bp_sunday_close");
    const rows = await sql`select v.city, e.payload->>'artist' as artist, count(*)::int as n from ${seedVotes} v
      join public.entries e on e.id = v.entry_id where v.drop_id = ${d} and v.city is not null group by 1, 2`;
    const sum = (pred) => rows.filter(pred).reduce((s, r) => s + r.n, 0);
    const cjTm = (r) => r.city === "Cluj-Napoca" || r.city === "Timișoara";
    const ceata = pct(sum((r) => cjTm(r) && r.artist === "Ceață pe Someș"), sum(cjTm));
    const buc = new Map();
    for (const r of rows.filter((x) => x.city === "Bucharest")) buc.set(r.artist, (buc.get(r.artist) ?? 0) + r.n);
    const bucTop = [...buc.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const kosma = pct(sum((r) => r.city === "Constanța" && r.artist === "ZORMAR"), sum((r) => r.city === "Constanța"));
    add("x12", "I6: Ceață ≥ 33% in Cluj+Timișoara; ZETA 21 #1 in Bucharest; ZORMAR ≥ 40% in Constanța",
      ceata >= 33 && bucTop === "ZETA 21" && kosma >= 40, `Ceață ${f1(ceata)}, Bucharest #1 ${bucTop}, ZORMAR ${f1(kosma)}`);
  } else skip("x12", "I6", "drop_bp_sunday_close not loaded");

  // x13 I7: open at the moment
  if (has("drop_cometa_chant") && has("drop_kosma_title")) {
    const [c] = await sql`select count(*) filter (where v.created_at < d.opens_at + interval '2 hours')::int as early,
      count(*)::int as total from ${seedVotes} v join public.drops d on d.id = v.drop_id where d.id = ${D("drop_cometa_chant")}`;
    const [k] = await sql`select count(*) filter (where v.created_at < d.opens_at + interval '24 hours')::int as early,
      count(*)::int as total from ${seedVotes} v join public.drops d on d.id = v.drop_id where d.id = ${D("drop_kosma_title")}`;
    const a = pct(c.early, c.total);
    const b = pct(k.early, k.total);
    add("x13", "I7: Cometa 38–44% in the first 2 h; ZORMAR ≤ 7% in the first 24 h", a >= 38 && a <= 44 && b <= 7,
      `Cometa ${f1(a)}, ZORMAR ${f1(b)}`);
  } else skip("x13", "I7", "cometa/kosma not loaded");

  // x14 I8: the tee chain abroad vs at home
  if (has("drop_bp_tee")) {
    const chain = ["e_tee_1", "e_tee_4", "e_tee_5"].map(E);
    const [r] = await sql`select
        count(*) filter (where city = any(${diaspora}))::int as dia,
        count(*) filter (where city = any(${diaspora}) and entry_id = any(${chain}::uuid[]))::int as dia_c,
        count(*) filter (where country_code = 'RO')::int as ro,
        count(*) filter (where country_code = 'RO' and entry_id = any(${chain}::uuid[]))::int as ro_c
      from ${seedVotes} v where drop_id = ${D("drop_bp_tee")}`;
    const a = pct(r.dia_c, r.dia);
    const b = pct(r.ro_c, r.ro);
    add("x14", "I8: diaspora → coordinates chain ≥ 62% (RO ≤ 44%)", a >= 62 && b <= 44, `diaspora ${f1(a)}, RO ${f1(b)}`);
  } else skip("x14", "I8", "drop_bp_tee not loaded");

  // x15 Ceață proof filled with the real counts
  if (has("drop_ceata_title")) {
    const [d] = await sql`select made_real->>'text' as text, votes_count, participants_count from public.drops
                          where id = ${D("drop_ceata_title")}`;
    const v = d.votes_count.toLocaleString("en-US");
    const p = d.participants_count.toLocaleString("en-US");
    add("x15", "Ceață proof shows the real vote and participant counts",
      !/[{}]/.test(d.text) && d.text.includes(`${v} votes`) && d.text.includes(`${p} fans`), `"…with ${v} votes from ${p} fans"`);
  } else skip("x15", "Ceață proof", "drop_ceata_title not loaded");

  // x16 N-31: seeded accounts never touch real users' rows
  {
    const [r] = await sql`select
      (select count(*) from public.votes v join public.drops d on d.id = v.drop_id
         where v.voter_id::text like ${like} and d.id::text not like ${like})::int as votes,
      (select count(*) from public.follows where follower_id::text like ${like} and followee_id::text not like ${like})::int as follows,
      (select count(*) from public.likes where user_id::text like ${like} and target_id::text not like ${like})::int as likes,
      (select count(*) from public.comments where author_id::text like ${like} and target_id::text not like ${like})::int as comments,
      (select count(*) from public.notifications where actor_id::text like ${like} and user_id::text not like ${like}
         and id::text like ${like})::int as notes`;
    const n = r.votes + r.follows + r.likes + r.comments + r.notes;
    add("x16", "N-31: no seeded row points at a real user's content", n === 0, n ? JSON.stringify(r) : "0 rows");
  }

  // x17 C3-06: live seed Drops close after the pitch
  {
    const rows = await sql`select title, closes_at from public.drops where id::text like ${like} and status = 'live'
                           and (closes_at is null or closes_at < ${new Date(ctx.minCloseAt)})`;
    add("x17", `every live seed Drop closes after ${new Date(ctx.minCloseAt).toISOString()}`, rows.length === 0,
      rows.length ? rows.map((r) => r.title).join("; ") : "ok");
  }

  // x18 C2-02: the Pescăruș winner is generation 3 with credits 50/12.5/12.5/25
  if (has("drop_pescarus_line")) {
    const [w] = await sql`select e.generation from public.drops d join public.entries e on e.id = d.winner_entry_id
                          where d.id = ${D("drop_pescarus_line")}`;
    const cr = await sql`select c.share_pct::float as s, e.generation from public.credits c
                         join public.entries e on e.id = c.entry_id where c.drop_id = ${D("drop_pescarus_line")} order by e.generation desc`;
    const split = cr.map((r) => r.s).join("/");
    add("x18", "Pescăruș winner is a generation-3 remix, credits 50/12.5/12.5/25", w?.generation === 3 && split === "50/12.5/12.5/25",
      `winner generation ${w?.generation}, credits ${split}`);
  } else skip("x18", "Pescăruș chain", "drop_pescarus_line not loaded");

  // x19 every seeded Drop is demo data (never the "Live · real people" badge)
  {
    const [r] = await sql`select count(*)::int as n from public.drops where id::text like ${like} and is_live_real`;
    add("x19", "every seeded Drop shows Demo data (is_live_real = false)", r.n === 0, `${r.n} marked live-real`);
  }

  // x20 PRODUCT_MODEL §3.6: every demo-concept Drop is OPEN for the event (live, most votes wins, no
  //     winner, no proof, closes after 14 Dec 12:00 Bucharest)
  {
    const rows = await sql`select d.title, d.status, d.rules->>'decision' as decision, d.closes_at from public.drops d
      join public.profiles p on p.id = d.owner_id
      where d.id::text like ${like} and p.demo_note is not null
        and (d.status <> 'live' or coalesce(d.rules->>'decision', '') <> 'crowd' or d.winner_entry_id is not null
             or d.made_real is not null or d.closes_at is null or d.closes_at <= '2026-12-14T10:00:00Z'::timestamptz)`;
    add("x20", "§3.6 every demo-concept Drop is OPEN, most votes wins, closes after 14 Dec 12:00", rows.length === 0,
      rows.length ? rows.map((r) => `${r.title} (${r.status}, ${r.decision})`).join("; ") : "ok");
  }

  // x21 §6.7 / row 8: no disclaimer in a seeded title, brief or reward label ("demo concept" is the tag's)
  {
    const rows = await sql`select title from public.drops d where d.id::text like ${like}
      and (d.title ~* 'demo concept' or d.brief ~* 'demo concept' or exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(d.rules->'rewards') = 'array' then d.rules->'rewards' else '[]'::jsonb end) r
        where r->>'label' ~* 'demo concept|royalt|%'))`;
    add("x21", "no 'demo concept' in seeded titles or briefs; no disclaimer, royalty or % in a reward label (§0.10)", rows.length === 0,
      rows.length ? rows.map((r) => r.title).join("; ") : "ok");
  }

  // x22 §6.7: no seeded account has the verified tick except @drops; demo notes say "with the organisers' permission"
  {
    const ticks = await sql`select handle from public.profiles where id::text like ${like} and verified and handle <> 'drops'`;
    const notes = await sql`select handle from public.profiles where id::text like ${like} and demo_note is not null
      and demo_note not like '%with the organisers'' permission%'`;
    add("x22", "only @drops is verified; every demo note says 'with the organisers' permission'", ticks.length === 0 && notes.length === 0,
      `ticks: ${ticks.map((r) => r.handle).join(", ") || "none"}; notes without permission: ${notes.map((r) => r.handle).join(", ") || "none"}`);
  }

  // x23 §3.2: the FINAL VOTE example is in its live final (top 3 by open votes, final votes in), fictional owner
  {
    const finals = ctx.contentDrops.filter((d) => d.final).map((d) => d.id).filter(has);
    const bad = [];
    for (const local of finals) {
      const [d] = await sql`select d.status, d.phase, d.final_shortlist, d.final_votes_count, d.final_closes_at, p.demo_note
        from public.drops d join public.profiles p on p.id = d.owner_id where d.id = ${D(local)}`;
      const top = await sql`select e.id from public.entries e where e.drop_id = ${D(local)} and e.status = 'published'
        order by e.votes_count desc, e.created_at asc limit 3`;
      const want = ctx.contentDrops.find((x) => x.id === local).final.votes;
      const okTop = top.length === d.final_shortlist.length && top.every((r) => d.final_shortlist.includes(r.id));
      if (d.status !== "finalists" || d.phase !== "final" || !okTop || d.final_votes_count !== want || d.final_closes_at || d.demo_note) {
        bad.push(`${local} (${d.status}/${d.phase}, top3 ${okTop}, final votes ${d.final_votes_count}/${want})`);
      }
    }
    if (!finals.length) skip("x23", "FINAL VOTE example", "none loaded");
    else add("x23", "FINAL VOTE example: live final, top 3 by open votes, final votes in, fictional owner", bad.length === 0, bad.length ? bad.join("; ") : `${finals.length} ok`);
  }

  // x24 row 28 / §4.4: exactly one sponsored seeded Drop, a fictional brand on a fictional owner's Drop
  {
    const rows = await sql`select d.title, d.config->'sponsor'->>'handle' as brand, p.demo_note as owner_note, b.demo_note as brand_note, b.kind
      from public.drops d join public.profiles p on p.id = d.owner_id
      left join public.profiles b on b.handle = d.config->'sponsor'->>'handle'
      where d.id::text like ${like} and d.config ? 'sponsor'`;
    const ok = rows.length === 1 && !rows[0].owner_note && !rows[0].brand_note && rows[0].kind === "brand";
    add("x24", "one sponsored Drop: fictional brand, fictional owner", ok, rows.map((r) => `${r.title} · Presented by @${r.brand}`).join("; ") || "none");
  }

  // x25 fictional owners wear their logo: avatar.photo = <own id>/<handle>-<hash>.webp; fans and demo concepts don't get one from the seed
  {
    const rows = await sql`select handle, kind, demo_note, avatar->>'photo' as photo, id::text as id from public.profiles
      where id::text like ${like} and kind <> 'fan' and demo_note is null`;
    const want = new Set(ctx.logoHandles ?? []);
    const bad = rows.filter((r) => want.has(r.handle) !== (typeof r.photo === "string" && r.photo.startsWith(`${r.id}/${r.handle}-`) && r.photo.endsWith(".webp")));
    const missing = [...want].filter((h) => !rows.some((r) => r.handle === h));
    if (!want.size) skip("x25", "fictional owners' logos", "no logos planned (--no-logos or none on disk)");
    else add("x25", "fictional owners wear their logo as avatar.photo (own-id folder)", bad.length === 0 && missing.length === 0,
      bad.length || missing.length ? `wrong: ${bad.map((r) => r.handle).join(", ")}; missing: ${missing.join(", ")}` : `${want.size} logos`);
  }

  return out;
}
