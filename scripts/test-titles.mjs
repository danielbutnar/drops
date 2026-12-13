// Offline tests for "Name the song" title ideas (src/ai/titles): the artist catalogue data, the
// style profile, the prompt (only the Drop's words and released titles reach Claude), the parser,
// the guard against released titles, the scoring with the song_title checks and the labelled
// rules fallback. No network, no database, no API calls: the model is a stub here.
// The parity of the checks with the database's rules is in scripts/test-db.mjs ("title ideas");
// the route, with the real model on staging, in scripts/check-titles-route.mjs.
//
//   node scripts/test-titles.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadTs } from "./load-ts.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { styleOf, catalogueLang, hasRepeat } = await loadTs("src/ai/titles/style.ts");
const { titlesPrompt, titlesSchema, parseTitles, cleanTitle, completedIdeas, TITLES_SYSTEM, PROMPT_TITLES } = await loadTs("src/ai/titles/prompt.ts");
const { recommendTitles, IDEAS } = await loadTs("src/ai/titles/recommend.ts");
const { scoreTitle, songConfig, tooCloseTo } = await loadTs("src/ai/titles/score.ts");
const { squash } = await loadTs("src/drops/types/shared/text.ts");
const { checkRomanian } = await loadTs("src/ai/titles/romanian.ts");

const data = JSON.parse(fs.readFileSync(path.join(root, "supabase/seed/artist_catalogue.json"), "utf8"));
const byHandle = Object.fromEntries(data.artists.map((a) => [a.handle, a]));
const catalogueOf = (handle, artist) => {
  const a = byHandle[handle];
  return { artistId: handle, artist, titles: a.titles, sourceUrl: a.source_url, sourceName: a.source_name, checkedOn: a.checked_on };
};

// The seeded song_title Drops on staging, as they are configured.
const DROPS = {
  inna: { title: "Name my next dance single", brief: "A summer dance-pop single in English about nights by the sea. Fans propose the title; most votes wins.", config: { artist: "INNA", language: "en", mood_tags: ["dance-pop", "summer", "night", "sea"], working_title: "Summer Demo 3", title_max_words: 5, official_link: "https://open.spotify.com/artist/x", artist_account: "5eed5eed-fbbf-4b76-8f8a-9ad0c0b6fd72" } },
  antonia: { title: "Name my summer single", brief: "A warm Latin-pop single for the first hot week of summer. Fans propose the title; most votes wins.", config: { artist: "Antonia", language: "mixed", mood_tags: ["Latin pop", "warm", "danceable", "summer"], working_title: "Verano Demo", title_max_words: 5 } },
  holymolly: { title: "Name our next single", brief: "An upbeat pop song about a weekend that refuses to end. Fans propose the title; most votes wins.", config: { artist: "Holy Molly", language: "mixed", mood_tags: ["upbeat", "pop", "weekend", "friends"], working_title: "Weekend Demo", title_max_words: 5 } },
  irinarimes: { title: "Name my next single", brief: "A mid-tempo song about two people who keep missing each other by one metro stop.", config: { artist: "Irina Rimes", language: "ro", mood_tags: ["bittersweet", "city", "metro"], working_title: "Metrou Demo", title_max_words: 4 } },
};
const NAMES = { inna: "INNA", themotans: "The Motans", holymolly: "Holy Molly", alinaeremia: "Alina Eremia", carlasdreams: "Carla's Dreams", irinarimes: "Irina Rimes", antonia: "Antonia", minelli: "Minelli" };

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// --- the catalogue -------------------------------------------------------------------------------

test("the catalogue has the 8 seeded artists, each with a pinned public source and a date", () => {
  assert.deepEqual(data.artists.map((a) => a.handle).sort(), Object.keys(NAMES).sort());
  for (const a of data.artists) {
    assert.match(a.source_url, /^https:\/\/(en|ro)\.wikipedia\.org\/w\/index\.php\?title=.+&oldid=\d+$/, a.handle);
    assert.match(a.checked_on, /^\d{4}-\d{2}-\d{2}$/, a.handle);
    assert.ok(a.source_name.startsWith("Wikipedia"), a.handle);
    assert.ok(a.titles.length >= 15, `${a.handle}: ${a.titles.length} titles`);
  }
});

