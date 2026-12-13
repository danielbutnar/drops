// Builds the artist catalogue (released song TITLES only, never lyrics) from public Wikipedia
// discographies, pinned to the revision read, and writes:
//   supabase/seed/artist_catalogue.json   the data, with source URL (oldid) and date per artist
//   supabase/seed/artist_catalogue.sql    an idempotent upsert keyed by profile handle
//
//   node scripts/catalogue/build.mjs            (reads Wikipedia: run by hand, not in CI)
//   node scripts/catalogue/build.mjs --offline  (re-filters the JSON already built and rewrites
//                                               the SQL, without reading Wikipedia again)
//   node scripts/db.mjs seed supabase/seed/artist_catalogue.sql
//
// Kept: singles as lead and as featured artist, promotional and other singles, other charted
// songs. Left out: music videos, guest appearances, songwriting credits for others, uncredited
// vocals, remixes, intros, and covers of other artists' songs (Alina Eremia's 2012 TV covers,
// Christmas standards).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const UA = "drops-catalogue/1.0 (hackathon project; titles only)";

const ARTISTS = [
  { handle: "inna", wiki: "en", page: "Inna_discography", kind: "table" },
  { handle: "themotans", wiki: "ro", page: "The_Motans", kind: "bullets" },
  { handle: "holymolly", wiki: "en", page: "Holy_Molly", kind: "table" },
  { handle: "alinaeremia", wiki: "en", page: "Alina_Eremia_discography", kind: "table", skip: (r) => /featured/i.test(r.section) && r.year === 2012 },
  { handle: "carlasdreams", wiki: "en", page: "Carla's_Dreams", kind: "table" },
  { handle: "irinarimes", wiki: "en", page: "Irina_Rimes", kind: "table" },
  { handle: "antonia", wiki: "en", page: "Antonia_Iacobescu", kind: "table" },
  { handle: "minelli", wiki: "en", page: "Minelli_(singer)", kind: "table" },
];
const SKIP_SECTIONS = /music video|guest appearance|songwriting|uncredited|album|soundtrack|filmography/i;
// Other people's songs an artist released a version of: never "their" titles (a why citing one
// would misattribute it). U2's "With or Without You" and the standard "Got You on My Mind" (Alina
// Eremia, 2012 and 2013), the traditional carol "Astăzi s-a născut Hristos".
const COVERS = new Set([
  "santa baby", "the christmas song", "have yourself a merry little christmas",
  "with or without you", "got you on my mind", "astăzi s-a născut christos", "astăzi s-a născut hristos",
]);

