// Step 2 of the seed load, shared with its test (scripts/seed/prune.test.mjs): remove seeded rows
// that are no longer in the plan, but never one a real user touched (C3-06).
export async function pruneStale(tx, { like, dropIds, entryIds, userIds }) {
  // 2. seeded Drops, entries and people that are no longer in the plan (e.g. a type turned off).
  //    C3-06: deleting cascades (entries, votes, participants, shares, credits) to real users'
  //    rows, and orphans their comments and likes. So a stale seeded row that any real (non-seed)
  //    user touched is never deleted: it stays in place, untouched. Only untouched ones go.
  await tx`update public.drops set winner_entry_id = null where id::text like ${like}`;
  const touchedDrops = (await tx`
    select d.id from public.drops d
    where d.id::text like ${like} and not (d.id = any(${dropIds}::uuid[])) and (
      exists (select 1 from public.entries e where e.drop_id = d.id and e.id::text not like ${like})
      or exists (select 1 from public.votes v where v.drop_id = d.id and v.voter_id::text not like ${like})
      or exists (select 1 from public.drop_participants p where p.drop_id = d.id and p.user_id::text not like ${like})
      or exists (select 1 from public.shares s where s.drop_id = d.id and s.id::text not like ${like})
      or exists (select 1 from public.credits c where c.drop_id = d.id and c.user_id::text not like ${like})
      or exists (select 1 from public.comments c where c.author_id::text not like ${like}
                 and ((c.target_kind = 'drop' and c.target_id = d.id)
                      or (c.target_kind = 'entry' and c.target_id in (select e.id from public.entries e where e.drop_id = d.id))))
      or exists (select 1 from public.likes l where l.user_id::text not like ${like}
                 and ((l.target_kind = 'drop' and l.target_id = d.id)
                      or (l.target_kind = 'entry' and l.target_id in (select e.id from public.entries e where e.drop_id = d.id)))))`).map((r) => r.id);
  const touchedEntries = (await tx`
    select e.id from public.entries e
    where e.id::text like ${like} and not (e.id = any(${entryIds}::uuid[])) and (
      e.drop_id = any(${touchedDrops}::uuid[])
      or exists (select 1 from public.votes v where v.entry_id = e.id and v.voter_id::text not like ${like})
      or exists (select 1 from public.entries r where (r.parent_id = e.id or r.root_id = e.id) and r.id::text not like ${like})
      or exists (select 1 from public.shares s where s.entry_id = e.id and s.id::text not like ${like})
      or exists (select 1 from public.credits c where c.entry_id = e.id and c.user_id::text not like ${like})
      or exists (select 1 from public.comments c where c.target_kind = 'entry' and c.target_id = e.id and c.author_id::text not like ${like})
      or exists (select 1 from public.likes l where l.target_kind = 'entry' and l.target_id = e.id and l.user_id::text not like ${like}))`).map((r) => r.id);
  await tx`delete from public.entries where id::text like ${like} and not (id = any(${entryIds}::uuid[]))
    and not (id = any(${touchedEntries}::uuid[]))`;
  await tx`delete from public.drops where id::text like ${like} and not (id = any(${dropIds}::uuid[]))
    and not (id = any(${touchedDrops}::uuid[]))`;
  // People: keep a stale seeded account that still owns a kept Drop or entry, or that a real user follows.
  const keptUsers = (await tx`
    select u.id from auth.users u
    where u.id::text like ${like} and not (u.id = any(${userIds}::uuid[])) and (
      exists (select 1 from public.drops d where d.owner_id = u.id)
      or exists (select 1 from public.entries e where e.author_id = u.id)
      or exists (select 1 from public.follows f where f.followee_id = u.id and f.follower_id::text not like ${like}))`).map((r) => r.id);
  await tx`delete from auth.users where id::text like ${like} and not (id = any(${userIds}::uuid[]))
    and not (id = any(${keptUsers}::uuid[]))`;
  if (touchedDrops.length + touchedEntries.length + keptUsers.length > 0) {
    console.log(`  kept (real users touched them, so never deleted): ${touchedDrops.length} Drops, ${touchedEntries.length} entries, ${keptUsers.length} accounts no longer in the plan`);
  }
  return { touchedDrops, touchedEntries, keptUsers };
}