test("the catalogue holds titles only: no lyrics, no credits, no duplicates", () => {
  for (const a of data.artists) {
    const seen = new Set();
    for (const t of a.titles) {
      assert.deepEqual(Object.keys(t).sort(), ["role", "title", "year"], `${a.handle}: ${JSON.stringify(t)}`);
      assert.ok(t.title.length > 0 && t.title.length <= 60 && !/\n|<|\[\[|\{\{|feat\./i.test(t.title), `${a.handle}: ${t.title}`);
      assert.ok(t.year === null || (t.year >= 2000 && t.year <= 2026), `${a.handle}: ${t.title} ${t.year}`);
      assert.ok(["lead", "featured", "promotional", "other"].includes(t.role));
      assert.ok(!seen.has(squash(t.title)), `${a.handle}: duplicate ${t.title}`);
      seen.add(squash(t.title));
    }
  }
});

test("the generated seed SQL matches the JSON (one idempotent upsert per artist)", () => {
  const sql = fs.readFileSync(path.join(root, "supabase/seed/artist_catalogue.sql"), "utf8");
  assert.equal((sql.match(/on conflict \(artist_id\) do update/g) ?? []).length, data.artists.length);
  for (const a of data.artists) assert.ok(sql.includes(`where handle = '${a.handle}'`), a.handle);
});

// --- the style profile -----------------------------------------------------------------------------

test("catalogueLang reads Romanian without diacritics, Spanish, English and Cyrillic", () => {
  assert.equal(catalogueLang("Noaptea la 3"), "ro");
  assert.equal(catalogueLang("Din Cauza Ta"), "ro");
  assert.equal(catalogueLang("Ielele"), "ro");
  assert.equal(catalogueLang("București"), "ro");
  assert.equal(catalogueLang("Baila Conmigo"), "es");
  assert.equal(catalogueLang("Sí, Mamá"), "es");
  assert.equal(catalogueLang("Talk to You Later"), "en");
  assert.equal(catalogueLang("Прощай"), "ru");
  assert.equal(catalogueLang("Opium"), "");
});

test("each artist's measured habits differ the way their catalogues do", () => {
  const style = Object.fromEntries(data.artists.map((a) => [a.handle, styleOf(a.titles)]));
  assert.equal(style.themotans.languages[0].lang, "ro");
  assert.equal(style.carlasdreams.languages[0].lang, "ro");
  assert.equal(style.irinarimes.languages[0].lang, "ro");
  assert.equal(style.inna.languages[0].lang, "en");
  assert.equal(style.minelli.languages[0].lang, "en");
  assert.ok(style.holymolly.repeatShare > 0.1, "Holy Molly doubles words (Talk Talk, Bang Bang)");
  assert.ok(style.carlasdreams.numberShare > style.minelli.numberShare);
  for (const [handle, s] of Object.entries(style)) {
    assert.ok(s.cues.length >= 2, handle);
    // Every example quoted in a cue is a real released title of that artist.
    const titles = new Set(byHandle[handle].titles.map((t) => t.title));
    for (const quoted of s.cues.join(" ").matchAll(/“([^”]+)”/g)) assert.ok(titles.has(quoted[1]), `${handle}: ${quoted[1]}`);
  }
  assert.ok(hasRepeat("Bop Bop") && hasRepeat("Ba ba ba") && !hasRepeat("Bang Boom"));
});

// --- the prompt and the parser -------------------------------------------------------------------

test("the style prompt carries the artist's titles and habits, never identifiers", () => {
  const drop = DROPS.inna;
  const style = styleOf(byHandle.inna.titles);
  const prompt = titlesPrompt({
    mode: "style",
    drop: { title: drop.title, brief: `${drop.brief} Mail me at ana.pop@gmail.com or @coral-fox-27`, config: songConfig(drop.config) },
    artist: { name: "INNA", titles: byHandle.inna.titles.map((t) => t.title), style },
    draft: "Salt Kiss 0722123456",
    posted: ["Neon Tide"],
    ask: 8,
  });
  for (const leak of ["ana.pop", "coral-fox-27", "0722123456", "spotify", "5eed5eed"]) assert.ok(!prompt.includes(leak), `leaked ${leak}`);
  assert.match(prompt, /Mode: in the style of INNA/);
  assert.match(prompt, /released titles, newest first/);
  assert.match(prompt, /Measured habits: .*English/);
  assert.match(prompt, /Working title \(do not reuse it\): Summer Demo 3/);
  assert.match(prompt, /at most 5 words and 40 characters/);
  assert.match(prompt, /Neon Tide/);
  assert.equal((prompt.split("released titles, newest first")[1].split("\n")[1].split(" | ")).length, PROMPT_TITLES);
  assert.match(TITLES_SYSTEM, /never a released song title/);
  assert.match(TITLES_SYSTEM, /never a quote of lyrics/);
});

test("the general prompt leaves the artist's catalogue out", () => {
  const drop = DROPS.inna;
  const prompt = titlesPrompt({ mode: "general", drop: { title: drop.title, brief: drop.brief, config: songConfig(drop.config) }, artist: null, draft: "", posted: [], ask: 8 });
  assert.match(prompt, /Mode: general/);
  assert.ok(!prompt.includes("released titles"));
  assert.ok(!prompt.includes("Caliente"));
});

test("the schema and the parser: clean titles, known cues, no duplicates", () => {
  const schema = titlesSchema();
  assert.deepEqual(schema.properties.ideas.items.required, ["title", "why", "cues"]);
  assert.equal(cleanTitle("1. „Neon Tide”."), "Neon Tide");
  const parsed = parseTitles({ ideas: [
    { title: "\"Salt & Neon\"", why: "Two-word English pair, like “Body and the Sun”.", cues: ["length", "imagery", "bogus"] },
    { title: "salt & neon", why: "dup", cues: [] },
    { title: "", why: "empty", cues: [] },
    { title: "Valuri", why: "x".repeat(300), cues: ["language"] },
  ] });
  assert.deepEqual(parsed.map((i) => i.title), ["Salt & Neon", "Valuri"]);
  assert.deepEqual(parsed[0].cues, ["length", "imagery"]);
  assert.ok(parsed[1].why.length <= 141);
  assert.equal(parseTitles({ ideas: [] }), null);
  assert.equal(parseTitles("nope"), null);
});

// --- the guard and the scores ----------------------------------------------------------------------

test("tooCloseTo catches released titles, light edits and containment", () => {
  const released = byHandle.themotans.titles.map((t) => t.title);
  assert.equal(tooCloseTo("Molii", released), "Molii");
  assert.equal(tooCloseTo("molli", released), "Molii");
  assert.equal(tooCloseTo("Bucuresti", released), "București");
  assert.equal(tooCloseTo("Înapoi în viitor 2", released), "Înapoi în viitor");
  assert.equal(tooCloseTo("Pescăruși pe bloc", released), null);
});

test("scores use the song_title checks: length, unique, mood, working title", () => {
  const config = songConfig(DROPS.inna.config);
  const good = scoreTitle("Neon Tide", config, ["Salt Kiss"]);
  assert.equal(good.score, 100);
  assert.equal(good.passes, true);
  const long = scoreTitle("One two three four five six", config, []);
  assert.equal(long.passes, false);
  assert.equal(long.checks.find((c) => c.label === "Length").ok, false);
  const taken = scoreTitle("Salt Kiss", config, ["Salt Kiss"]);
  assert.equal(taken.checks.find((c) => c.label === "Unique").ok, false);
  const working = scoreTitle("Summer Demo 3", config, []);
  assert.equal(working.passes, false);
  assert.ok(working.checks.some((c) => c.label === "New" && !c.ok));
});

// --- the Romanian pass -----------------------------------------------------------------------------

const RO_CASES = [
  // [the model's title, what a Romanian fan expects]
  ["Wade In", "Wade In"],
  ["Come In", "Come In"],
  ["Sare in mare", "Sare în mare"],
  ["Ultima vagon", "Ultimul vagon"],
  ["Un stație", "O stație"],
  ["Încă o tren", "Încă un tren"],
  ["Primul noapte", "Prima noapte"],
  ["Această tren", "Acest tren"],
  ["Niciun stea", "Nicio stea"],
  ["Dor si mare", "Dor și mare"],
  ["Fara tine", "Fără tine"],
  ["Pana dimineata", "Până dimineața"],
  ["Inapoi in timp", "Înapoi în timp"],
  ["Inima în oraş", "Inima în oraș"],
  ["Ţigări şi cafea", "Țigări și cafea"],
  ["Cînd pleci", "Când pleci"],
  ["Pîine şi sare", "Pâine și sare"],
  ["Neîncetat", "Neîncetat"],
  ["Coborî", "Coborî"],
  ["Ultima noapte", "Ultima noapte"],
  ["Încă o seară", "Încă o seară"],
  ["Dor de peron", "Dor de peron"],
  ["Dansăm până vine marți", "Dansăm până vine marți"],
  ["In Love", "In Love"],
  ["Sunday Night", "Sunday Night"],
  ["Stop the Clock, Prietene", "Stop the Clock, Prietene"],
  ["Sal de Mar", "Sal de Mar"],
];

test(`the Romanian pass fixes agreement and diacritics, and leaves correct or non-Romanian titles alone (${RO_CASES.length} cases)`, () => {
  const wrong = [];
  for (const [input, expected] of RO_CASES) {
    const { title, fixes } = checkRomanian(input);
    if (title !== expected) wrong.push(`${input} → ${title} (expected ${expected})`);
    if ((title !== input) !== (fixes.length > 0)) wrong.push(`${input}: fixes ${JSON.stringify(fixes)} don't match the change`);
  }
  assert.deepEqual(wrong, []);
});

// --- recommendTitles with a stub model ----------------------------------------------------------

const stub = (ideas, model = "claude-sonnet-5-5") => {
  const calls = [];
  const ai = async (request) => {
    calls.push(request);
    return { ok: true, data: request.parse({ ideas }), model };
  };
  return { ai, calls };
};

test("AI ideas: released titles, near-copies, the working title and posted titles are dropped; 5 ranked ideas remain", async () => {
  const { ai, calls } = stub([
    { title: "Molii", why: "copy", cues: [] },
    { title: "Bucuresti", why: "near copy", cues: [] },
    { title: "Pescăruși pe bloc", why: "Romanian three-worder about the city, the shape of “Toate Drumurile”.", cues: ["language", "imagery"] },
    { title: "Weekend Demo", why: "working title", cues: [] },
    { title: "Neon pe peron", why: "Metro image in Romanian, like “Ani lumină”.", cues: ["imagery"] },
    { title: "Unul doi trei patru cinci șase șapte", why: "too long", cues: ["length"] },
    { title: "Vineri Vineri", why: "A doubled day, a chant like “Talk Talk”.", cues: ["repetition"] },
    { title: "Gașca de la 3", why: "A clock time, the trick of “3:00 AM”.", cues: ["numbers"] },
    { title: "Sâmbătă fără sfârșit", why: "A weekend that will not end, straight from the brief.", cues: ["brief"] },
    { title: "Duminică la mare", why: "Sunday by the sea, a two-word Romanian image.", cues: ["imagery"] },
    { title: "Tramvaiul de noapte", why: "A night ride in Romanian, the drift of “Ani lumină”.", cues: ["imagery"] },
  ]);
  const drop = DROPS.holymolly;
  const result = await recommendTitles({ mode: "style", drop, catalogue: catalogueOf("themotans", "The Motans"), draft: "", posted: ["Neon pe Peron"], ai });
  assert.equal(calls.length, 1);
  assert.match(calls[0].prompt, /The Motans's released titles|The Motans's/);
  assert.equal(result.source, "ai");
  assert.equal(result.mode, "style");
  assert.equal(result.model, "claude-sonnet-5-5");
  assert.equal(result.notice, null);
  assert.equal(result.ideas.length, IDEAS);
  const titles = result.ideas.map((i) => i.title);
  // "Vineri Vineri" cites “Talk Talk”, Holy Molly's song, not The Motans': a false attribution, dropped.
  for (const banned of ["Molii", "Bucuresti", "Weekend Demo", "Neon pe peron", "Vineri Vineri"]) assert.ok(!titles.includes(banned), banned);
  // The 7-word title (over the 5-word limit) would be refused: with 5 that fit, it is left out.
  assert.ok(!titles.includes("Unul doi trei patru cinci șase șapte"));
  for (const idea of result.ideas) {
    assert.equal(idea.rule, null);
    assert.equal(idea.source, "ai");
    assert.ok(idea.why.length > 0 && Array.isArray(idea.checks) && typeof idea.score === "number");
  }
  assert.deepEqual(result.ideas.find((i) => i.title === "Pescăruși pe bloc").cites, ["Toate Drumurile"]);
  assert.deepEqual(result.ideas.find((i) => i.title === "Gașca de la 3").cites, ["3:00 AM"]);
  assert.equal(result.catalogue.artist, "The Motans");
  assert.equal(result.catalogue.count, byHandle.themotans.titles.length);
  assert.match(result.catalogue.source_url, /oldid=/);
});

test("an AI idea the Drop would refuse ranks below the rules' ideas and carries its rule", async () => {
  const { ai } = stub([{ title: "Salt and neon at three in the morning", why: "long", cues: [] }, { title: "Neon Tide", why: "fits", cues: [] }]);
  const result = await recommendTitles({ mode: "style", drop: DROPS.inna, catalogue: catalogueOf("inna", "INNA"), draft: "", posted: [], ai });
  assert.equal(result.ideas[0].title, "Neon Tide");
  assert.ok(!result.ideas.some((i) => i.title.startsWith("Salt and neon")));
  assert.ok(result.ideas.every((i) => i.rule === null));
  const scored = scoreTitle("Salt and neon at three in the morning", songConfig(DROPS.inna.config), []);
  assert.equal(scored.passes, false);
});

test("too few AI ideas are topped up by rules, each labelled, and the answer says so", async () => {
  const { ai } = stub([{ title: "Neon Tide", why: "Two English words, like “Hot” and “Lights”.", cues: ["length"] }]);
  const result = await recommendTitles({ mode: "style", drop: DROPS.inna, catalogue: catalogueOf("inna", "INNA"), draft: "", posted: [], ai });
  assert.equal(result.source, "mixed");
  assert.equal(result.ideas.length, IDEAS);
  assert.equal(result.ideas[0].source, "ai");
  for (const idea of result.ideas.slice(1)) {
    assert.equal(idea.source, "rules");
    assert.match(idea.why, /^Rules: /);
  }
  assert.match(result.notice, /simple rules, not from AI/);
});

test("AI off: 5 rules ideas for every seeded artist, labelled, new, within the Drop's limits", async () => {
  for (const handle of Object.keys(NAMES)) {
    for (const drop of Object.values(DROPS)) {
      const result = await recommendTitles({ mode: "style", drop, catalogue: catalogueOf(handle, NAMES[handle]), draft: "", posted: [], ai: null });
      assert.equal(result.source, "rules", handle);
      assert.equal(result.model, null);
      assert.match(result.notice, /^AI is off, so these ideas come from simple rules/);
      assert.equal(result.ideas.length, IDEAS, `${handle} on ${drop.title}: ${result.ideas.map((i) => i.title)}`);
      const released = byHandle[handle].titles.map((t) => t.title);
      for (const idea of result.ideas) {
        assert.equal(idea.source, "rules");
        assert.match(idea.why, /^Rules: /);
        assert.equal(tooCloseTo(idea.title, released), null, `${handle}: ${idea.title}`);
        assert.equal(idea.rule, null, `${handle}: ${idea.title} breaks ${idea.rule}`);
      }
    }
  }
});

test("AI resting or failing: the rules answer with the matching notice", async () => {
  const resting = async () => ({ ok: false, reason: "resting" });
  const failing = async () => ({ ok: false, reason: "invalid_output" });
  const a = await recommendTitles({ mode: "general", drop: DROPS.antonia, catalogue: null, draft: "", posted: [], ai: resting });
  assert.equal(a.source, "rules");
  assert.match(a.notice, /^AI is resting right now/);
  const b = await recommendTitles({ mode: "general", drop: DROPS.antonia, catalogue: null, draft: "", posted: [], ai: failing });
  assert.match(b.notice, /^AI didn't answer this time/);
});

test("style without a catalogue falls back to general and says so", async () => {
  const { ai, calls } = stub([{ title: "Sol de Medianoche", why: "Spanish heat for a Latin-pop brief.", cues: ["brief"] }]);
  const result = await recommendTitles({ mode: "style", drop: DROPS.antonia, catalogue: null, draft: "", posted: [], ai });
  assert.equal(result.mode, "general");
  assert.match(calls[0].prompt, /Mode: general/);
  assert.match(result.notice, /No catalogue for this artist yet/);
  assert.equal(result.catalogue, null);
});

test("the general mode never sends the catalogue but still guards against released titles", async () => {
  const { ai, calls } = stub([{ title: "Tare", why: "x", cues: [] }, { title: "Neon pe Dâmbovița", why: "y", cues: [] }]);
  const result = await recommendTitles({ mode: "general", drop: DROPS.irinarimes, catalogue: catalogueOf("themotans", "The Motans"), draft: "", posted: [], ai });
  assert.ok(!calls[0].prompt.includes("Molii"));
  assert.ok(!result.ideas.some((i) => i.title === "Tare"));
  assert.equal(result.ideas[0].title, "Neon pe Dâmbovița");
});

test("the fan stays the author: the draft is avoided, never written", async () => {
  const { ai } = stub([{ title: "Salt Kiss", why: "the draft", cues: [] }, { title: "Neon Tide", why: "new", cues: [] }]);
  const request = { mode: "style", drop: DROPS.inna, catalogue: catalogueOf("inna", "INNA"), draft: "Salt Kiss", posted: [], ai };
  const before = JSON.stringify(request.drop);
  const result = await recommendTitles(request);
  assert.ok(!result.ideas.some((i) => i.title === "Salt Kiss"));
  assert.equal(JSON.stringify(request.drop), before);
  assert.equal(request.draft, "Salt Kiss");
});

// --- streaming, attribution, repeats (slice 13) -------------------------------------------------

test("completedIdeas reads the ideas finished so far in a streamed answer, braces in strings included", () => {
  const full = JSON.stringify({ ideas: [
    { title: "Neon Tide", why: "Two words {like} 'Hot', with a \"quote\"", cues: ["length"] },
    { title: "Sare și neon", why: "Romanian } brace", cues: [] },
    { title: "Third", why: "x", cues: [] },
  ] });
  assert.deepEqual(completedIdeas(""), []);
  assert.deepEqual(completedIdeas('{"ideas":[{"title":"Ne'), []);
  const cut = full.indexOf('{"title":"Third"');
  const partial = completedIdeas(full.slice(0, cut + 5));
  assert.equal(partial.length, 2);
  assert.equal(partial[0].why, "Two words {like} 'Hot', with a \"quote\"");
  assert.equal(partial[1].title, "Sare și neon");
  assert.equal(completedIdeas(full).length, 3);
  for (let i = 0; i <= full.length; i += 7) assert.ok(completedIdeas(full.slice(0, i)).length <= 3);
});

test("streaming: each AI idea reaches onIdea as it completes, in the model's order, and the final list starts with them", async () => {
  const ideas = [
    { title: "Neon Tide", why: "Two English words, the shape of “Hot” and “Amazing”.", cues: ["length"] },
    { title: "Hot", why: "a released title: never shown", cues: [] },
    { title: "Night Swim", why: "Short and bright, like “Sun Is Up”.", cues: ["imagery"] },
    { title: "Midnight Shoreline", why: "The night by the sea from the brief.", cues: ["brief"] },
    { title: "Tide Tide Tide", why: "A chant, the habit of “Yalla”.", cues: ["repetition"] },
    { title: "Sea Glass Hearts", why: "Imagery from the sea and the brief.", cues: ["imagery"] },
    { title: "Sixth One", why: "never needed", cues: [] },
  ];
  const events = [];
  const ai = async (request) => {
    const text = JSON.stringify({ ideas });
    for (let i = 1; i <= text.length; i += 23) {
      request.onIdeas?.(request.parse({ ideas: completedIdeas(text.slice(0, i)) }) ?? []);
      events.push(["chunk"]);
    }
    return { ok: true, data: request.parse({ ideas }), model: "claude-sonnet-5-5" };
  };
  const result = await recommendTitles({
    mode: "style", drop: DROPS.inna, catalogue: catalogueOf("inna", "INNA"), draft: "", posted: [], ai,
    onStart: (start) => events.push(["start", start]),
    onIdea: (idea) => events.push(["idea", idea.title]),
  });
  assert.equal(events[0][0], "start");
  assert.equal(events[0][1].ai, true);
  assert.equal(events[0][1].mode, "style");
  assert.equal(events[0][1].catalogue.count, byHandle.inna.titles.length);
  assert.equal(events[0][1].catalogue.recent.length, 8);
  const streamed = events.filter((e) => e[0] === "idea").map((e) => e[1]);
  assert.deepEqual(streamed, ["Neon Tide", "Night Swim", "Midnight Shoreline", "Tide Tide Tide", "Sea Glass Hearts"]);
  // The first idea arrived while the answer was still streaming, not at the end.
  const firstIdea = events.findIndex((e) => e[0] === "idea");
  assert.ok(firstIdea < events.length / 2, `first idea at event ${firstIdea} of ${events.length}`);
  assert.deepEqual(result.ideas.map((i) => i.title), streamed);
  assert.equal(result.source, "ai");
});

test("a why that quotes a title the artist never released drops the idea in style mode", async () => {
  const { ai } = stub([
    { title: "Neon Tide", why: "Like her 'Despacito', a Latin bounce.", cues: [] },
    { title: "Night Swim", why: "Short and bright, like 'Sun Is Up'.", cues: [] },
    { title: "Sea Glass", why: "INNA's one-word habit, see 'Hot' and 'Amazing'.", cues: [] },
  ]);
  const result = await recommendTitles({ mode: "style", drop: DROPS.inna, catalogue: catalogueOf("inna", "INNA"), draft: "", posted: [], ai });
  const titles = result.ideas.map((i) => i.title);
  assert.ok(!titles.includes("Neon Tide"), "'Despacito' is not INNA's");
  assert.ok(titles.includes("Night Swim") && titles.includes("Sea Glass"));
  assert.deepEqual(result.ideas.find((i) => i.title === "Sea Glass").cites.sort(), ["Amazing", "Hot"]);
  for (const idea of result.ideas.filter((i) => i.source === "ai")) {
    for (const m of idea.why.matchAll(/(?<![\p{L}\p{N}])['‘“"„]([^'’”"]+)['’”"](?![\p{L}\p{N}])/gu)) {
      assert.ok(byHandle.inna.titles.some((t) => t.title.toLowerCase() === m[1].toLowerCase()), m[1]);
    }
  }
});

test("New ideas never repeat the ones shown, and no idea is another catalogue artist's released title", async () => {
  const { ai, calls } = stub([
    { title: "Neon Tide", why: "seen already", cues: [] },
    { title: "Molii", why: "The Motans' song", cues: [] },
    { title: "Night Swim", why: "new", cues: [] },
  ]);
  const result = await recommendTitles({
    mode: "style", drop: DROPS.inna, catalogue: catalogueOf("inna", "INNA"), draft: "", posted: [], ai,
    avoid: ["Neon Tide"], otherTitles: byHandle.themotans.titles.map((t) => t.title),
  });
  const titles = result.ideas.map((i) => i.title);
  assert.ok(!titles.includes("Neon Tide") && !titles.includes("Molii"));
  assert.ok(titles.includes("Night Swim"));
  assert.match(calls[0].prompt, /already seen[^\n]*Neon Tide/);
});

test("the prompt carries no lyric lines and no other artist's titles as an example", () => {
  const prompt = titlesPrompt({ mode: "style", drop: { title: DROPS.inna.title, brief: DROPS.inna.brief, config: songConfig({ ...DROPS.inna.config, lyric_snippet: "Some line we wrote\nAnother line" }) }, artist: { name: "INNA", titles: ["Hot"], style: styleOf(byHandle.inna.titles) }, draft: "", posted: [], ask: 8 });
  assert.ok(!/Some line we wrote|lyric lines/i.test(prompt));
  assert.ok(!/Molii|Opium/.test(TITLES_SYSTEM));
});

test("a new title starts on the single's own art: the Drop's palette, motif and finish", async () => {
  const { coverFromDrop, entrySchema } = await loadTs("src/drops/types/song_title/model.ts");
  const inna = coverFromDrop({ id: "5eed5eed-4564-4cde-8f45-5771298d8a2c", cover: { motif: "sea-horizon", style: "sunset-chrome", palette: ["#FF4FA3", "#1A1A1A", "#FFD166"] } });
  assert.deepEqual(inna.palette, ["#FF4FA3", "#1A1A1A", "#FFD166"]);
  assert.equal(inna.shape, "wave");
  assert.equal(inna.style, "chrome");
  const metro = coverFromDrop({ id: "x", cover: { motif: "metro-line", style: "night-gradient", palette: ["#0E1B3D", "#3D5AFE", "#FFB300"] } });
  assert.equal(metro.shape, "line");
  assert.equal(metro.style, "gradient");
  const bare = coverFromDrop({ id: "x", cover: {} });
  for (const cover of [inna, metro, bare]) assert.ok(entrySchema.safeParse({ title: "Neon Tide", lang: "en", cover }).success, JSON.stringify(cover));
});

test("the catalogue leaves out covers of other people's songs", () => {
  const all = data.artists.flatMap((a) => a.titles.map((t) => t.title.toLowerCase()));
  for (const cover of ["with or without you", "got you on my mind", "astăzi s-a născut christos"]) assert.ok(!all.includes(cover), cover);
});

for (const [name, fn] of tests) {
  await fn();
  passed += 1;
  console.log(`ok  ${name}`);
}
console.log(`\n${passed}/${tests.length} passed`);