const unlink = (s) => s
  .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, "")
  .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
  .replace(/'''?/g, "")
  .replace(/\{\{[^}]*\}\}/g, "")
  .trim();
const yearCell = /^\|\s*(?:[a-z]+="[^"]*"\s*)*\|?\s*((?:19|20)\d\d)\s*$/;

function parseTable(text) {
  const lines = text.split("\n");
  const out = [];
  let section = "", lastYear = null;
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i];
    const h = l.match(/^(=+)\s*(.*?)\s*=+\s*$/);
    if (h) { section = h[2]; lastYear = null; continue; }
    const y = l.match(yearCell) || l.match(/^!\s*(?:scope="row"\s*)?(?:rowspan="\d+"\s*)?\|\s*((?:19|20)\d\d)\s*$/);
    if (y) { lastYear = Number(y[1]); continue; }
    if (!/scope="row"/.test(l)) continue;
    const m = unlink(l.replace(/^![^|]*\|/, "")).match(/^\s*"([^"]+)"/);
    if (!m) continue;
    let year = null;
    for (let j = i + 1; j < Math.min(lines.length, i + 4); j += 1) {
      const yy = lines[j].match(yearCell);
      if (yy) { year = Number(yy[1]); break; }
      if (/scope="row"|^\|-/.test(lines[j])) break;
    }
    out.push({ title: m[1].trim(), year: year ?? lastYear, section });
  }
  return out;
}

function parseBullets(text) {
  const out = [];
  let on = false, year = null, section = "";
  for (const l of text.split("\n")) {
    const h = l.match(/^(=+)\s*(.*?)\s*=+\s*$/);
    if (h) { section = h[2]; on = /single/i.test(section); continue; }
    if (!on) continue;
    const y = l.match(/^\*\s*'''((?:19|20)\d\d)'''/);
    if (y) { year = Number(y[1]); continue; }
    const t = unlink(l).match(/^\*\*\s*„([^”"]+)[”"]/);
    if (t) out.push({ title: t[1].trim(), year, section });
  }
  return out;
}

const roleOf = (section) => /featur/i.test(section) ? "featured" : /promo/i.test(section) ? "promotional" : /other/i.test(section) ? "other" : "lead";
const key = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, "");

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Polite: one request at a time, 2 s apart, and a longer wait when Wikipedia says 429. */
async function get(url) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await pause(2000 * (attempt + 1) ** 2);
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.ok) return res;
    if (res.status !== 429) throw new Error(`${res.status} ${url}`);
  }
  throw new Error(`429 ${url}`);
}

const today = new Date().toISOString().slice(0, 10);
const offline = process.argv.includes("--offline");
const built = offline ? JSON.parse(fs.readFileSync(path.join(root, "supabase/seed/artist_catalogue.json"), "utf8")) : null;
const artists = offline
  ? built.artists.map((a) => ({ ...a, titles: a.titles.filter((t) => !COVERS.has(t.title.toLowerCase())) }))
  : [];
if (offline) for (const a of artists) console.log(`${a.handle}: ${a.titles.length} titles (offline re-filter)`);
for (const a of offline ? [] : ARTISTS) {
  const api = `https://${a.wiki}.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=ids|timestamp&format=json&formatversion=2&titles=${encodeURIComponent(a.page)}`;
  const page = (await (await get(api)).json()).query.pages[0];
  const oldid = page.revisions[0].revid;
  const text = await (await get(`https://${a.wiki}.wikipedia.org/w/index.php?oldid=${oldid}&action=raw`)).text();
  const rows = (a.kind === "bullets" ? parseBullets(text) : parseTable(text))
    .filter((r) => !SKIP_SECTIONS.test(r.section))
    .filter((r) => !/remix|^intro$/i.test(r.title) && !COVERS.has(r.title.toLowerCase()))
    .filter((r) => !(a.skip && a.skip(r)));
  const seen = new Set();
  const titles = [];
  for (const r of rows) {
    r.title = r.title.replace(/\s*\((?:feat|ft)\.?[^)]*\)\s*/i, " ").trim();
    const k = key(r.title);
    if (k === "" || seen.has(k)) continue;
    seen.add(k);
    titles.push({ title: r.title, year: r.year, role: roleOf(r.section) });
  }
  titles.sort((x, y) => (x.year ?? 0) - (y.year ?? 0));
  artists.push({
    handle: a.handle,
    source_url: `https://${a.wiki}.wikipedia.org/w/index.php?title=${encodeURIComponent(page.title.replace(/ /g, "_"))}&oldid=${oldid}`,
    source_name: `Wikipedia (${a.wiki}): ${page.title}, revision of ${page.revisions[0].timestamp.slice(0, 10)}`,
    checked_on: today,
    titles,
  });
  console.log(`${a.handle}: ${titles.length} titles from ${page.title} (oldid ${oldid})`);
}

const json = { note: "Released song titles only (never lyrics), from public discographies. One source per artist, pinned to the revision read.", built_on: built?.built_on ?? today, artists };
fs.writeFileSync(path.join(root, "supabase/seed/artist_catalogue.json"), JSON.stringify(json, null, 1) + "\n");

const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const sql = [
  "-- Artist catalogue (slice 12): released song titles only, never lyrics. Generated by\n"
    + "-- scripts/catalogue/build.mjs from supabase/seed/artist_catalogue.json; idempotent (upsert by handle).",
  ...artists.map((a) => [
    `insert into public.artist_catalogue (artist_id, titles, source_url, source_name, checked_on)`,
    `select id, ${lit(JSON.stringify(a.titles))}::jsonb, ${lit(a.source_url)}, ${lit(a.source_name)}, ${lit(a.checked_on)}::date`,
    `from public.profiles where handle = ${lit(a.handle)}`,
    `on conflict (artist_id) do update set titles = excluded.titles, source_url = excluded.source_url,`,
    `  source_name = excluded.source_name, checked_on = excluded.checked_on, updated_at = now();`,
  ].join("\n")),
  "",
].join("\n\n");
fs.writeFileSync(path.join(root, "supabase/seed/artist_catalogue.sql"), sql);
console.log("wrote supabase/seed/artist_catalogue.json and .sql");
