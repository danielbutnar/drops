-- Owner booking sheet for the seeded lineup Drop (Beach, Please! Sunday closer): genre/mood tags,
-- home city, set type and a one-line pitch per act, and what the slot wants. Owner-supplied facts
-- only, no external stats. Idempotent: merges by act name into drops.config; safe to re-run.
-- usage: node scripts/db.mjs seed supabase/seed/lineup_attrs.sql
with attrs(name, a) as (values
  ('ZETA 21', '{"tags":["electronic","drum & bass","high-energy"],"home":"Bucharest","set":"DJ + MC","pitch":"Fast, loud and made for a crowd that refuses to go home."}'::jsonb),
  ('Ceață pe Someș', '{"tags":["indie","dream pop","singalong"],"home":"Cluj-Napoca","set":"Live band","pitch":"Guitars, fog machines and a chorus the whole field already knows."}'::jsonb),
  ('Nora Vânt', '{"tags":["electronic","vocal","late-night"],"home":"Iași","set":"Live A/V","pitch":"A live voice over modular synths, with visuals made for the big screens."}'::jsonb),
  ('INNA', '{"tags":["dance-pop","house","big finish"],"home":"Bucharest","set":"Live show","pitch":"Dance-pop built for a beach at night."}'::jsonb),
  ('Carla''s Dreams', '{"tags":["pop","electronic","singalong"],"home":"Chișinău","set":"Live show","pitch":"A live show the crowd sings back from the first line."}'::jsonb),
  ('Irina Rimes', '{"tags":["pop","ballads","singalong"],"home":"Bucharest","set":"Live band","pitch":"A big voice and a slow-burn finale."}'::jsonb),
  ('Holy Molly', '{"tags":["dance-pop","summer","big finish"],"home":"Bucharest","set":"Live show","pitch":"Summer anthems for the last hour of the weekend."}'::jsonb),
  ('Antonia', '{"tags":["pop","dance","summer"],"home":"Bucharest","set":"Live show","pitch":"Pop hooks and a high-energy close."}'::jsonb),
  ('Alina Eremia', '{"tags":["pop","soul"],"home":"Bucharest","set":"Live band","pitch":"Soulful pop with a full live band."}'::jsonb),
  ('Minelli', '{"tags":["electro-pop","late-night"],"home":"Bucharest","set":"Live show","pitch":"Moody electro-pop for the hour after midnight."}'::jsonb),
  ('ZORMAR', '{"tags":["electronic","melodic techno","late-night"],"home":"Constanța","set":"DJ set","pitch":"Builds for 90 minutes and lands the last drop at first light over the sea."}'::jsonb)
)
update public.drops d
set config = jsonb_set(
  jsonb_set(d.config, '{wants}', '["electronic","late-night","big finish"]'::jsonb),
  '{candidates}',
  (select jsonb_agg(c || coalesce((select a from attrs where attrs.name = c->>'name'), '{}'::jsonb) order by o)
   from jsonb_array_elements(d.config->'candidates') with ordinality as t(c, o)))
where d.id = '5eed5eed-82e0-4ede-8406-1130eb4b3678' and d.type = 'lineup';
