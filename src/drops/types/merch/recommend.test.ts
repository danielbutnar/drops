// Unit tests for the merch recommender. Run: pnpm test (node --test with scripts/test-hooks.mjs).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { INKS } from "./inks";
import { configSchema, contrast, entrySchema, isDark, type MerchEntry } from "./model";
import {
  READABLE, applyChoice, bestScale, colourways, crowdHeadline, crowdPicks, describeDesign, fitIn, inks, inksOn,
  placements, printShape, readability, recommend, rulesFallback, sameDesign, type Crowd, type RecoInput,
} from "./recommend";

// The seeded "Design the 2027 festival tee" Drop (Beach, Please!).
const config = configSchema.parse({
  garments: ["tee", "oversized tee", "tank top"],
  print_areas: ["front_center", "back_full", "left_chest", "sleeve_left", "sleeve_right"],
  print_kinds: ["text", "pattern", "design_entry"],
  colors_allowed: [
    { hex: "#E8D8B8", name: "Sand" }, { hex: "#111111", name: "Black" }, { hex: "#1F6F8B", name: "Sea" },
    { hex: "#FF6B3D", name: "Sunset" }, { hex: "#F7F5F0", name: "White" },
  ],
});
const palette = ["#E8D8B8", "#111111", "#FF6B3D"];
const entry = (patch: Record<string, unknown>): MerchEntry => entrySchema.parse({
  garment: "tee", color: { name: "Sand", hex: "#E8D8B8" }, placement: ["front_center"], scale: 0.7,
  print: { kind: "text", lines: ["SUNSET", "CREW"], font: "Condensed Bold", colors: ["#111111", "#111111"] },
  ...patch,
});
const base = (design: MerchEntry, extra: Partial<RecoInput> = {}): RecoInput => ({ config, design, palette, brand: "Beach, Please!", others: [], parent: null, crowd: null, ...extra });
const inRange = (e: MerchEntry) => config.garments.includes(e.garment) && config.colors_allowed.some((c) => c.hex.toLowerCase() === e.color.hex.toLowerCase());

describe("inks", () => {
  it("every readable ink passes the Drop's 2.2:1 rule on its cloth", () => {
    for (const c of config.colors_allowed) {
      const d = entry({ color: c, print: { kind: "text", lines: ["HI"], colors: [c.hex, c.hex] } });
      const out = inks(base(d));
      assert.ok(out.length > 0, `inks for ${c.name}`);
      for (const s of out) {
        assert.ok(contrast(s.entry.print.colors[0], c.hex) >= READABLE, `${s.title} on ${c.name}`);
        assert.equal(s.checks.passing, s.checks.total, `${s.title} passes every check on ${c.name}`);
      }
    }
  });
  it("never suggests the ink the design already has", () => {
    const d = entry({});
    assert.ok(inks(base(d)).every((s) => s.entry.print.colors[0].toLowerCase() !== "#111111"));
  });
  it("swaps a fading ink when the cloth changes, keeps one that reads", () => {
    const sea = { name: "Sea", hex: "#1F6F8B" };
    const faded = inksOn({ ...entry({}).print, colors: ["#1F6F8B", "#1F6F8B"] }, sea.hex, palette);
    assert.ok(readability(faded, sea.hex) >= READABLE);
    const kept = inksOn({ ...entry({}).print, colors: ["#F7F5F0", "#F7F5F0"] }, "#111111", palette);
    assert.equal(kept.colors[0], "#F7F5F0");
  });
  it("the NIBIRU sign keeps its own inks and gets no ink suggestions", () => {
    const d = entry({ print: { kind: "design_entry", colors: ["#1F6F8B", "#FF6B3D", "#FFD166"] }, color: { name: "Black", hex: "#111111" } });
    assert.equal(inks(base(d)).length, 0);
    assert.deepEqual(inksOn(d.print, "#E8D8B8").colors, ["#1F6F8B", "#FF6B3D", "#FFD166"]);
  });
});

describe("colourways", () => {
  it("only pairs from the owner's range, never the current pair, one per colour", () => {
    const d = entry({});
    const out = colourways(base(d));
    assert.equal(out.length, 3);
    const colours = new Set(out.map((s) => s.entry.color.hex));
    assert.equal(colours.size, 3);
    for (const s of out) {
      assert.ok(inRange(s.entry));
      assert.ok(!(s.entry.garment === d.garment && s.entry.color.hex === d.color.hex));
      assert.ok(readability(s.entry.print, s.entry.color.hex) >= 3, `${s.title} reads with a margin`);
      assert.ok(s.why.length > 0 && s.why.length <= 110, s.why);
    }
  });
  it("prefers the artist's palette", () => {
    const out = colourways(base(entry({ color: { name: "White", hex: "#F7F5F0" } })));
    assert.ok(palette.map((p) => p.toLowerCase()).includes(out[0].entry.color.hex.toLowerCase()), out[0].title);
  });
  it("drops sleeve placements on a tank top", () => {
    const d = entry({ placement: ["sleeve_left"], scale: 0.6 });
    for (const s of colourways(base(d), 20)) if (s.entry.garment === "tank top") assert.ok(!s.entry.placement[0].startsWith("sleeve"));
  });
});

