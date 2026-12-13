// 13 Dec: the lyric format is cut from the demo (judges: writing lines over real songs is
// impractical because of copyright; the other formats are what the industry can run today).
//
//   node scripts/seed/no-lines.mjs [--env=drops|drops-staging] [--apply] [--room] [--undo]
//
//   (no flag)  dry run: prints what would change, changes nothing
//   --apply    does it, in one transaction
//   --env=X    the database of ops/.env.X (drops = prod); default DATABASE_URL, else .env.local
//   --room     also hide today's line Room Drop (config.room_round): only once a non-line Room Drop
//              is open (ops/room-drop.mjs --type=song_title), else it refuses
//   --undo     puts the hidden line Drops back and hides the replacement Drops (with --apply)
//
// 1. Hides every `line` Drop (drops.hidden_at, migration 2026121223308_hidden_drops): gone from
//    the feed, Discover, search, profiles, the shelves, the nav and direct links, with their
//    entries. Never deleted; --undo brings them back. Room Drops stay unless --room.
// 2. Opens the replacement Drops: Alina Eremia "Design my tour tee" (3D merch), Carla's Dreams
//    "Name my next single" (song_title), Irina Rimes "Pick the look of my next video" (choice),
//    Minelli "Pick where I film my next live session" (choice, only while she has no open Drop),
//    all owned by the artists' demo profiles, so they read DEMO CONCEPT and are never made real
//    (PRODUCT_MODEL §3.6); and ZORMAR's (fictional) open "Name my winter track" for the AI title
//    demo. Each comes with a few fans' entries, votes and likes from seeded fans, like the seed.
//    No lyrics anywhere. Fixed ids (dc0ce975-…): a second run changes nothing.
// 3. Prints every Global Records artist's open Drops after the change (each needs one), and every
//    made-real proof still visible (the Impact story).
//
// Never prints a secret: only the project ref of the database it writes to.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = new Map(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? true]; }));
const APPLY = args.has("apply");
const UNDO = args.has("undo");
const ROOM = args.has("room");
const NOTE = "no-lines-2026-12-13: the lyric format is cut from the demo";
const NEW_NOTE = "no-lines-2026-12-13: replacement undone";
// The Room Drop of the day (ops/room-drop.mjs): kept until its replacement is open. Older rounds go.
const ROOM_ROUND = "hackstage-anthem-2026-12-13";

function envFile(name) {
  // ops/ sits next to the checkout (drops/ or wt/<slice>/): walk up until ops/.env.<name> is found.
  for (let dir = ROOT; ; dir = path.dirname(dir)) {
    const file = path.join(dir, "ops", `.env.${name}`);
    if (fs.existsSync(file)) return file;
    if (path.dirname(dir) === dir) throw new Error(`ops/.env.${name} not found above ${ROOT}`);
  }
}
function readVar(file, key) {
  if (!fs.existsSync(file)) return "";
  const m = fs.readFileSync(file, "utf8").match(new RegExp(`^${key}=(.*)$`, "m"));
  return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
}
const DATABASE_URL = args.has("env") ? readVar(envFile(args.get("env")), "DATABASE_URL")
  : process.env.DATABASE_URL || readVar(path.join(ROOT, ".env.local"), "DATABASE_URL");
if (!DATABASE_URL) throw new Error("no DATABASE_URL (pass --env=drops-staging, set DATABASE_URL, or add it to .env.local)");
const REF = (DATABASE_URL.match(/postgres\.([a-z0-9]+)[:@]/) ?? DATABASE_URL.match(/db\.([a-z0-9]+)\.supabase/) ?? [])[1] ?? "unknown";

/** A fixed uuid from a key: same key, same id, on every database. */
const uid = (key) => {
  const h = crypto.createHash("md5").update(`no-lines:${key}`).digest("hex");
  return `dc0ce975-${h.slice(0, 4)}-4${h.slice(5, 8)}-8${h.slice(9, 12)}-${h.slice(12, 24)}`;
};

const CLOSES = "2026-12-16T16:00:00Z"; // OPEN through demo day and after it (§3.6: past 14 Dec 12:00)
const OPENED_HOURS_AGO = 22;
const titleCover = (palette, shape, style, type_style) => ({ grain: 0.25, shape, style, palette, type_style });
const pick = (options, id, why, caption) => {
  const o = options.find((x) => x.id === id);
  return { payload: { option_id: id, option: o.label, option_label: o.label, fan_added: false, why }, caption };
};

