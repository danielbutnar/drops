-- Slice 8: notifications about a hidden Drop (drops.hidden_at, 2026121223308_hidden_drops) are not
-- readable, so the inbox list and the unread badge count the same rows. The subquery runs under the
-- drops policy: a hidden Drop is not in it. Undo the hide and they come back, read state intact.
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()) and (drop_id is null or drop_id in (select d.id from public.drops d)));
