// The For You art made for new Drops (src/drops/cover-art.ts): derived with no designer, readable,
// distinct per brand, and safe to read back (a photo only from the owner's own folder).
//   node scripts/test-cover-art.mjs
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { deriveArt, coverArtOf, hexToHsl, hslToHex, wordmarkUrl } = await loadTs("src/drops/cover-art.ts");
let passed = 0;
const failures = [];
const test = (name, fn) => { try { fn(); passed += 1; console.log(`  ok   ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name}: ${e.message}`); } };

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (x, y) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
const CREAM = "#F4F1EA";
const base = { type: "design", title: "Design our neon sign", brief: "Fans design the sign over our bar door.", handle: "nordafizz" };

test("hex ↔ hsl round-trips", () => {
  for (const hex of ["#1A0B3D", "#4A2A96", "#285C3A", "#6B4E10", "#F4F1EA"]) assert.equal(hslToHex(hexToHsl(hex)), hex);
});
test("cream text reads on every derived palette (≥ 4.5:1 on the mid stop, over 360 hues)", () => {
  for (let h = 0; h < 360; h += 15) {
    const art = deriveArt({ ...base, title: "x", brief: "y", handle: `h${h}`, markColors: [hslToHex({ h, s: 0.8, l: 0.5 })] });
    assert.ok(contrast(CREAM, art.b) >= 4.5, `hue ${h}: ${art.b} ${contrast(CREAM, art.b).toFixed(2)}`);
    assert.ok(contrast(CREAM, art.a) >= 10, `hue ${h}: a ${art.a}`);
  }
});
test("the mark's colour leads; a grey mark falls back to the ask", () => {
  const red = deriveArt({ ...base, markColors: ["#D62828"] });
  assert.equal(red.from, "mark");
  assert.ok(Math.abs(hexToHsl(red.a).h - 0) < 12 || hexToHsl(red.a).h > 348);
  assert.equal(deriveArt({ ...base, markColors: ["#777777", "#FFFFFF"] }).from, "ask");
});
test("a photo's colours win over the mark", () => {
  assert.equal(deriveArt({ ...base, markColors: ["#D62828"], photoColors: ["#1E88E5"] }).from, "photo");
});
test("the ask sets mood and motion (EN and RO)", () => {
  const night = deriveArt({ ...base, title: "Pick the neon party anthem", brief: "" });
  assert.equal(night.motion, "pulse");
  const vara = deriveArt({ ...base, title: "Numește băutura de vară", brief: "pe plajă" });
  assert.equal(vara.motion, "drift");
  assert.ok(Math.abs(hexToHsl(vara.b).h - 24) < 15, `summer hue ${hexToHsl(vara.b).h}`);
});
test("two brands on the same type with no mark and no mood still differ", () => {
  const a = deriveArt({ ...base, title: "Pick one", brief: "", handle: "alpha_co" });
  const b = deriveArt({ ...base, title: "Pick one", brief: "", handle: "omega_co" });
  assert.notEqual(a.b, b.b);
});
test("coverArtOf: reads a valid art, refuses a photo outside the owner's folder", () => {
  const owner = "c82fa4b3-2c0d-463c-95c8-152c679d2c8e";
  const other = "11111111-2c0d-463c-95c8-152c679d2c8e";
  const art = { v: 1, a: "#100820", b: "#40246E", glow: "#6A4BB8", motion: "pulse", from: "photo", photo: `${owner}/cover-abc123.webp`, focus: [70, 140] };
  const ok = coverArtOf({ cover: { kind: "post", art }, owner_id: owner });
  assert.equal(ok.photo, art.photo);
  assert.deepEqual(ok.focus, [70, 100]);
  const stolen = coverArtOf({ cover: { kind: "post", art: { ...art, photo: `${other}/cover-abc123.webp` } }, owner_id: owner });
  assert.equal(stolen.photo, undefined);
  assert.equal(coverArtOf({ cover: { kind: "post" }, owner_id: owner }), null);
  assert.equal(coverArtOf({ cover: { kind: "post", art: { ...art, a: "red" } }, owner_id: owner }), null);
});
test("wordmark: a CSS url of an SVG, escaped, with the name in capitals", () => {
  const url = wordmarkUrl("Norda Fizz & Co <script>");
  assert.match(url, /^url\("data:image\/svg\+xml,/);
  assert.ok(!url.includes("<") && !url.includes("#") && !/"[^)]*"[^)]/.test(url.slice(5, -2)), url.slice(0, 120));
  assert.ok(decodeURIComponent(url).includes("NORDA"));
});

console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