const IRINA_LOOKS = [
  { id: "o1", label: "Black and white, one long take" },
  { id: "o2", label: "Warm 8mm, like a home video" },
  { id: "o3", label: "Neon city at night, rain on the glass" },
  { id: "o4", label: "Snow and slow motion, all in white" },
];
const MINELLI_PLACES = [
  { id: "o1", label: "A Bucharest rooftop at sunrise" },
  { id: "o2", label: "An empty beach in winter" },
  { id: "o3", label: "An old tram depot, neon only" },
  { id: "o4", label: "A cabin in the Carpathians, unplugged" },
];
const TEE_COLORS = [
  { name: "Black", hex: "#111111" }, { name: "White", hex: "#F7F5F0" }, { name: "Rose", hex: "#D96C8A" },
  { name: "Midnight", hex: "#1B2340" }, { name: "Sand", hex: "#E8D8B8" },
];
const MOTANS_COLORS = [
  { name: "Black", hex: "#111111" }, { name: "Forest", hex: "#2F4F3A" }, { name: "Bone", hex: "#EDE6DA" },
  { name: "Navy", hex: "#1B2340" }, { name: "Rust", hex: "#B5532E" },
];
const merch = (colors, garment, color, placement, print, caption) => ({
  payload: {
    garment, color: colors.find((c) => c.name === color), placement: [placement],
    scale: placement.startsWith("back") ? 0.85 : placement === "left_chest" || placement.startsWith("sleeve") ? 0.4 : 0.65,
    print: { kind: "text", font: "Grotesk Black", colors: ["#F7F5F0"], ...print },
  },
  caption,
});
const tee = (...a) => merch(TEE_COLORS, ...a);

