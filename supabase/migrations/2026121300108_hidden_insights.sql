-- Slice 8: a hidden Drop (drops.hidden_at, 2026121223308_hidden_drops) leaves insights too: the
-- overview, the taste map, cities and cards all read their Drops through insights_drops, which is
-- called from security definer functions (no RLS there), so it filters hidden_at itself.
create or replace function public.insights_drops(p_owner uuid, p_drop uuid, p_type text)
returns setof public.drops language sql stable as $$
  select d.* from public.drops d join public.profiles o on o.id = d.owner_id
  where d.status <> 'draft' and not o.is_test and d.hidden_at is null
    and (p_owner is null or d.owner_id = p_owner)
    and (p_owner is null or not d.is_live_real or d.owner_id is not distinct from auth.uid())
    and (p_drop is null or d.id = p_drop)
    and (p_type is null or d.type = p_type)
$$;

revoke all on function public.insights_drops(uuid, uuid, text) from public, anon, authenticated;