describe("placement from the print's shape", () => {
  it("measures shapes: stacked lines are blocky, one long line is wide, art is square, the sign is wide", () => {
    assert.ok(printShape(entry({}).print).ratio < 2);
    assert.ok(printShape({ ...entry({}).print, lines: ["COSTINEȘTI PE VIAȚĂ 2027"] }).ratio > 4);
    assert.equal(printShape({ ...entry({}).print, kind: "pattern" }).ratio, 1);
    assert.ok(printShape({ ...entry({}).print, kind: "design_entry" }).ratio > 2);
  });
  it("two stacked lines go big: back or front first", () => {
    const top = placements(base(entry({ placement: ["left_chest"], scale: 0.3 })))[0];
    assert.ok(["back_full", "front_center"].includes(top.entry.placement[0]), top.title);
  });
  it("a short word suits the chest or a sleeve", () => {
    const d = entry({ print: { kind: "text", lines: ["NIBIRU"], font: "Grotesk Black", colors: ["#111111"] }, placement: ["back_full"] });
    const areas = placements(base(d)).slice(0, 2).map((s) => s.entry.placement[0]);
    assert.ok(areas.some((a) => a === "left_chest" || a.startsWith("sleeve")), areas.join());
  });
  it("the sign reads best small on the chest", () => {
    const d = entry({ print: { kind: "design_entry", colors: ["#1F6F8B", "#FF6B3D", "#FFD166"] }, color: { name: "Black", hex: "#111111" } });
    const top = placements(base(d))[0];
    assert.equal(top.entry.placement[0], "left_chest");
    assert.ok(top.entry.scale <= 0.4);
  });
  it("sizes land on print-shop widths: chest ~9 cm, front ~28 cm, back ~33 cm", () => {
    const d = entry({});
    const w = (a: "left_chest" | "front_center" | "back_full") => fitIn({ ...d, placement: [a] }, a, bestScale(d, a))!.box.w / 10;
    assert.ok(w("left_chest") >= 7 && w("left_chest") <= 12, `chest ${w("left_chest")}`);
    assert.ok(w("front_center") >= 24 && w("front_center") <= 34, `front ${w("front_center")}`);
    assert.ok(w("back_full") >= 28 && w("back_full") <= 42, `back ${w("back_full")}`);
  });
  it("never offers sleeves on a tank top", () => {
    const d = entry({ garment: "tank top" });
    assert.ok(placements(base(d), 10).every((s) => !s.entry.placement[0].startsWith("sleeve")));
  });
});

describe("crowd: fans in your city picked…", () => {
  const black = { name: "Black", hex: "#111111" };
  const sand = { name: "Sand", hex: "#E8D8B8" };
  const crowd: Crowd = {
    scope: "city", city: "Bucharest", mine: true, votes: 151, voters: 67,
    picks: [
      { payload: entry({ garment: "oversized tee", color: black, placement: ["back_full"] }), votes: 60 },
      { payload: entry({ garment: "tee", color: black, placement: ["front_center"], print: { kind: "design_entry", colors: ["#1F6F8B", "#FF6B3D", "#FFD166"] } }), votes: 40 },
      { payload: entry({ garment: "oversized tee", color: sand, placement: ["back_full"] }), votes: 30 },
      { payload: entry({ garment: "oversized tee", color: black, placement: ["back_full"], print: { kind: "text", lines: ["AM FOST"], colors: ["#FFD166"] } }), votes: 21 },
    ],
  };
  it("computes shares from the real votes it is given, merging identical looks", () => {
    const out = crowdPicks(base(entry({}), { crowd }))!;
    assert.equal(out.city, "Bucharest");
    const top = out.picks[0];
    assert.equal(top.entry.garment, "oversized tee");
    assert.equal(top.entry.color.hex, "#111111");
    assert.equal(top.meta.votes, 81);
    assert.equal(Math.round((top.meta.share ?? 0) * 100), Math.round((81 / 151) * 100));
    assert.match(top.why, /Bucharest’s votes/);
  });
  it("keeps the fan's own print and makes it readable on the picked colour", () => {
    const d = entry({});
    for (const s of crowdPicks(base(d, { crowd }))!.picks) {
      assert.deepEqual(s.entry.print.lines, d.print.lines);
      assert.ok(readability(s.entry.print, s.entry.color.hex) >= READABLE);
    }
  });
  it("says nothing without votes, and never invents a city", () => {
    assert.equal(crowdPicks(base(entry({}))), null);
    assert.equal(crowdHeadline({ ...crowd, votes: 0, picks: [] }), null);
    const room = crowdPicks(base(entry({}), { crowd: { ...crowd, scope: "room", city: null, mine: false } }))!;
    assert.ok(room.picks.every((s) => !/Bucharest/.test(s.why)));
    assert.match(room.headline ?? "", /^Fans in this Drop: (of their \d+ votes|their \d+ most-voted looks hold \d+ of 151 votes), \d+% on (dark|light) cloth/);
  });
  it("a partial list never divides a part by the whole", () => {
    // Insights returns a city's top 5 looks only: 100 of its 400 votes are visible here.
    const part: Crowd = { scope: "city", city: "Bucharest", mine: false, votes: 400, voters: 120,
      picks: [{ payload: entry({ color: { name: "Black", hex: "#111111" } }), votes: 60 }, { payload: entry({ color: { name: "Sand", hex: "#E8D8B8" } }), votes: 40 }] };
    const h = crowdHeadline(part) ?? "";
    assert.match(h, /their 2 most-voted looks hold 100 of 400 votes, 60% on dark cloth/);
  });
  it("skips looks outside the owner's range", () => {
    const off: Crowd = { ...crowd, picks: [{ payload: entry({ garment: "hoodie" }), votes: 99 }, ...crowd.picks] };
    assert.ok(crowdPicks(base(entry({}), { crowd: off }))!.picks.every((s) => inRange(s.entry)));
  });
  it("the crowd lifts its colour in the colourways", () => {
    const d = entry({ color: { name: "White", hex: "#F7F5F0" } });
    const out = colourways(base(d, { crowd, palette: [] }));
    assert.equal(out[0].entry.color.hex, "#111111");
  });
});