const DROPS = [
  {
    key: "alina-tour-tee", owner: "alinaeremia", type: "merch",
    title: "Design my tour tee",
    brief: "Build my tour tee in 3D: the garment, the colour, the print and where it sits. Most votes wins.",
    config: {
      garments: ["tee", "oversized tee", "hoodie"], colors_allowed: TEE_COLORS,
      print_areas: ["front_center", "back_full", "left_chest", "sleeve_left", "sleeve_right"], print_kinds: ["text", "pattern"],
      design_entry_sources: [], fonts: ["Grotesk Black", "Condensed Bold", "Mono", "Script", "Serif Italic"], collection: "Tour merch",
    },
    rules: {
      decision: "crowd", votes_per_user: 3, max_entries_per_user: 3, remix_allowed: true, vote_threshold: 300, promo_clip: true, commission_pct: 10,
      credit: "Designed by @handle", allowed: "Use the allowed colours, fonts and print areas. No other brands or logos, and nothing copied from someone else.",
      rewards: [{ kind: "credit", label: "Credit + the Moment: designer credit on the tour merch page", shared_along_chain: true }],
      license_context: "the tour tee and its promotion",
    },
    cover: { motif: "tee", style: "garment-3d", palette: ["#111111", "#F7F5F0", "#D96C8A"], demo_data: true },
    entries: [
      [tee("oversized tee", "Black", "back_full", { lines: ["ALINA EREMIA", "ON TOUR"], colors: ["#F7F5F0"] }, "Big on the back, nothing on the front. Clean."), 214],
      [tee("tee", "Rose", "front_center", { lines: ["I WAS THERE", "{CITY}"], personalised: true, example: ["I WAS THERE", "CLUJ"], colors: ["#111111"] }, "Every buyer types the city of their show."), 171],
      [tee("hoodie", "Midnight", "left_chest", { lines: ["AE"], font: "Script", colors: ["#D96C8A"] }, "A small monogram you can wear long after the tour."), 128],
      [tee("oversized tee", "Black", "back_full", { lines: ["ALINA", "EREMIA", "LIVE"], font: "Condensed Bold", colors: ["#D96C8A"], glow_in_dark: true }, "Glows when the lights go down."), 96],
      [tee("tee", "White", "front_center", { lines: ["FRONT ROW", "SINCE DAY ONE"], font: "Mono", colors: ["#1B2340"] }, "For the ones who queue at 4 pm."), 61],
      [tee("tee", "Sand", "sleeve_left", { lines: ["ON TOUR"], font: "Mono", colors: ["#111111"] }, "Just the sleeve. Quiet merch."), 34],
      [tee("tee", "Black", "front_center", { lines: ["I WAS THERE", "{CITY}", "{DATE}"], personalised: true, example: ["I WAS THERE", "CLUJ", "14.03"], colors: ["#D96C8A"] }, "Remix of @{parent}: the date too, so it is your night, not just your city."), 152, 1],
      [tee("hoodie", "Black", "back_full", { lines: ["ALINA EREMIA", "ON TOUR"], font: "Condensed Bold", colors: ["#D96C8A"] }, "Remix of @{parent} as a hoodie: tours happen in winter too."), 88, 0],
      [tee("tee", "Midnight", "front_center", { kind: "pattern", pattern: "Wave lines", lines: [], colors: ["#D96C8A", "#F7F5F0"] }, "No words, just the sound drawn as waves."), 42],
    ],
    likes: 140,
  },
  {
    key: "carla-next-single", owner: "carlasdreams", type: "song_title",
    title: "Name my next single",
    brief: "A slow, cinematic song about a city that keeps a light on for someone who left. Fans propose the title; most votes wins.",
    config: {
      artist: "Carla's Dreams", language: "ro", mood_tags: ["cinematic", "night", "bittersweet", "slow build"], working_title: "Demo 12",
      title_max_words: 6, lyric_snippet: null, lyric_snippet_note: "None on purpose: no invented lyrics around a real artist.",
    },
    rules: {
      decision: "crowd", votes_per_user: 3, max_entries_per_user: 3, remix_allowed: true, vote_threshold: 200, promo_clip: true,
      credit: "Title by @handle", allowed: "Up to 6 words, Romanian, English or both. Original titles only.",
      rewards: [{ kind: "credit", label: "Credit + the Moment: „Title by @handle” in the release credits", shared_along_chain: true }],
      license_context: "the single's title, artwork and promotion",
    },
    cover: { motif: "window-light", style: "night-gradient", palette: ["#14101F", "#F2C14E", "#6C4AB6"], demo_data: true },
    entries: [
      [{ payload: { title: "Lumina de la etajul patru", lang: "ro", cover: titleCover(["#14101F", "#F2C14E", "#E0E7FF"], "circle", "split", "serif-italic") }, caption: "Every city has one window that never goes dark." }, 188],
      [{ payload: { title: "Las lumina aprinsă", lang: "ro", cover: titleCover(["#1B1B3A", "#FFB300", "#F4F1EA"], "line", "geometric", "grotesk-bold") }, caption: "Simplu. Ca un bilet lăsat pe masă." }, 152],
      [{ payload: { title: "A Light On For You", lang: "en", cover: titleCover(["#0E0E10", "#F7D488", "#6C4AB6"], "circle", "gradient", "condensed") }, caption: "For the ones listening from far away." }, 117],
      [{ payload: { title: "Orașul nu doarme fără tine", lang: "ro", cover: titleCover(["#241E4E", "#F2C14E", "#E0E7FF"], "line", "split", "serif-italic") }, caption: "Bucureștiul la 3 noaptea, din tramvai." }, 83],
      [{ payload: { title: "Fereastra / The Window", lang: "mixed", cover: titleCover(["#14101F", "#FF6B3D", "#F4F1EA"], "circle", "geometric", "grotesk-bold") }, caption: "Two languages, one window." }, 49],
      [{ payload: { title: "Las lumina aprinsă pentru mine", lang: "ro", cover: titleCover(["#1B1B3A", "#F2C14E", "#F4F1EA"], "line", "split", "serif-italic") }, caption: "Remix of @{parent}: two more words and it becomes a request." }, 131, 1],
      [{ payload: { title: "Nopți cu becul aprins", lang: "ro", cover: titleCover(["#0E0E10", "#FFB300", "#6C4AB6"], "circle", "gradient", "condensed") }, caption: "Bunica lăsa mereu becul de pe hol aprins." }, 66],
      [{ payload: { title: "Cineva încă așteaptă", lang: "ro", cover: titleCover(["#241E4E", "#E0E7FF", "#F2C14E"], "line", "geometric", "grotesk-bold") }, caption: "The title is the whole story." }, 58],
      [{ payload: { title: "Still Leaving the Light On", lang: "en", cover: titleCover(["#14101F", "#F7D488", "#E0E7FF"], "circle", "split", "serif-italic") }, caption: "Remix of @{parent}, in English for the ones abroad." }, 41, 2],
    ],
    likes: 120,
  },
  {
    key: "irina-video-look", owner: "irinarimes", type: "choice",
    title: "Pick the look of my next video",
    brief: "One video, four looks. Pick the one you want to see, or add your own. Most votes wins.",
    config: {
      event: "Irina Rimes's next music video", moment: "the look of the next video", options: IRINA_LOOKS,
      fans_may_add: 1, fan_added_options: [], options_rule: "Visual looks only; no other artists' videos.",
    },
    rules: {
      decision: "crowd", votes_per_user: 3, max_entries_per_user: 1, remix_allowed: false, vote_threshold: 200, promo_clip: true,
      credit: "Called by @handle and the fans", allowed: "Pick one look and say why in one line.",
      rewards: [{ kind: "credit", label: "Credit + the Moment: „Called by @handle” in the video's end credits", shared_along_chain: false }],
      license_context: "the video's look and its promotion",
    },
    cover: { motif: "film-frame", style: "night-gradient", palette: ["#101418", "#E9E4DA", "#3D5AFE"], demo_data: true },
    entries: [
      [pick(IRINA_LOOKS, "o1", "Her voice in one long take, no cuts. Nothing to hide behind.", "Fără tăieturi."), 176],
      [pick(IRINA_LOOKS, "o2", "It should feel like a memory someone filmed by accident.", "Ca un video de familie."), 141],
      [pick(IRINA_LOOKS, "o3", "Rain on a taxi window at 2 am is already a whole song.", "Noapte, ploaie, neon."), 102],
      [pick(IRINA_LOOKS, "o4", "Everything white and slow: the quietest video of the year.", "Liniște albă."), 64],
      [pick(IRINA_LOOKS, "o1", "Black and white makes every look land twice as hard.", "Alb-negru, clar."), 38],
      [pick(IRINA_LOOKS, "o3", "Bucharest after rain already looks like a film. Use it.", "Orașul ud."), 52],
      [pick(IRINA_LOOKS, "o2", "Grainy and warm, like her voice on an old cassette.", "Cald, cu grăunțe."), 29],
    ],
    likes: 110,
  },
  {
    key: "minelli-live-session", owner: "minelli", type: "choice", onlyIfUncovered: true,
    title: "Pick where I film my next live session",
    brief: "One live session, four places. Pick where I play it, or add your own. Most votes wins.",
    config: {
      event: "Minelli's next live session", moment: "where the next live session is filmed", options: MINELLI_PLACES,
      fans_may_add: 1, fan_added_options: [], options_rule: "Places in Romania only.",
    },
    rules: {
      decision: "crowd", votes_per_user: 3, max_entries_per_user: 1, remix_allowed: false, vote_threshold: 200, promo_clip: true,
      credit: "Called by @handle and the fans", allowed: "Pick one place and say why in one line.",
      rewards: [{ kind: "credit", label: "Credit + the Moment: „Called by @handle” in the session's description", shared_along_chain: false }],
      license_context: "the live session and its promotion",
    },
    cover: { motif: "horizon", style: "sunrise-gradient", palette: ["#1A1A2E", "#F4A261", "#E9F1F7"], demo_data: true },
    entries: [
      [pick(MINELLI_PLACES, "o1", "The city waking up under a voice like hers. Sunrise, no crowd.", "Răsărit peste București."), 133],
      [pick(MINELLI_PLACES, "o2", "Waves and wind instead of an audience. Cold and perfect.", "Marea iarna e altă mare."), 97],
      [pick(MINELLI_PLACES, "o4", "Wood, a fire, two microphones. Nothing else.", "Unplugged la munte."), 72],
      [pick(MINELLI_PLACES, "o3", "Empty trams and neon: it looks like a club after closing.", "Depoul, noaptea."), 45],
      [pick(MINELLI_PLACES, "o1", "Rooftops are where this city is honest.", "Sus pe bloc."), 39],
      [pick(MINELLI_PLACES, "o2", "Nobody on the beach, only the session. That is the point.", "Vama goală."), 22],
    ],
    likes: 80,
  },
  {
    key: "motans-winter-hoodie", owner: "themotans", type: "merch",
    title: "Design our winter hoodie",
    brief: "Build our winter hoodie in 3D: the colour, the print and where it sits. Most votes wins.",
    config: {
      garments: ["hoodie", "oversized tee"], colors_allowed: MOTANS_COLORS,
      print_areas: ["front_center", "back_full", "left_chest", "sleeve_left", "sleeve_right"], print_kinds: ["text", "pattern"],
      design_entry_sources: [], fonts: ["Grotesk Black", "Condensed Bold", "Mono", "Script", "Serif Italic"], collection: "Winter merch",
    },
    rules: {
      decision: "crowd", votes_per_user: 3, max_entries_per_user: 3, remix_allowed: true, vote_threshold: 300, promo_clip: true, commission_pct: 10,
      credit: "Designed by @handle", allowed: "Use the allowed colours, fonts and print areas. No other brands or logos, and nothing copied from someone else.",
      rewards: [{ kind: "credit", label: "Credit + the Moment: designer credit on the merch page", shared_along_chain: true }],
      license_context: "the winter hoodie and its promotion",
    },
    cover: { motif: "hoodie", style: "garment-3d", palette: ["#2F4F3A", "#EDE6DA", "#B5532E"], demo_data: true },
    entries: [
      [merch(MOTANS_COLORS, "hoodie", "Black", "back_full", { lines: ["THE MOTANS", "WINTER"], font: "Condensed Bold", colors: ["#EDE6DA"] }, "Band name, season, done."), 162],
      [merch(MOTANS_COLORS, "hoodie", "Forest", "left_chest", { lines: ["TM"], font: "Serif Italic", colors: ["#EDE6DA"] }, "Small initials, big hoodie."), 121],
      [merch(MOTANS_COLORS, "hoodie", "Bone", "front_center", { lines: ["THE MOTANS", "FAN CLUB"], font: "Mono", colors: ["#1B2340"] }, "Make it a club, not just a band."), 97],
      [merch(MOTANS_COLORS, "hoodie", "Rust", "back_full", { lines: ["THE MOTANS", "WINTER"], font: "Condensed Bold", colors: ["#111111"] }, "Remix of @{parent} in rust: warmer for a winter hoodie."), 118, 0],
      [merch(MOTANS_COLORS, "hoodie", "Black", "front_center", { lines: ["{CITY}", "WAS LOUD"], personalised: true, example: ["IAȘI", "WAS LOUD"], colors: ["#EDE6DA"] }, "Each buyer prints the city of their concert."), 74],
      [merch(MOTANS_COLORS, "hoodie", "Navy", "sleeve_left", { lines: ["THE MOTANS"], font: "Mono", colors: ["#EDE6DA"] }, "Just the sleeve, like a team jersey."), 63],
      [merch(MOTANS_COLORS, "oversized tee", "Black", "front_center", { kind: "pattern", pattern: "Wave lines", lines: [], colors: ["#B5532E", "#EDE6DA"] }, "For the summer after the winter."), 38],
    ],
    likes: 100,
  },
  {
    key: "zormar-winter-track", owner: "zormar", type: "song_title",
    title: "Name my winter track",
    brief: "Six minutes of slow melodic house for the cold months, made between two gigs. It needs a name before it comes out in February. Most votes wins.",
    config: {
      artist: "ZORMAR", language: "any", bpm: 118, mood_tags: ["winter", "melodic house", "snow light", "slow build"],
      working_title: "winter_draft_03", audio_hint: "118 bpm, 6:10, builds for two minutes, the drop lands at 2:48", title_max_words: 5,
    },
    rules: {
      decision: "crowd", votes_per_user: 3, max_entries_per_user: 3, remix_allowed: true, vote_threshold: 200, promo_clip: true,
      credit: "Title by @handle", allowed: "Up to 5 words, any language.",
      rewards: [{ kind: "credit", label: "Credit + the Moment: title credit on the release", shared_along_chain: true }],
      license_context: "the track's title, artwork and promotion",
    },
    cover: { motif: "snow-light", style: "night-gradient", palette: ["#0B1A2B", "#9AD1F5", "#F4F1EA"], demo_data: true },
    entries: [
      [{ payload: { title: "Zăpadă pe Ceahlău", lang: "ro", cover: titleCover(["#0B1A2B", "#9AD1F5", "#F4F1EA"], "circle", "gradient", "condensed") }, caption: "Sounds like the first snow seen from a night bus." }, 121],
      [{ payload: { title: "Breath on the Glass", lang: "en", cover: titleCover(["#101820", "#F4F1EA", "#5FA8D3"], "line", "geometric", "grotesk-bold") }, caption: "That second at 2:48 when the window fogs up." }, 88],
      [{ payload: { title: "Iarna lungă", lang: "ro", cover: titleCover(["#1B263B", "#E0E1DD", "#778DA9"], "circle", "split", "serif-italic") }, caption: "Scurt și rece, ca piesa." }, 57],
      [{ payload: { title: "Minus Seven", lang: "en", cover: titleCover(["#0D1B2A", "#9AD1F5", "#FF6B3D"], "line", "gradient", "condensed") }, caption: "Constanța in January, minus seven at the pier." }, 30],
      [{ payload: { title: "Zăpadă pe Ceahlău (6 a.m.)", lang: "ro", cover: titleCover(["#0B1A2B", "#FFB38A", "#F4F1EA"], "circle", "split", "condensed") }, caption: "Remix of @{parent}: the hour turns it into a sunrise." }, 74, 0],
      [{ payload: { title: "Lumină pe zăpadă", lang: "ro", cover: titleCover(["#1B263B", "#F4F1EA", "#9AD1F5"], "line", "geometric", "serif-italic") }, caption: "The light you only get in January." }, 46],
      [{ payload: { title: "Cold Hands, Warm Room", lang: "en", cover: titleCover(["#101820", "#FF6B3D", "#9AD1F5"], "circle", "gradient", "grotesk-bold") }, caption: "Every winter gig I have ever been to." }, 25],
    ],
    likes: 70,
  },
];

