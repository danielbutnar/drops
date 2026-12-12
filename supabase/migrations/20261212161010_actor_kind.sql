-- Slice 10 (R033): actors are a profile kind (PROMPT.md names them outright). Additive: the kind
-- check gains 'actor'; every existing value stays valid. The seed adds one fictional actor.
alter table public.profiles drop constraint if exists profiles_kind_check;
alter table public.profiles add constraint profiles_kind_check
  check (kind in ('fan','artist','festival','venue','label','brand','film','creator','club','studio','streamer','comedian','actor'));
