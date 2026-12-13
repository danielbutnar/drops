-- Booking sheet for the seeded lineup Drop (Beach, Please! Beach Stage, Sunday night closer), a demo concept:
-- genre/mood tags, home city, set type and a one-line pitch per act, and what the slot wants.
-- Light demo notes, allowed in the hackathon's scope (Daniel 03:10); INNA's home is Mangalia (her birthplace),
-- not Bucharest. Roster acts carry fictional=false. No external stats: every fan number comes from real rows.
-- Idempotent: merges by act name into drops.config; safe to re-run.
-- usage: node scripts/db.mjs seed supabase/seed/lineup_attrs.sql
with attrs(name, a) as (values
  ('ZORMAR', '{"fictional":true,"tags":["electronic","melodic techno","late-night"],"home":"Constanța","set":"DJ set","pitch":"Builds for 90 minutes and lands the last drop at first light over the sea."}'::jsonb),
  ('ZETA 21', '{"fictional":true,"tags":["electronic","drum & bass","high-energy"],"home":"Bucharest","set":"DJ + MC","pitch":"Fast, loud and made for a crowd that refuses to go home."}'::jsonb),
  ('Ceață pe Someș', '{"fictional":true,"tags":["indie","dream pop","singalong"],"home":"Cluj-Napoca","set":"Live band","pitch":"Guitars, fog machines and a chorus the whole field already knows."}'::jsonb),
  ('Nora Vânt', '{"fictional":true,"tags":["electronic","vocal","late-night"],"home":"Iași","set":"Live A/V","pitch":"A live voice over modular synths, with visuals made for the big screens."}'::jsonb),
  ('INNA', '{"fictional":false,"tags":["dance-pop","house","big finish"],"home":"Mangalia","set":"Live show","pitch":"Dance-pop built for a beach at night."}'::jsonb),
  ('Carla''s Dreams', '{"fictional":false,"tags":["pop","electronic","singalong"],"home":"Chișinău","set":"Live show","pitch":"A live show the crowd sings back from the first line."}'::jsonb),
  ('Irina Rimes', '{"fictional":false,"tags":["pop","ballads","singalong"],"home":"Bucharest","set":"Live band","pitch":"A big voice and a slow-burn finale."}'::jsonb),
  ('Holy Molly', '{"fictional":false,"tags":["dance-pop","summer","big finish"],"home":"Bucharest","set":"Live show","pitch":"Summer anthems for the last hour of the weekend."}'::jsonb),
  ('Antonia', '{"fictional":false,"tags":["pop","dance","summer"],"home":"Bucharest","set":"Live show","pitch":"Pop hooks and a high-energy close."}'::jsonb),
  ('Alina Eremia', '{"fictional":false,"tags":["pop","soul"],"home":"Bucharest","set":"Live band","pitch":"Soulful pop with a full live band."}'::jsonb),
  ('Minelli', '{"fictional":false,"tags":["electro-pop","late-night"],"home":"Bucharest","set":"Live show","pitch":"Moody electro-pop for the hour after midnight."}'::jsonb)
)
update public.drops d
set config = jsonb_set(
  d.config || '{"wants":["singalong","big finish","late-night"],"stage":"Beach Stage","slot":"Sunday 11 July 2027, beach closing set, 01:30–03:00"}'::jsonb,
  '{candidates}',
  (select jsonb_agg(
            c || coalesce((select a from attrs where attrs.name = c->>'name'), '{}'::jsonb) order by o)
   from jsonb_array_elements(d.config->'candidates') with ordinality as t(c, o)))
where d.id = '5eed5eed-82e0-4ede-8406-1130eb4b3678' and d.type = 'lineup';

-- The slot (BAR L11, coordinator 02:04): a Global Records pop/dance pool with fictional electronic acts is credible
-- closing the Beach Stage, not as the Main Stage closer of a festival whose 2027 headliners are international rap.
-- The seeded reasons (Sunday night, 2 am, the beach, sunrise) still read true; the one that named the Main Stage follows.
update public.drops
set title = 'Pick who closes the Beach Stage on Sunday night',
    brief = 'Beach, Please! 2027, Sunday night: the last set on the Beach Stage. Pick who closes it, say why, choose the poster. A fans'' vote, not a booking. Most votes wins.'
where id = '5eed5eed-82e0-4ede-8406-1130eb4b3678' and type = 'lineup';

update public.entries
set payload = jsonb_set(payload, '{reason}', to_jsonb(replace(payload->>'reason', 'on the Main Stage', 'on the Beach Stage')))
where drop_id = '5eed5eed-82e0-4ede-8406-1130eb4b3678' and payload->>'reason' like '%on the Main Stage%';