const sql = postgres(DATABASE_URL, { max: 1, idle_timeout: 5, prepare: false, onnotice: () => {} });
const say = (...a) => console.log(...a);
say(`no-lines · project ${REF} · ${UNDO ? "UNDO" : "retire + replace"} · ${APPLY ? "APPLY" : "DRY RUN (pass --apply to change it)"}`);

try {
  const [col] = await sql`select count(*)::int n from information_schema.columns where table_schema = 'public' and table_name = 'drops' and column_name = 'hidden_at'`;
  if (!col.n) throw new Error("drops.hidden_at is missing: apply migration 2026121223308_hidden_drops first (node scripts/db.mjs migrate)");

  await sql.begin(async (tx) => {
    if (UNDO) {
      const back = await tx`select d.id, o.handle, d.status, d.title from public.drops d join public.profiles o on o.id = d.owner_id where d.hidden_note = ${NOTE} order by o.handle`;
      for (const d of back) say(`  show   @${d.handle} · ${d.status} · ${d.title}`);
      const ours = await tx`select id, title from public.drops where id = any(${DROPS.map((d) => uid(d.key))}::uuid[]) and hidden_at is null`;
      for (const d of ours) say(`  hide   replacement · ${d.title}`);
      if (APPLY) {
        await tx`update public.drops set hidden_at = null, hidden_note = null where hidden_note = ${NOTE}`;
        await tx`update public.drops set hidden_at = now(), hidden_note = ${NEW_NOTE} where id = any(${ours.map((d) => d.id)}::uuid[])`;
      }
      say(`undo: ${back.length} line Drops shown again, ${ours.length} replacements hidden${APPLY ? "" : " (dry run)"}`);
      return;
    }

    // 1. Hide the line Drops.
    const lines = await tx`
      select d.id, d.status, d.title, o.handle, o.is_test, d.config->>'room_round' = ${ROOM_ROUND} and d.status in ('live', 'finalists') as room
      from public.drops d join public.profiles o on o.id = d.owner_id
      where d.type = 'line' and d.hidden_at is null
      order by o.is_test, o.handle, d.created_at`;
    const rooms = lines.filter((d) => d.room);
    let hide = lines.filter((d) => !d.room);
    if (ROOM && rooms.length) {
      const [open] = await tx`select count(*)::int n from public.drops where config->>'room_round' = ${ROOM_ROUND} and type <> 'line' and hidden_at is null and status in ('live', 'finalists')`;
      if (!open.n) throw new Error("--room: no non-line Room Drop is open yet. Open it first: node ops/room-drop.mjs --type=song_title");
      hide = lines;
    }
    for (const d of hide.filter((x) => !x.is_test)) say(`  hide   @${d.handle} · ${d.status} · ${d.title}${d.room ? " (Room Drop)" : ""}`);
    const tests = hide.filter((x) => x.is_test).length;
    if (tests) say(`  hide   + ${tests} line Drops of test accounts (never public anyway)`);
    for (const d of rooms.filter((x) => !hide.includes(x))) say(`  keep   @${d.handle} · ${d.status} · ${d.title} (Room Drop: hide it with --room once its replacement is open)`);
    if (APPLY && hide.length) await tx`update public.drops set hidden_at = now(), hidden_note = ${NOTE} where id = any(${hide.map((d) => d.id)}::uuid[])`;

    // 2. The replacements.
    const handles = [...new Set(DROPS.map((d) => d.owner))];
    const owners = new Map((await tx`select id, handle, demo_note, kind from public.profiles where handle = any(${handles})`).map((p) => [p.handle, p]));
    const openNow = async (ownerId) => (await tx`
      select count(*)::int n from public.drops
      where owner_id = ${ownerId} and type <> 'line' and hidden_at is null and status = 'live' and (closes_at is null or closes_at > now())
        and not (id = any(${DROPS.map((d) => uid(d.key))}::uuid[]))`)[0].n;
    const made = [];
    for (const d of DROPS) {
      const owner = owners.get(d.owner);
      const id = uid(d.key);
      if (!owner) { say(`  skip   ${d.title}: @${d.owner} is not on this database`); continue; }
      const [exists] = await tx`select status, hidden_at from public.drops where id = ${id}`;
      if (exists) {
        if (exists.hidden_at && APPLY) await tx`update public.drops set hidden_at = null, hidden_note = null where id = ${id}`;
        say(`  exists @${d.owner} · ${d.title} (${exists.status}${exists.hidden_at ? ", shown again" : ""})`);
        continue;
      }
      if (d.onlyIfUncovered && (await openNow(owner.id)) > 0) { say(`  skip   @${d.owner} · ${d.title}: already has an open Drop`); continue; }
      say(`  open   @${d.owner}${owner.demo_note ? " (demo concept)" : " (fictional)"} · ${d.type} · ${d.title} · ${d.entries.length} entries (${d.entries.filter((e) => e[2] !== undefined).length} remixes), ${d.entries.reduce((s, [, v]) => s + v, 0)} votes, ${d.likes} likes`);
      made.push({ ...d, id, owner });
    }
    if (APPLY) {
      for (const d of made) {
        const openedAt = new Date(Date.now() - OPENED_HOURS_AGO * 3600e3);
        await tx`insert into public.drops (id, owner_id, type, title, brief, cover, config, rules, status, opens_at, closes_at, phase, is_live_real, created_at)
          values (${d.id}, ${d.owner.id}, ${d.type}, ${d.title}, ${d.brief}, ${tx.json(d.cover)}, ${tx.json(d.config)}, ${tx.json(d.rules)},
                  'live', ${openedAt}, ${CLOSES}, 'open', false, ${new Date(openedAt.getTime() - 3600e3)})`;
        // Authors: seeded fans, a fixed pick per Drop.
        const authors = await tx`select id, handle from public.profiles where id::text like '5eed5eed%' and kind = 'fan' and not is_test
          order by md5(id::text || ${d.key}) limit ${d.entries.length}`;
        const span = Date.now() - openedAt.getTime();
        const ranges = [];
        const rows = [];
        let at = 0;
        for (const [i, [entry, votes, parentIndex]] of d.entries.entries()) {
          const eid = uid(`${d.key}:e${i}`);
          // A remix (parentIndex set) answers an earlier entry: one generation down the same chain.
          const parent = parentIndex === undefined ? null : rows[parentIndex];
          const caption = entry.caption.replace("{parent}", parent ? authors[parentIndex].handle : "");
          await tx`insert into public.entries (id, drop_id, author_id, parent_id, root_id, generation, payload, caption, ai_assisted, status, created_at)
            values (${eid}, ${d.id}, ${authors[i].id}, ${parent?.eid ?? null}, ${parent?.root ?? eid}, ${parent ? parent.generation + 1 : 0},
                    ${tx.json(entry.payload)}, ${caption}, false, 'published',
                    ${new Date(openedAt.getTime() + span * (0.05 + 0.6 * (i / d.entries.length)))})`;
          rows.push({ eid, root: parent?.root ?? eid, generation: parent ? parent.generation + 1 : 0 });
          ranges.push({ eid, lo: at, hi: at + votes });
          at += votes;
          // Likes on the entry: about two in five of its voters' worth, from fans in a fixed order.
          await tx`insert into public.likes (user_id, target_kind, target_id, created_at)
            select p.id, 'entry', ${eid}::uuid, ${openedAt}::timestamptz + (0.2 + 0.75 * random()) * (now() - ${openedAt}::timestamptz)
            from public.profiles p where p.id::text like '5eed5eed%' and p.kind = 'fan' and not p.is_test and p.id <> ${authors[i].id}
            order by md5(p.id::text || ${eid}) limit ${Math.round(votes * 0.4)}
            on conflict do nothing`;
        }
        // Votes: each fan votes once in this Drop (the first `total` fans by a fixed order), spread over the open time.
        await tx`insert into public.votes (drop_id, entry_id, voter_id, phase, city, country_code, created_at)
          select ${d.id}::uuid, r.eid::uuid, f.id, 'open',
                 case when f.consent_insights then f.city end, case when f.consent_insights then f.country_code end,
                 ${openedAt}::timestamptz + (0.1 + 0.88 * f.k / ${at}::float8) * (now() - ${openedAt}::timestamptz)
          from (select p.id, p.city, p.country_code, p.consent_insights, row_number() over (order by md5(p.id::text || ${d.key} || 'v')) - 1 as k
                from public.profiles p
                where p.id::text like '5eed5eed%' and p.kind = 'fan' and not p.is_test and not (p.id = any(${authors.map((a) => a.id)}::uuid[]))
                order by md5(p.id::text || ${d.key} || 'v') limit ${at}) f
          join jsonb_to_recordset(${tx.json(ranges)}::jsonb) as r(eid text, lo int, hi int) on f.k >= r.lo and f.k < r.hi
          on conflict do nothing`;
        await tx`insert into public.likes (user_id, target_kind, target_id, created_at)
          select p.id, 'drop', ${d.id}::uuid, ${openedAt}::timestamptz + random() * (now() - ${openedAt}::timestamptz)
          from public.profiles p where p.id::text like '5eed5eed%' and p.kind = 'fan' and not p.is_test
          order by md5(p.id::text || ${d.key} || 'l') limit ${d.likes}
          on conflict do nothing`;
        await tx`select public.recount_counters(${d.id}::uuid)`;
      }
    }

    // 3. Every Global Records artist needs an open Drop.
    const artists = await tx`select id, handle from public.profiles where demo_note is not null and kind = 'artist' and not is_test order by handle`;
    say("open Drops per Global Records artist (after):");
    for (const a of artists) {
      const open = await tx`select title, type from public.drops
        where owner_id = ${a.id} and hidden_at is null and type <> 'line' and status = 'live' and (closes_at is null or closes_at > now())
          and not (id = any(${hide.map((d) => d.id)}::uuid[]))`;
      const planned = APPLY ? [] : made.filter((d) => d.owner.id === a.id).map((d) => ({ title: d.title, type: d.type }));
      const all = [...open, ...planned];
      say(`  ${all.length ? "ok " : "GAP"}  @${a.handle}: ${all.map((d) => `${d.title} (${d.type})`).join("; ") || "no open Drop"}`);
    }
    // 4. The made-real proofs still on show (the Impact story): every visible made_real Drop.
    const proofs = await tx`
      select d.type, d.title, o.handle, o.demo_note is not null as demo, o.is_guest, d.is_live_real, d.id::text like '5eed5eed%' as seeded,
             d.votes_count, (select count(*) from public.credits c where c.drop_id = d.id)::int as credits, left(d.made_real->>'text', 70) as proof
      from public.drops d join public.profiles o on o.id = d.owner_id
      where d.status = 'made_real' and d.hidden_at is null and d.type <> 'line' and not o.is_test
      order by seeded desc, d.is_live_real, d.type`;
    say(`made-real proofs visible after the change: ${proofs.length}`);
    for (const p of proofs) {
      const who = p.demo ? "REAL artist, demo concept (must never be made real)" : p.seeded ? "fictional (seed)" : p.is_guest ? "guest account, live" : p.is_live_real ? "real account, live" : "other";
      say(`  ${p.type} · ${p.title} · @${p.handle} · ${who} · ${p.votes_count} votes · ${p.credits} credits · ${p.proof ?? ""}`);
    }
    say(`retire: ${hide.length} line Drops hidden · replace: ${made.length} Drops opened${APPLY ? "" : " (dry run: nothing changed)"}`);
  });
} finally {
  await sql.end();
}
