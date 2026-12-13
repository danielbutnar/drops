// Offline tests for the pure parts of src/ai (no network, no database, no API calls):
// redaction (R189: only the words reach Claude, never identifiers), the Spark prompt and parser,
// the moderation precheck text picker, and the price table.
//
//   node scripts/test-ai.mjs
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

// The modules as they are (Node strips the types; load-ts resolves "@/" and "./x" imports).
const load = (name) => loadTs(`src/ai/${name}.ts`);
const { redact, normalize, nothingToJudge } = await load("redact");
const spark = await load("spark-prompt");
const pricing = await load("pricing");
const { payloadTexts } = await load("precheck");

let passed = 0;
const test = (name, fn) => {
  fn();
  passed += 1;
  console.log(`ok  ${name}`);
};

const fit = await load("fit");
test("fit: the Drop context, the parser and the fan-facing message", () => {
  const drop = fit.fitDrop({ id: "d1", type: "song_title", title: "Name my next single", brief: "A mid-tempo song about one metro stop.", config: { artist: "Irina Rimes", mood_tags: ["nostalgic", "night city"], quality_bar: "checked", colors: ["#fff"] } }, { display_name: "Irina Rimes", kind: "artist" });
  assert.equal(drop.owner, "Irina Rimes");
  assert.deepEqual(drop.facts, ["artist: Irina Rimes", "mood: nostalgic; night city"]);
  const block = fit.fitPromptBlock(drop);
  assert.match(block, /ask \(title\): Name my next single/);
  assert.match(block, /one entry is a title/);
  assert.deepEqual(fit.parseFit({ hold: [], fit: { fits: false, reason: "Manele clashes with Irina's nostalgic pop.", try: "a title about the metro" } }), { fits: false, reason: "Manele clashes with Irina's nostalgic pop.", try: "a title about the metro" });
  assert.deepEqual(fit.parseFit({ hold: [], fit: { fits: true, reason: "x", try: "y" } }), { fits: true, reason: "", try: "" });
  assert.equal(fit.parseFit({ hold: [] }), null);
  assert.equal(fit.fitMessage("Irina Rimes", { reason: "Manele clashes with her sound.", try: "the missed metro stop" }), "This doesn't fit Irina Rimes's Drop: Manele clashes with her sound. Try: the missed metro stop.");
});

test("redact removes emails, links, phones, IBANs and handles", () => {
  const text = "scrie-mi la ana.pop@gmail.com sau 0722 123 456, www.site.ro/x, RO49 AAAA 1B31 0075 9384 0000, @coral-fox-27 zice hai";
  const r = redact(text);
  for (const leak of ["ana.pop", "gmail", "0722", "123 456", "site.ro", "RO49", "coral-fox-27"]) assert.ok(!r.includes(leak), `leaked ${leak}: ${r}`);
  assert.match(r, /\[email\]/);
  assert.match(r, /\[number\]/);
  assert.match(r, /\[link\]/);
  assert.match(r, /@someone zice hai/);
});

test("redact keeps lyrics, diacritics and short numbers", () => {
  assert.equal(redact("Țin lumina aprinsă pe hol, la 5:04 în 2026"), "Țin lumina aprinsă pe hol, la 5:04 în 2026");
  assert.equal(redact("  a\n\n b  "), "a b");
  assert.equal(redact("x".repeat(900)).length, 600);
});

test("a text with only placeholders has nothing to judge (never sent to the model or cached)", () => {
  for (const raw of ["https://drops-black.vercel.app/e/5b97e304-6e25-4e49-8068-a6ae3aedb08a", "http://localhost:3000/e/x", "ana.pop@gmail.com", "0722 123 456", "@coral-fox-27", "www.site.ro, https://x.y!"]) {
    assert.equal(nothingToJudge(redact(raw)), true, `should skip: ${raw} -> ${redact(raw)}`);
  }
  assert.equal(nothingToJudge("a fan"), true);
  for (const raw of ["Picked by the room in a staging test round, 13 Dec", "buy now https://x.y", "idiot", "5:04", "link"]) {
    assert.equal(nothingToJudge(redact(raw)), false, `should judge: ${raw}`);
  }
});