describe("scores and the rules fallback", () => {
  it("scores every suggestion with the Drop's own checks", () => {
    const recs = recommend(base(entry({ color: { name: "Sea", hex: "#1F6F8B" }, print: { kind: "text", lines: ["SEA"], colors: ["#1F6F8B"] } })));
    assert.ok(recs.current.passing < recs.current.total, "Sea ink on Sea fails Readable");
    for (const s of [...recs.colourways, ...recs.inks]) assert.equal(s.checks.passing, s.checks.total, s.title);
  });
  it("flags a suggestion that is already the design", () => {
    const d = entry({});
    const out = placements(base(d), 10).find((s) => s.entry.placement[0] === "front_center" && Math.abs(s.entry.scale - 0.7) < 0.01);
    if (out) assert.equal(out.current, true);
  });
  it("Fresh fails when someone already made exactly this", () => {
    const d = entry({});
    const recs = recommend(base(d, { others: [d] }));
    assert.equal(recs.current.passing, recs.current.total - 1);
  });
  it("gives a critique from the checks and 3 distinct variants that pass", () => {
    const d = entry({ color: { name: "Sea", hex: "#1F6F8B" }, print: { kind: "text", lines: ["SEA"], colors: ["#1F6F8B"] } });
    const fb = rulesFallback(base(d));
    assert.match(fb.critique, /checks still to pass/);
    assert.equal(fb.variants.length, 3);
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(!sameDesign(fb.variants[i].entry, fb.variants[j].entry));
    assert.ok(fb.variants.some((v) => v.checks.passing === v.checks.total));
  });
});

describe("applying an AI variant", () => {
  it("builds the design on the fan's own print from the model's choices", () => {
    const d = entry({});
    const out = applyChoice(d, config, { garment: "oversized tee", colour: "Black", placement: "back_full", size: "large", ink: "Sun" }, "#FFD166", palette)!;
    assert.equal(out.garment, "oversized tee");
    assert.equal(out.color.hex, "#111111");
    assert.deepEqual(out.placement, ["back_full"]);
    assert.equal(out.scale, 0.85);
    assert.equal(out.print.colors[0], "#FFD166");
    assert.deepEqual(out.print.lines, d.print.lines);
  });
  it("refuses choices outside the owner's range instead of fixing them", () => {
    const d = entry({});
    assert.equal(applyChoice(d, config, { garment: "hoodie", colour: "Black", placement: "back_full", size: "large", ink: "Sun" }, "#FFD166"), null);
    assert.equal(applyChoice(d, config, { garment: "tee", colour: "Plum", placement: "back_full", size: "large", ink: "Sun" }, "#FFD166"), null);
    assert.equal(applyChoice(d, config, { garment: "tank top", colour: "Black", placement: "sleeve_left", size: "small", ink: "Sun" }, "#FFD166"), null);
  });
  it("describes the design in words", () => {
    assert.match(describeDesign(entry({})), /^Sand tee, the lettering “SUNSET \/ CREW” in Condensed Bold in Black ink, on the front at \d+ cm wide$/);
  });
  it("every ink in the set is named and dark/light inks read on the opposite cloth", () => {
    assert.ok(INKS.every((i) => isDark(i) ? contrast(i, "#F7F5F0") >= READABLE : contrast(i, "#111111") >= READABLE));
  });
});
