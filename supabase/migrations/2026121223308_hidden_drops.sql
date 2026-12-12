-- Slice 8: a Drop can be taken off the product surface reversibly (13 Dec: the lyric format is
-- cut from the demo; its Drops are hidden, never deleted). hidden_at set = the Drop and its
-- entries are invisible to every app reader (anon and signed-in, owner included): feed, Discover,
-- search, profiles, the shelves, the nav and direct links. Service jobs (service role, security
-- definer functions) still see them. Undo: update drops set hidden_at = null, hidden_note = null.
-- scripts/seed/no-lines.mjs sets and clears it.

alter table public.drops add column if not exists hidden_at timestamptz;
alter table public.drops add column if not exists hidden_note text;

drop policy if exists drops_select_visible on public.drops;
create policy drops_select_visible on public.drops
  for select to anon, authenticated
  using (hidden_at is null and (status <> 'draft' or owner_id = (select auth.uid())));

-- An entry is visible only while its Drop is: the subquery runs under the drops policy above, so
-- a hidden Drop (or someone else's draft) takes its entries with it. One hashed lookup per query.
drop policy if exists entries_select_visible on public.entries;
create policy entries_select_visible on public.entries
  for select to anon, authenticated
  using (
    drop_id in (select d.id from public.drops d)
    and (
      (status = 'published' and not exists (
        select 1 from public.blocks b
        where b.blocker_id = (select auth.uid()) and b.blocked_id = entries.author_id))
      or author_id = (select auth.uid())
      or exists (
        select 1 from public.drops d
        where d.id = entries.drop_id and d.owner_id = (select auth.uid())
      )
    )
  );
