// Unit tests for the merch Spark prompt, schema and parser. Run: pnpm test.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { merchSparkPrompt, merchSparkSchema, parseMerchSpark, type MerchFacts } from "./merch-prompt";

const facts: MerchFacts = {
  garments: ["tee", "oversized tee", "tank top"],
  colours: ["Sand", "Black", "Sea", "Sunset", "White"],
  areas: [["front_center", "Front"], ["back_full", "Back"], ["left_chest", "Chest"]],
  inks: ["Black", "Bone", "Sunset", "Sea", "Sun", "Pink", "Sand", "Plum"],
  readable: ["Black: Bone 17.9, Sun 13.0"],
  palette: "Sand, Black, Sunset",
  design: "Sand tee, the lettering “SUNSET / CREW” in Condensed Bold in Black ink, on the front at 28 cm wide",
  checks: ["Readable: passes (The print reads from across the field)"],
  crowd: ["cloth: Black 46%, Sand 30%", "900 votes in all"],
  signPrint: false,
  notes: ["A tank top has no sleeves: never put a sleeve placement on it."],
};
const drop = { type: "merch", title: "Design the 2027 festival tee", brief: "Build the 2027 tee. Mail me at a@b.co", allowed: "No other brands or logos.", config: {} };
const v = (patch: Record<string, unknown> = {}) => ({ title: "Black oversized tee, sun ink on the back", why: "The after-dark look of the festival.", garment: "oversized tee", colour: "Black", placement: "back_full", size: "large", ink: "Sun", ...patch });

describe("merch Spark", () => {
  it("puts the brief, the lists, the contrast table and the design in the prompt, redacted", () => {
    const p = merchSparkPrompt(drop, facts);
    for (const part of ["Design the 2027 festival tee", "Brand palette: Sand, Black, Sunset", "back_full (Back)", "- Black: Bone 17.9, Sun 13.0", "SUNSET / CREW", "A tank top has no sleeves"]) assert.ok(p.includes(part), part);
    assert.ok(!p.includes("a@b.co"), "emails are redacted");
  });
  it("constrains every choice to the owner's lists with enums", () => {
    const s = merchSparkSchema(facts) as { properties: { variants: { items: { properties: Record<string, { enum?: string[] }> } } } };
    const props = s.properties.variants.items.properties;
    assert.deepEqual(props.colour.enum, facts.colours);
    assert.deepEqual(props.placement.enum, ["front_center", "back_full", "left_chest"]);
    assert.deepEqual(props.size.enum, ["small", "medium", "large"]);
  });
  it("keeps valid variants, drops ones outside the lists and duplicates, caps at 3", () => {
    const out = parseMerchSpark(facts)({
      critique: "Strong words; the black ink is quiet on sand. Try the back.",
      variants: [v(), v(), v({ colour: "Plum" }), v({ colour: "Sea", ink: "Bone" }), v({ placement: "front_center" }), v({ garment: "tee", size: "small", placement: "left_chest" })],
    })!;
    assert.equal(out.variants.length, 3);
    assert.ok(out.variants.every((x) => x.colour !== "Plum"));
    assert.equal(out.critique, "Strong words; the black ink is quiet on sand. Try the back.");
  });
  it("returns null when nothing usable came back", () => {
    assert.equal(parseMerchSpark(facts)({ critique: "x", variants: [v({ garment: "hoodie" })] }), null);
    assert.equal(parseMerchSpark(facts)(null), null);
  });
});
