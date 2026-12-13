-- Slice 12 (overnight): the "checked" quality bar is enforced by the database too, so a hand-made
-- RPC call can't skip the rules the app checks while writing; and the owner can switch the bar
-- on a live Drop.
--
-- 1. app_private.quality_failure(type, config, payload, parent) ports the types' own rules
--    (src/drops/types/*/model.ts, feedback()) and returns the first rule an entry fails, or
--    null. Config values are read with the same defaults and limits as the zod schemas.
--      line (lyric)   syllables within the tolerance (a port of countSyllables in
--                     src/drops/types/shared/text.ts: vowel groups, Romanian diphthongs,
--                     triphthongs and hiatus, silent final -i, English silent -e/-es/-ed),
--                     rhyme with rhyme_target / rhyme_sound (rimeOf + rhymeCheck), and
--                     at most 90 characters (UTF-16, as the app counts)
--      line (script)  1..max_words words, at most 30 syllables, not the cue's own words
--      song_title     1..title_max_words words, at most 40 characters, not the working title
--      lineup         the act is in the pool (unless open_suggestions), a 20..200 character reason
--      choice         an option from the list (unless fans may add one), a 12..140 character why
--      design         a name of at least 2 characters; letters/sky contrast of at least 3:1
--      merch          something to print; a garment and colour from the owner's range; ink
--                     contrast of at least 2.2:1 for lettering
--      remixes        the type's "a remix must change …" rule on top of create_entry's
--                     "not identical"; for lineup and choice, a reason more than 3 edits away
--                     from the original's ("Yours")
--    Not ported, so they stay guides in the app only: "Fresh"/"Unique" and "Yours" against
--    other entries (they depend on a list that may be stale and never block), song_title's mood
--    fit (a word list, a hint more than a rule) and design's "changed a dimension" (the server
--    asks for a new name instead).
--    A payload that doesn't fit the format (no line, no title …) fails as 'format'.
-- 2. create_entry (as in 20261212210212_quality_bar.sql) raises 'quality_rules' (detail: the
--    rule) on a 'checked' Drop. edit_entry (as in 2026121214358_social_fixes.sql) does the same,
--    and on a 'curated' Drop an edit by anyone but the owner goes back to the owner's review.
-- 3. set_drop_quality_bar(drop, bar): the owner switches open | checked | curated while the Drop
--    is a draft or live. It applies to new entries; held entries stay in the owner's queue.

-- ---------------------------------------------------------------------------------------------
-- Text helpers (ports of src/drops/types/shared/text.ts). Letters are Latin (with Latin-1,
-- Extended-A/B and Additional), Greek, Cyrillic, Armenian, Hebrew, Arabic, Devanagari, Thai,
-- Georgian, kana, CJK and Hangul: what \p{L} matches in practice. Whitespace includes the
-- Unicode spaces JavaScript's \s matches.
-- ---------------------------------------------------------------------------------------------
create or replace function app_private.qb_letters(p text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select regexp_replace(coalesce(p, ''),
    '[^A-Za-zªµºÀ-ÖØ-öø-ʯͰ-ͳͶ-ͷͻ-ͽͿΆΈ-ϿЀ-ҁҊ-ԯԱ-Ֆա-ևא-תؠ-يऄ-हก-ะႠ-ჿぁ-ゖァ-ヺ㐀-䶿一-鿿가-힣Ḁ-ỿ]',
    '', 'g')
$$;

/** Lowercase, Romanian cedilla letters to comma letters (fold() in text.ts). */
create or replace function app_private.qb_fold(p text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select translate(lower(coalesce(p, '')),
    'ĂÂÎȘȚŞŢşţÀÁÃÄÅÆÇÈÉÊËÌÍÏÑÒÓÔÕÖØÙÚÛÜÝ',
    'ăâîșțșțșțàáãäåæçèéêëìíïñòóôõöøùúûüý')
$$;

/** Letters and digits only, without accents: what "the same text" means (squash() in text.ts). */
create or replace function app_private.qb_squash(p text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select regexp_replace(
    lower(regexp_replace(normalize(app_private.qb_fold(p), NFD), '[\u0300-\u036f]', '', 'g')),
    '[^0-9A-Za-zªµºÀ-ÖØ-öø-ʯͰ-ͳͶ-ͷͻ-ͽͿΆΈ-ϿЀ-ҁҊ-ԯԱ-Ֆա-ևא-תؠ-يऄ-हก-ะႠ-ჿぁ-ゖァ-ヺ㐀-䶿一-鿿가-힣Ḁ-ỿ]',
    '', 'g')
$$;

create or replace function app_private.qb_trim(p text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select regexp_replace(coalesce(p, ''),
    '^[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$',
    '', 'g')
$$;

/** Length as JavaScript counts it (UTF-16 code units). */
create or replace function app_private.qb_len16(p text)
returns integer
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select char_length(coalesce(p, ''))
    + char_length(regexp_replace(coalesce(p, ''), '[^\U00010000-\U0010FFFF]', '', 'g'))
$$;

/** words() in text.ts: whitespace-separated, without leading/trailing punctuation. */
create or replace function app_private.qb_words(p text)
returns text[]
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(array_agg(w order by i), '{}'::text[])
  from (
    select regexp_replace(t,
             '^[^0-9A-Za-zªµºÀ-ÖØ-öø-ʯͰ-ͳͶ-ͷͻ-ͽͿΆΈ-ϿЀ-ҁҊ-ԯԱ-Ֆա-ևא-תؠ-يऄ-हก-ะႠ-ჿぁ-ゖァ-ヺ㐀-䶿一-鿿가-힣Ḁ-ỿ]+|[^0-9A-Za-zªµºÀ-ÖØ-öø-ʯͰ-ͳͶ-ͷͻ-ͽͿΆΈ-ϿЀ-ҁҊ-ԯԱ-Ֆա-ևא-תؠ-يऄ-हก-ะႠ-ჿぁ-ゖァ-ヺ㐀-䶿一-鿿가-힣Ḁ-ỿ]+$',
             '', 'g') as w,
           i
    from regexp_split_to_table(coalesce(p, ''), '[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+')
         with ordinality as x(t, i)
  ) y
  where w <> ''
$$;

/** wordLang() in text.ts: the language a (folded, letters-only) word is read in. */
create or replace function app_private.qb_word_lang(p_word text, p_drop_lang text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select case
    when p_drop_lang = 'ro' then 'ro'
    when p_drop_lang = 'en' then 'en'
    when p_word ~ '[ăâîșțşţ]' then 'ro'
    when p_word ~ '(oa|ea|ii)$|ului$|ul$|ește$|esc$|^(și|nu|pe|de|la|cu|în|din|mai|tot|să|că|ce|eu|tu|el|ea|noi|voi)$' then 'ro'
    else 'en'
  end
$$;

/**
 * nuclei() in text.ts: the syllable nuclei of a folded, letters-only word, as 1-based
 * [start1, end1, start2, end2, …].
 */
create or replace function app_private.qb_nuclei(p_letters text, p_lang text)
returns integer[]
language plpgsql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
declare
  n integer := char_length(p_letters);
  vowels text := case when p_lang = 'ro' then 'aăâeiîou' else 'aeiouy' end;
  mask boolean[] := '{}';
  ch text;
  nx text;
  v boolean;
  gs integer[] := '{}';
  ge integer[] := '{}';
  s integer[] := '{}';
  e integer[] := '{}';
  i integer;
  j integer;
  k integer;
  g_count integer;
  a integer;
  b integer;
  txt text;
  is_last boolean;
  at_end boolean;
  p integer;
  m integer;
  before text;
  pair text;
  glide boolean;
  tail text;
  before_last text;
  before2 text;
  silent boolean;
  res integer[] := '{}';
begin
  for i in 1..n loop
    ch := substr(p_letters, i, 1);
    v := strpos(vowels, ch) > 0;
    -- English y is a consonant at the start of a word or before a vowel (yes, you, beyond).
    if v and p_lang <> 'ro' and ch = 'y' then
      if i = 1 then
        v := false;
      else
        nx := substr(p_letters, i + 1, 1);
        if nx <> '' and strpos('aeiouy', nx) > 0 and nx <> 'y' then v := false; end if;
      end if;
    end if;
    mask := mask || v;
  end loop;

  i := 1;
  while i <= n loop
    if not mask[i] then i := i + 1; continue; end if;
    j := i;
    while j + 1 <= n and mask[j + 1] loop j := j + 1; end loop;
    gs := gs || i;
    ge := ge || j;
    i := j + 1;
  end loop;

  g_count := coalesce(array_length(gs, 1), 0);
  for k in 1..g_count loop
    a := gs[k];
    b := ge[k];
    txt := substr(p_letters, a, b - a + 1);
    is_last := k = g_count;
    at_end := b = n;

    if p_lang = 'ro' then
      -- Word-final -i (or -ii) after a consonant in a word with an earlier vowel: silent / one glide.
      if is_last and at_end and k > 1 and a > 1 and txt in ('i', 'ii')
         and p_letters not in ('deși', 'mersi', 'taxi', 'kiwi', 'bikini', 'safari', 'colibri', 'ski') then
        if txt = 'ii' then
          s := s || a; e := e || b;
        else
          m := coalesce(array_length(e, 1), 0);
          if m > 0 then e[m] := greatest(e[m], b); end if;
        end if;
        continue;
      end if;
      -- Final -ia / -ie after a consonant in a longer word is a hiatus: fa-mi-li-a, po-e-zi-e.
      if is_last and at_end and k > 1 and a > 1 and txt in ('ia', 'ie') then
        s := s || a; e := e || a;
        s := s || b; e := e || b;
        continue;
      end if;
      p := a;
      while p <= b loop
        if p + 2 <= b and substr(p_letters, p, 3) in ('eai', 'eau', 'iai', 'iau', 'ioa', 'oai', 'eoa', 'iei', 'ieu', 'uai') then
          s := s || p; e := e || (p + 2); p := p + 3;
        elsif p + 1 <= b and substr(p_letters, p, 2) in ('ea', 'eo', 'ia', 'ie', 'io', 'iu', 'oa', 'ua', 'uă', 'ai', 'ăi', 'âi', 'îi', 'ei', 'oi', 'ui', 'au', 'ău', 'âu', 'îu', 'eu', 'ou', 'ii') then
          s := s || p; e := e || (p + 1); p := p + 2;
        else
          s := s || p; e := e || p; p := p + 1;
        end if;
      end loop;
      continue;
    end if;

    -- English.
    if char_length(txt) >= 2 then
      before := case when a > 1 then substr(p_letters, a - 1, 1) else '' end;
      pair := substr(txt, 1, 2);
      -- -tion, -sion, -cial, -gious: the i is a glide.
      glide := before ~ '[tscxg]' and substr(pair, 1, 1) = 'i';
      if pair in ('ia', 'io', 'eo', 'ua', 'uo', 'iu', 'ii', 'eu', 'oe', 'ao') and not glide
         and not (pair = 'ia' and at_end and char_length(txt) = 2 and before ~ '[cgt]') then
        s := s || a; e := e || a;
        s := s || (a + 1); e := e || b;
        continue;
      end if;
    end if;
    s := s || a; e := e || b;
  end loop;

  m := coalesce(array_length(s, 1), 0);
  if p_lang <> 'ro' and m > 1 then
    tail := substr(p_letters, s[m]);
    before_last := case when s[m] > 1 then substr(p_letters, s[m] - 1, 1) else '' end;
    before2 := substr(p_letters, greatest(1, s[m] - 2), s[m] - greatest(1, s[m] - 2));
    silent :=
      (tail = 'e' and not (before_last = 'l' and s[m] >= 3 and strpos('aeiouy', substr(p_letters, s[m] - 2, 1)) = 0))
      or (tail = 'es' and not (before_last ~ '[sxz]') and not (before2 ~ '(ch|sh|ge|ce)$'))
      or (tail = 'ed' and not (before_last ~ '[td]'));
    if silent and e[m] = s[m] then
      e[m - 1] := greatest(e[m - 1], e[m]);
      s := s[1:m - 1];
      e := e[1:m - 1];
    end if;
  end if;

  -- Interleave as [s1, e1, s2, e2, …].
  m := coalesce(array_length(s, 1), 0);
  for k in 1..m loop
    res := res || s[k] || e[k];
  end loop;
  return res;
end;
$$;

/** countSyllables() in text.ts: about how many syllables a line has. */
create or replace function app_private.qb_syllables(p_line text, p_drop_lang text)
returns integer
language plpgsql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
declare
  tok text;
  letters text;
  total integer := 0;
begin
  for tok in
    select x.t from regexp_split_to_table(coalesce(p_line, ''), '[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+') as x(t)
  loop
    if tok = '' then continue; end if;
    letters := app_private.qb_fold(app_private.qb_letters(tok));
    if letters = '' then
      -- Digits read as about one syllable each ("5:04" ≈ 3); pure punctuation has none.
      total := total + char_length(regexp_replace(tok, '[^0-9]', '', 'g'));
      continue;
    end if;
    total := total + greatest(1,
      coalesce(array_length(app_private.qb_nuclei(letters, app_private.qb_word_lang(letters, p_drop_lang)), 1), 0) / 2);
  end loop;
  return total;
end;
$$;

/** rimeOf() in text.ts: the rhyming part of a word, from the (guessed) stressed vowel to the end. */
create or replace function app_private.qb_rime(p_word text, p_drop_lang text)
returns text
language plpgsql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
declare
  letters text := app_private.qb_fold(app_private.qb_letters(p_word));
  lang text;
  ns integer[];
  m integer;
  vowels text;
  ends_in_vowel boolean;
  pick_s integer;
  pick_e integer;
  v_start integer;
  rime text;
begin
  if letters = '' then return ''; end if;
  lang := app_private.qb_word_lang(letters, p_drop_lang);
  ns := app_private.qb_nuclei(letters, lang);
  m := coalesce(array_length(ns, 1), 0) / 2;
  if m = 0 then return replace(letters, 'î', 'â'); end if;
  vowels := case when lang = 'ro' then 'aăâeiîou' else 'aeiouy' end;
  ends_in_vowel := strpos(vowels, right(letters, 1)) > 0 and ns[m * 2] = char_length(letters);
  if lang = 'ro' and ends_in_vowel and m >= 2 then
    pick_s := ns[(m - 1) * 2 - 1]; pick_e := ns[(m - 1) * 2];
  else
    pick_s := ns[m * 2 - 1]; pick_e := ns[m * 2];
  end if;
  -- Inside a nucleus like "ea" or "ia", the rhyme starts at the sounding vowel.
  v_start := pick_s;
  if pick_e > pick_s and lang = 'ro' and substr(letters, pick_s, 1) in ('i', 'u') then v_start := pick_s + 1; end if;
  if pick_e > pick_s and lang = 'ro' and substr(letters, pick_s, 2) = 'ea' then v_start := pick_s + 1; end if;
  rime := replace(substr(letters, v_start), 'î', 'â');
  -- English silent final e: "gone" rhymes on "on".
  if lang = 'en' and char_length(rime) > 2 and right(rime, 1) = 'e'
     and strpos('aeiouy', substr(rime, char_length(rime) - 1, 1)) = 0 then
    return left(rime, -1);
  end if;
  return rime;
end;
$$;

/** rhymeCheck() in text.ts: 'perfect' | 'near' | 'repeat' | 'none' | 'empty'. */
create or replace function app_private.qb_rhyme(p_line text, p_target text, p_drop_lang text, p_sound text)
returns text
language plpgsql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
declare
  words text[] := app_private.qb_words(p_line);
  target_words text[] := app_private.qb_words(p_target);
  word text := coalesce(words[array_length(words, 1)], '');
  w text;
  t text;
  ending text;
  a text;
  b text;
begin
  if word = '' then return 'empty'; end if;
  w := replace(app_private.qb_fold(word), 'î', 'â');
  t := replace(app_private.qb_fold(coalesce(target_words[array_length(target_words, 1)], '')), 'î', 'â');
  if t = '' then return 'perfect'; end if;
  if w = t then return 'repeat'; end if;
  ending := case when coalesce(p_sound, '') <> ''
                 then replace(app_private.qb_fold(regexp_replace(p_sound, '^[-–]', '')), 'î', 'â') else '' end;
  if ending <> '' and right(w, char_length(ending)) = ending then return 'perfect'; end if;
  a := app_private.qb_rime(word, p_drop_lang);
  b := app_private.qb_rime(p_target, p_drop_lang);
  if a <> '' and a = b then return 'perfect'; end if;
  if char_length(a) >= 2 and char_length(b) >= 2
     and (right(a, char_length(b)) = b or right(b, char_length(a)) = a) then
    return 'perfect';
  end if;
  -- Near rhyme: same stressed vowel, or the same last two letters.
  if regexp_replace(a, '[^aăâeiouy]', '', 'g') <> ''
     and regexp_replace(a, '[^aăâeiouy]', '', 'g') = regexp_replace(b, '[^aăâeiouy]', '', 'g') then
    return 'near';
  end if;
  if char_length(w) >= 2 and char_length(t) >= 2 and right(w, 2) = right(t, 2) then return 'near'; end if;
  return 'none';
end;
$$;

/** levenshtein() in text.ts: edit distance (the app asks "within 3 edits?"). */
create or replace function app_private.qb_levenshtein(p_a text, p_b text)
returns integer
language plpgsql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
declare
  a text := coalesce(p_a, '');
  b text := coalesce(p_b, '');
  la integer := char_length(a);
  lb integer := char_length(b);
  prev integer[];
  cur integer[];
  i integer;
  j integer;
begin
  if la = 0 then return lb; end if;
  if lb = 0 then return la; end if;
  prev := array(select generate_series(0, lb));
  for i in 1..la loop
    cur := array[i];
    for j in 1..lb loop
      cur := cur || least(prev[j + 1] + 1, cur[j] + 1,
                          prev[j] + case when substr(a, i, 1) = substr(b, j, 1) then 0 else 1 end);
    end loop;
    prev := cur;
  end loop;
  return prev[lb + 1];
end;
$$;

/** A whole number config value within limits, else the default (zod: .int().min().max().catch()). */
create or replace function app_private.qb_int(p_config jsonb, p_key text, p_default integer, p_min integer, p_max integer)
returns integer
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select case
    when jsonb_typeof(p_config -> p_key) = 'number'
         and (p_config ->> p_key)::numeric = trunc((p_config ->> p_key)::numeric)
         and (p_config ->> p_key)::numeric between p_min and p_max
      then (p_config ->> p_key)::numeric::integer
    else p_default
  end
$$;

/** contrast() in design/merch model.ts: WCAG contrast of two #rrggbb colours. */
create or replace function app_private.qb_contrast(p_a text, p_b text)
returns double precision
language plpgsql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
declare
  la double precision;
  lb double precision;
  hex text;
  ch double precision[];
  x double precision;
  k integer;
  lum double precision[] := '{}';
begin
  foreach hex in array array[p_a, p_b] loop
    ch := '{}';
    for k in 0..2 loop
      x := ('x' || lpad(substr(hex, 2 + k * 2, 2), 8, '0'))::bit(32)::integer / 255.0;
      ch := ch || case when x <= 0.03928 then x / 12.92 else power((x + 0.055) / 1.055, 2.4) end;
    end loop;
    lum := lum || (0.2126 * ch[1] + 0.7152 * ch[2] + 0.0722 * ch[3]);
  end loop;
  la := lum[1];
  lb := lum[2];
  return (greatest(la, lb) + 0.05) / (least(la, lb) + 0.05);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The rules, per type. Null = the entry passes; otherwise the rule it fails.
-- ---------------------------------------------------------------------------------------------
create or replace function app_private.quality_failure(p_type text, p_config jsonb, p_payload jsonb, p_parent jsonb default null)
returns text
language plpgsql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
declare
  c jsonb := case when jsonb_typeof(p_config) = 'object' then p_config else '{}'::jsonb end;
  v_text text;
  v_lang text;
  v_n integer;
  v_max integer;
  v_target integer;
  v_tol integer;
  v_ok boolean;
  v_sound text;
  v_label text;
  v_why text;
  v_hex text;
  v_bg text;
  v_primary text;
  v_glow text;
  v_ink text;
  v_garment text;
  v_garments text[];
  v_colors text[];
  v_lines integer;
begin
  if jsonb_typeof(p_payload) is distinct from 'object' then return 'format'; end if;

  if p_type = 'line' then
    if jsonb_typeof(p_payload -> 'line') is distinct from 'string' then return 'format'; end if;
    v_text := app_private.qb_trim(p_payload ->> 'line');
    if v_text = '' then return 'format'; end if;
    v_lang := case when jsonb_typeof(c -> 'language') = 'string' and char_length(app_private.qb_trim(c ->> 'language')) <= 10
                   then app_private.qb_trim(c ->> 'language') else 'en' end;
    if c ->> 'mode' = 'script' then
      v_n := coalesce(array_length(app_private.qb_words(v_text), 1), 0);
      v_max := app_private.qb_int(c, 'max_words', 12, 3, 40);
      if v_n = 0 or v_n > v_max then return 'words'; end if;
      if app_private.qb_syllables(v_text, v_lang) > 30 then return 'breath'; end if;
      if app_private.qb_squash(v_text) = app_private.qb_squash(c #>> '{cue,line}') then return 'cue'; end if;
    else
      v_target := app_private.qb_int(c, 'target_syllables', 8, 2, 30);
      v_tol := app_private.qb_int(c, 'syllable_tolerance', 1, 0, 4);
      if abs(app_private.qb_syllables(v_text, v_lang) - v_target) > v_tol then return 'syllables'; end if;
      if coalesce(c ->> 'rhyme_target', '') <> '' then
        -- Any of the owner's rhyme sounds ("-ight|-ite") may match; without one, the rime does.
        select coalesce(bool_or(app_private.qb_rhyme(v_text, c ->> 'rhyme_target', v_lang, u.snd) in ('perfect', 'near')), false)
          into v_ok
          from unnest(coalesce(
            (select array_agg(btrim(r.part)) from regexp_split_to_table(coalesce(c ->> 'rhyme_sound', ''), '[|,/]') as r(part)
              where btrim(r.part) <> ''),
            array[null::text])) as u(snd);
        if not v_ok then return 'rhyme'; end if;
      end if;
      if app_private.qb_len16(v_text) > 90 then return 'length'; end if;
    end if;
    if p_parent is not null and app_private.qb_squash(v_text) = app_private.qb_squash(p_parent ->> 'line') then
      return 'remix';
    end if;
    return null;
  end if;

  if p_type = 'song_title' then
    if jsonb_typeof(p_payload -> 'title') is distinct from 'string' then return 'format'; end if;
    v_text := app_private.qb_trim(p_payload ->> 'title');
    if v_text = '' then return 'format'; end if;
    v_n := coalesce(array_length(app_private.qb_words(v_text), 1), 0);
    v_max := app_private.qb_int(c, 'title_max_words', 6, 1, 12);
    if v_n = 0 or v_n > v_max or app_private.qb_len16(v_text) > 40 then return 'length'; end if;
    if coalesce(c ->> 'working_title', '') <> ''
       and app_private.qb_squash(c ->> 'working_title') = app_private.qb_squash(v_text) then
      return 'working_title';
    end if;
    if p_parent is not null and app_private.qb_squash(v_text) = app_private.qb_squash(p_parent ->> 'title') then
      return 'remix';
    end if;
    return null;
  end if;

  if p_type = 'lineup' then
    if jsonb_typeof(p_payload -> 'artist') is distinct from 'string' then return 'format'; end if;
    v_label := app_private.qb_trim(p_payload ->> 'artist');
    if v_label = '' then return 'format'; end if;
    if (c -> 'open_suggestions') is distinct from 'true'::jsonb and not exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(c -> 'candidates') = 'array' then c -> 'candidates' else '[]'::jsonb end) as x(v)
      where jsonb_typeof(x.v) = 'object' and app_private.qb_squash(x.v ->> 'name') = app_private.qb_squash(v_label)
    ) then
      return 'pick';
    end if;
    v_why := app_private.qb_trim(case when jsonb_typeof(p_payload -> 'reason') = 'string' then p_payload ->> 'reason' else '' end);
    if app_private.qb_len16(v_why) < 20 or app_private.qb_len16(v_why) > 200 then return 'reason'; end if;
    -- "Yours": a remix gives its own reason, not the original's with a few letters changed.
    if p_parent is not null
       and app_private.qb_levenshtein(app_private.qb_squash(p_parent ->> 'reason'), app_private.qb_squash(v_why)) <= 3 then
      return 'yours';
    end if;
    if p_parent is not null
       and app_private.qb_squash(v_label) = app_private.qb_squash(p_parent ->> 'artist')
       and app_private.qb_squash(v_why) = app_private.qb_squash(p_parent ->> 'reason')
       and app_private.qb_squash(p_payload #>> '{poster,headline}') = app_private.qb_squash(p_parent #>> '{poster,headline}')
       and coalesce(p_payload #>> '{poster,style}', '') = coalesce(p_parent #>> '{poster,style}', '') then
      return 'remix';
    end if;
    return null;
  end if;

  if p_type = 'choice' then
    v_label := app_private.qb_trim(case
      when jsonb_typeof(p_payload -> 'option_label') = 'string' then p_payload ->> 'option_label'
      when jsonb_typeof(p_payload -> 'option') = 'string' then p_payload ->> 'option'
      else '' end);
    if v_label = '' then return 'format'; end if;
    -- fans_may_add (0..3, default 1; the older allow_custom flag when it's missing).
    v_n := case when jsonb_typeof(c -> 'fans_may_add') is distinct from 'number' and jsonb_typeof(c -> 'allow_custom') = 'boolean'
                then case when (c ->> 'allow_custom')::boolean then 1 else 0 end
                else app_private.qb_int(c, 'fans_may_add', 1, 0, 3) end;
    if v_n = 0 and not exists (
      select 1 from jsonb_array_elements(
        (case when jsonb_typeof(c -> 'options') = 'array' then c -> 'options' else '[]'::jsonb end)
        || (case when jsonb_typeof(c -> 'fan_added_options') = 'array' then c -> 'fan_added_options' else '[]'::jsonb end)) as x(v)
      where app_private.qb_squash(case when jsonb_typeof(x.v) = 'string' then x.v #>> '{}' else x.v ->> 'label' end)
            = app_private.qb_squash(v_label)
    ) then
      return 'pick';
    end if;
    v_why := app_private.qb_trim(case when jsonb_typeof(p_payload -> 'why') = 'string' then p_payload ->> 'why' else '' end);
    if app_private.qb_len16(v_why) < 12 or app_private.qb_len16(v_why) > 140 then return 'why'; end if;
    if p_parent is not null
       and app_private.qb_levenshtein(app_private.qb_squash(p_parent ->> 'why'), app_private.qb_squash(v_why)) <= 3 then
      return 'yours';
    end if;
    if p_parent is not null
       and app_private.qb_squash(v_label) = app_private.qb_squash(coalesce(p_parent ->> 'option_label', p_parent ->> 'option'))
       and app_private.qb_squash(v_why) = app_private.qb_squash(p_parent ->> 'why') then
      return 'remix';
    end if;
    return null;
  end if;

  if p_type = 'design' then
    v_text := app_private.qb_trim(case when jsonb_typeof(p_payload -> 'name') = 'string' then p_payload ->> 'name' else '' end);
    if app_private.qb_len16(v_text) < 2 then return 'name'; end if;
    v_bg := case when coalesce(p_payload #>> '{colors,background}', '') ~* '^#[0-9a-f]{6}$' then p_payload #>> '{colors,background}' else '#0B0B2B' end;
    v_primary := case when coalesce(p_payload #>> '{colors,primary}', '') ~* '^#[0-9a-f]{6}$' then p_payload #>> '{colors,primary}' else '#7A5CFF' end;
    v_glow := case when coalesce(p_payload #>> '{colors,glow}', '') ~* '^#[0-9a-f]{6}$' then p_payload #>> '{colors,glow}' else '#B9A8FF' end;
    if greatest(app_private.qb_contrast(v_primary, v_bg),
                case when jsonb_typeof(p_payload #> '{colors,gradient}') = 'string' and app_private.qb_trim(p_payload #>> '{colors,gradient}') <> ''
                     then app_private.qb_contrast(v_glow, v_bg) * 0.85 else 0 end) < 3 then
      return 'readable';
    end if;
    if p_parent is not null and app_private.qb_squash(v_text) = app_private.qb_squash(p_parent ->> 'name') then
      return 'remix';
    end if;
    return null;
  end if;

  if p_type = 'merch' then
    -- Print: lettering needs at least one line (or a personalised example).
    if coalesce(p_payload #>> '{print,kind}', 'text') not in ('pattern', 'design_entry') then
      select count(*) into v_lines
        from jsonb_array_elements_text(case when jsonb_typeof(p_payload #> '{print,lines}') = 'array' then p_payload #> '{print,lines}' else '[]'::jsonb end) as l(v)
        where btrim(l.v) <> '';
      if v_lines = 0 and not ((p_payload #> '{print,personalised}') = 'true'::jsonb
                               and jsonb_typeof(p_payload #> '{print,example}') = 'array'
                               and jsonb_array_length(p_payload #> '{print,example}') > 0) then
        return 'print';
      end if;
    end if;
    -- Allowed: a garment and a colour from the owner's range (the schema's defaults otherwise).
    v_garment := case when p_payload ->> 'garment' in ('tee', 'oversized tee', 'tank top', 'hoodie') then p_payload ->> 'garment' else 'tee' end;
    v_garments := case
      when c -> 'garments' is null then array['tee', 'oversized tee', 'hoodie']
      when jsonb_typeof(c -> 'garments') <> 'array' then array['tee']
      else coalesce((select array_agg(g.v) from jsonb_array_elements_text(c -> 'garments') as g(v)
                     where g.v in ('tee', 'oversized tee', 'tank top', 'hoodie')), array['tee']) end;
    v_hex := case when coalesce(p_payload #>> '{color,hex}', '') ~* '^#[0-9a-f]{6}$' and coalesce(p_payload #>> '{color,name}', '') <> ''
                  then p_payload #>> '{color,hex}' else '#E8D8B8' end;
    v_colors := case
      when jsonb_typeof(c -> 'colors_allowed') = 'array' and jsonb_array_length(c -> 'colors_allowed') > 0
        then (select array_agg(lower(x.v ->> 'hex')) from jsonb_array_elements(c -> 'colors_allowed') as x(v))
      else array['#e8d8b8', '#111111', '#1f6f8b', '#ff6b3d', '#f7f5f0', '#3b1c4a'] end;
    if not (v_garment = any (v_garments)) or not (lower(v_hex) = any (v_colors)) then return 'allowed'; end if;
    -- Readable: the lettering's ink on the garment.
    if coalesce(p_payload #>> '{print,kind}', 'text') not in ('pattern', 'design_entry') then
      v_ink := case when jsonb_typeof(p_payload #> '{print,colors}') = 'array'
                     and coalesce(p_payload #>> '{print,colors,0}', '') ~* '^#[0-9a-f]{6}$'
                    then p_payload #>> '{print,colors,0}' else '#111111' end;
      if app_private.qb_contrast(v_ink, v_hex) < 2.2 then return 'readable'; end if;
    end if;
    return null;
  end if;

  -- A type with no rules here passes (create_entry still refuses an identical remix).
  return null;
end;
$$;

revoke execute on all functions in schema app_private from public;
grant execute on all functions in schema app_private to service_role;

-- ---------------------------------------------------------------------------------------------
-- create_entry: as in 20261212210212_quality_bar.sql, plus the 'checked' rules.
-- ---------------------------------------------------------------------------------------------
create or replace function public.create_entry(
  p_drop_id uuid,
  p_payload jsonb,
  p_caption text default null,
  p_parent_id uuid default null,
  p_terms_accepted boolean default false,
  p_ai_assisted boolean default false
)
returns public.entries
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_drop drops%rowtype;
  v_parent entries%rowtype;
  v_entry entries%rowtype;
  v_id uuid := gen_random_uuid();
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
  v_max integer;
  v_mine integer;
  v_status text;
  v_is_remix boolean := p_parent_id is not null;
  v_review boolean := false;
  v_fail text;
begin
  if not coalesce(p_terms_accepted, false) then
    raise exception 'terms_required';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or pg_column_size(p_payload) > 16384
     or char_length(coalesce(v_caption, '')) > 280 then
    raise exception 'invalid_input';
  end if;

  select * into v_drop from drops where id = p_drop_id;
  if not found then raise exception 'not_found'; end if;
  if v_drop.status <> 'live' or v_drop.phase <> 'open'
     or (v_drop.closes_at is not null and v_drop.closes_at <= now()) then
    raise exception 'drop_not_live';
  end if;
  if v_drop.entries_lock_at is not null and v_drop.entries_lock_at <= now() then
    raise exception 'entries_locked';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_drop_id::text, 0));

  v_max := app_private.rule_int(v_drop.rules, 'max_entries_per_user', 3);
  select count(*) into v_mine from entries
    where drop_id = p_drop_id and author_id = v_uid and status <> 'hidden';
  if v_mine >= v_max then
    raise exception 'entry_limit_reached';
  end if;

  if v_is_remix then
    if v_drop.rules ->> 'remix_allowed' = 'false' then
      raise exception 'remix_not_allowed';
    end if;
    select * into v_parent from entries
      where id = p_parent_id and drop_id = p_drop_id and status = 'published';
    if not found then raise exception 'not_found'; end if;
    -- A remix must change something (types add stricter checks in their own feedback).
    if v_parent.payload = p_payload then raise exception 'remix_identical'; end if;
  end if;

  -- Quality bar "checked" (slice 12): the type's own rules, as the app checks them while writing.
  if coalesce(v_drop.config ->> 'quality_bar', 'open') = 'checked' then
    v_fail := app_private.quality_failure(v_drop.type, v_drop.config, p_payload,
                                          case when v_is_remix then v_parent.payload end);
    if v_fail is not null then
      raise exception 'quality_rules' using detail = v_fail;
    end if;
  end if;

  v_status := app_private.moderation_status(coalesce(v_caption, '') || ' ' || p_payload::text);
  -- Quality bar "curated" (slice 12): the owner approves each entry before anyone else sees it.
  if v_status = 'published' and coalesce(v_drop.config ->> 'quality_bar', 'open') = 'curated'
     and v_uid <> v_drop.owner_id then
    v_status := 'pending';
    v_review := true;
  end if;

  insert into entries (id, drop_id, author_id, parent_id, root_id, generation, payload, caption,
                       ai_assisted, status, moderation)
  values (
    v_id, p_drop_id, v_uid, p_parent_id,
    case when v_is_remix then coalesce(v_parent.root_id, v_parent.id) else v_id end,
    case when v_is_remix then v_parent.generation + 1 else 0 end,
    p_payload, v_caption, coalesce(p_ai_assisted, false), v_status,
    case when v_review then jsonb_build_object('held_by', 'owner_review', 'at', now())
         when v_status = 'pending' then jsonb_build_object('held_by', 'blocklist', 'at', now()) end
  )
  returning * into v_entry;

  -- Held entries count once moderation publishes them (recount_counters).
  if v_status = 'published' then
    if v_is_remix then
      update entries set remixes_count = remixes_count + 1 where id = p_parent_id;
    end if;
    update drops
      set entries_count = entries_count + 1,
          remixes_count = remixes_count + (case when v_is_remix then 1 else 0 end)
      where id = p_drop_id;
    perform app_private.touch_participant(
      p_drop_id, v_uid, case when v_is_remix then 'remixed' else 'entered' end);
    if v_is_remix then
      -- A remixer has also entered.
      update drop_participants set entered = true where drop_id = p_drop_id and user_id = v_uid;
    end if;
    update drop_tallies
      set entries_count = entries_count + 1,
          entry_votes = entry_votes || jsonb_build_object(v_id::text, 0),
          version = version + 1, updated_at = now()
      where drop_id = p_drop_id;

    if v_is_remix then
      perform app_private.notify(v_parent.author_id, 'remix', v_uid, p_drop_id, v_id,
        jsonb_build_object('parent_entry_id', p_parent_id, 'drop_title', v_drop.title));
    end if;
    perform app_private.broadcast_tally(p_drop_id, false);
  end if;

  return v_entry;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- edit_entry: as in 2026121214358_social_fixes.sql, plus the quality bar: 'checked' rules apply
-- to the new words, and on a 'curated' Drop an edit goes back to the owner's review.
-- ---------------------------------------------------------------------------------------------
create or replace function public.edit_entry(p_entry_id uuid, p_payload jsonb, p_caption text default null)
returns public.entries
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_entry entries%rowtype;
  v_drop drops%rowtype;
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
  v_status text;
  v_bar text;
  v_fail text;
  v_review boolean;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or pg_column_size(p_payload) > 16384
     or char_length(coalesce(v_caption, '')) > 280 then
    raise exception 'invalid_input';
  end if;
  select * into v_entry from entries where id = p_entry_id for update;
  if not found or v_entry.status = 'hidden' then raise exception 'not_found'; end if;
  if v_entry.author_id <> v_uid then raise exception 'not_author'; end if;
  select * into v_drop from drops where id = v_entry.drop_id for update;
  if v_drop.status <> 'live' or v_drop.phase <> 'open'
     or (v_drop.closes_at is not null and v_drop.closes_at <= now()) then
    raise exception 'drop_not_live';
  end if;
  if v_drop.entries_lock_at is not null and v_drop.entries_lock_at <= now() then
    raise exception 'entries_locked';
  end if;
  if exists (select 1 from votes v where v.entry_id = p_entry_id) then
    raise exception 'entry_has_votes';
  end if;
  if v_entry.parent_id is not null
     and exists (select 1 from entries pe where pe.id = v_entry.parent_id and pe.payload = p_payload) then
    raise exception 'remix_identical';
  end if;

  v_bar := coalesce(v_drop.config ->> 'quality_bar', 'open');
  if v_bar = 'checked' then
    v_fail := app_private.quality_failure(v_drop.type, v_drop.config, p_payload,
      (select pe.payload from entries pe where pe.id = v_entry.parent_id));
    if v_fail is not null then
      raise exception 'quality_rules' using detail = v_fail;
    end if;
  end if;

  v_status := app_private.moderation_status(coalesce(v_caption, '') || ' ' || p_payload::text);
  v_review := v_status = 'published' and v_bar = 'curated' and v_uid <> v_drop.owner_id;
  update entries
    set payload = p_payload,
        caption = v_caption,
        status = case when v_status = 'pending' or v_review then 'pending' else status end,
        moderation = coalesce(moderation, '{}'::jsonb) || jsonb_build_object('edited_at', now())
                     || case when v_status = 'pending'
                          then jsonb_build_object('held_by', 'blocklist', 'at', now())
                          when v_review
                          then jsonb_build_object('held_by', 'owner_review', 'at', now())
                          else '{}'::jsonb end
    where id = p_entry_id
    returning * into v_entry;

  perform app_private.recount_drop(v_drop.id);
  perform app_private.broadcast_tally(v_drop.id, false);
  return v_entry;
end;
$$;

revoke execute on function public.edit_entry(uuid, jsonb, text) from public, anon;
grant execute on function public.edit_entry(uuid, jsonb, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- set_drop_quality_bar: the owner switches the bar while the Drop is a draft or live. Only
-- config.quality_bar changes; it applies to new entries (held ones stay in the owner's queue).
-- ---------------------------------------------------------------------------------------------
create or replace function public.set_drop_quality_bar(p_drop_id uuid, p_bar text)
returns public.drops
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := app_private.require_user();
  v_drop drops%rowtype;
begin
  if p_bar is null or p_bar not in ('open', 'checked', 'curated') then
    raise exception 'invalid_input';
  end if;
  select * into v_drop from drops where id = p_drop_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_drop.owner_id <> v_uid then raise exception 'not_owner'; end if;
  if v_drop.status not in ('draft', 'live') then raise exception 'invalid_state'; end if;

  update drops
    set config = jsonb_set(case when jsonb_typeof(config) = 'object' then config else '{}'::jsonb end,
                           '{quality_bar}', to_jsonb(p_bar))
    where id = p_drop_id
    returning * into v_drop;
  return v_drop;
end;
$$;

revoke execute on function public.set_drop_quality_bar(uuid, text) from public, anon;
grant execute on function public.set_drop_quality_bar(uuid, text) to authenticated, service_role;