test("normalize matches the database form", () => {
  assert.equal(normalize("  Pe HOL\n se  STINGE "), "pe hol se stinge");
});

test("the Spark prompt carries no identifiers from the Drop config or the draft", () => {
  const prompt = spark.sparkPrompt({
    drop: {
      type: "line", title: "Write the line", brief: "Rhyme with hol.", allowed: "One line.",
      config: { artist: "Nora Vânt", artist_account: "acc_nora", official_link: "https://x.y", target_syllables: 9, rhyme_target: "hol", _check: { a: 1 }, lines_before: ["Țin lumina aprinsă pe hol,"] },
    },
    draft: { line: "sună-mă la 0722123456 @dan_99", note: "" },
    parent: null,
  });
  for (const leak of ["acc_nora", "https://x.y", "0722123456", "dan_99", "_check"]) assert.ok(!prompt.includes(leak), `leaked ${leak}`);
  assert.match(prompt, /target syllables: 9/);
  assert.match(prompt, /lines before: Țin lumina aprinsă pe hol,/);
  assert.match(prompt, /The fan's current draft: sună-mă la \[number\] @someone/);
});

test("the line schema asks for the end word first", () => {
  const schema = spark.sparkSchema("line");
  assert.deepEqual(Object.keys(schema.properties.ideas.items.properties), ["ends_with", "text", "why"]);
  assert.deepEqual(Object.keys(spark.sparkSchema("song_title").properties.ideas.items.properties), ["text", "why"]);
});

test("parseSpark keeps 3 unique, unquoted ideas and the critique", () => {
  const parsed = spark.parseSpark({
    ideas: [{ text: "„Primul tren”", why: "a" }, { text: "primul tren", why: "dup" }, { text: "", why: "" }, { text: "Sare pe piele", why: "b" }, { text: "06:12", why: "c" }, { text: "extra", why: "d" }],
    critique: "Good.",
  });
  assert.deepEqual(parsed.ideas.map((i) => i.text), ["Primul tren", "Sare pe piele", "06:12"]);
  assert.equal(parsed.critique, "Good.");
  assert.equal(spark.parseSpark({ ideas: [] }), null);
  assert.equal(spark.parseSpark("nope"), null);
});

test("mainField picks the field a suggestion fills", () => {
  assert.equal(spark.mainField("line", { line: "", note: "" }), "line");
  assert.equal(spark.mainField("song_title", { title: "", cover: {} }), "title");
  assert.equal(spark.mainField("unknown", { option: "A" }), "option");
  assert.equal(spark.mainField("unknown", { n: 1 }), null);
});

test("payloadTexts sends words, not colours, ids or styles", () => {
  const texts = payloadTexts({ title: "O stație mai târziu", lang: "ro", cover: { style: "night-gradient", palette: ["#0E1B3D"], grain: 0.35 }, option_id: "o1", why: "ok", poster: { headline: "SUNDAY. SUNRISE." } });
  assert.deepEqual(texts, ["O stație mai târziu", "SUNDAY. SUNRISE."]);
});

test("prices and reservations", () => {
  assert.equal(pricing.costUsd("claude-haiku-5-5", 1_000_000, 0), 0.1);
  assert.equal(pricing.costUsd("claude-sonnet-5-5", 0, 1_000_000), 10);
  const reserve = pricing.reserveUsd("claude-sonnet-5-5", 4000, 400);
  assert.ok(reserve > pricing.costUsd("claude-sonnet-5-5", 1100, 300), "reservation covers a typical Spark call");
  assert.ok(reserve < 0.02);
  assert.deepEqual(pricing.MAX_TOKENS, { spark: 560, draft: 900, moderation: 360, verdict: 600, titles: 900, mood: 900 });
});

console.log(`\n${passed} AI tests passed.`);
