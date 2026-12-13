// Call the shot, by mood: the details each seeded option carries (a note, tags and its feel on the
// seven traits of src/drops/types/choice/mood.ts) and the moods each choice Drop offers as chips.
// The mood matcher (POST /api/ai/mood) ranks on these; the rules fallback reads the traits.
//
// Applied last by patches.mjs, by option label (after model-v2 renamed KOSMA to ZORMAR).
// To enrich an already-seeded database in place (staging; prod only by the coordinator):
//   node scripts/seed/choice-moods.mjs --apply        (DATABASE_URL from the env, else .env.local)
//   node scripts/seed/choice-moods.mjs --dry          (prints what would change)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** traits: energy, tension, light, warmth, scale, rawness, nostalgia, each 0..1. */
const t = (energy, tension, light, warmth, scale, rawness, nostalgia) => ({ energy, tension, light, warmth, scale, rawness, nostalgia });

export const CHOICE_FACTS = {
  // CODRU reveal trailer: the first 20 seconds (drop_codru_trailer)
  "A frozen lake: eyes open under the ice": {
    note: "Moonlit ice and total silence, then a crack: two eyes open beneath the surface.",
    tags: ["silence", "ice", "night", "slow burn"], traits: t(0.15, 0.9, 0.15, 0.05, 0.45, 0.35, 0.35),
  },
  "Fog in a beech forest: wolves circle closer": {
    note: "Grey beech trunks in fog, embers drifting; the wolves close in with every heartbeat.",
    tags: ["fog", "wolves", "embers", "heartbeat"], traits: t(0.7, 0.95, 0.25, 0.2, 0.6, 0.7, 0.3),
  },
  "A frozen village hora: every mask turns at once": {
    note: "A village round dance frozen mid-step; every carved mask turns to the camera at once.",
    tags: ["folklore", "hora", "masks", "ritual"], traits: t(0.35, 0.8, 0.4, 0.35, 0.7, 0.4, 0.9),
  },
  "An empty wooden church: the bell rings by itself": {
    note: "Dust in the light of a wooden church; the bell swings alone, then a hard cut to gameplay.",
    tags: ["church", "bell", "dust", "fast cut"], traits: t(0.55, 0.7, 0.35, 0.3, 0.55, 0.45, 0.75),
  },
  "A shepherd's hut: the legend, then the teller is gone": {
    note: "One candle, a grandmother whispers the legend; the camera turns back to an empty chair.",
    tags: ["candle", "whisper", "legend", "storytelling"], traits: t(0.1, 0.65, 0.2, 0.7, 0.1, 0.55, 0.95),
  },

  // NIBIRU New Year's Eve: the song before the countdown (drop_nibiru_nye_encore)
  "ZORMAR — Sare pe piele (NYE edit)": {
    note: "ZORMAR's sunrise house single, the title fans named on Drops, cut for midnight.",
    tags: ["melodic house", "sunrise", "fan-named", "dance"], traits: t(0.8, 0.25, 0.9, 0.7, 0.75, 0.2, 0.4),
  },
  "Ceață pe Someș — 5:04 (Primul tren)": {
    note: "A Cluj indie band's slow-build song about the first train home at 5:04.",
    tags: ["indie", "synths", "slow build", "first train"], traits: t(0.45, 0.3, 0.45, 0.8, 0.35, 0.55, 0.9),
  },
  "ZETA 21 — Patru noaptea (first play)": {
    note: "ZETA 21's unreleased rap track about 4 a.m. on the tenth floor, played for the first time.",
    tags: ["rap", "premiere", "late night", "city"], traits: t(0.7, 0.55, 0.3, 0.45, 0.45, 0.8, 0.1),
  },
  "Ten seconds of silence, then the countdown": {
    note: "The music cuts; the whole room waits in the dark for ten seconds, then the countdown.",
    tags: ["silence", "ritual", "suspense", "countdown"], traits: t(0.05, 0.9, 0.2, 0.5, 0.7, 0.6, 0.35),
  },
  "The whole room sings the Cometa chant": {
    note: "No track at all: the room sings the FC Cometa terrace chant, a cappella.",
    tags: ["chant", "a cappella", "crowd", "football"], traits: t(0.95, 0.2, 0.8, 0.9, 0.9, 0.95, 0.5),
  },

  // Sever Malin's next film role (drop_actor_role)
  "A night-shift taxi driver in Bucharest": {
    note: "Neon, rain and strangers in the back seat: a drama that only happens at night.",
    tags: ["drama", "night", "city", "neon"], traits: t(0.45, 0.6, 0.2, 0.4, 0.3, 0.8, 0.3),
  },
  "A lighthouse keeper on the Black Sea": {
    note: "Alone with the sea and the storms: a quiet, wide-open slow film.",
    tags: ["solitude", "sea", "storm", "slow cinema"], traits: t(0.2, 0.45, 0.35, 0.25, 0.8, 0.45, 0.55),
  },
  "A wedding DJ who hates weddings": {
    note: "A comedy behind the decks: three days of a Romanian wedding, every cliché in the book.",
    tags: ["comedy", "wedding", "music", "satire"], traits: t(0.85, 0.25, 0.85, 0.6, 0.55, 0.55, 0.45),
  },
  "A chess hustler in a Chișinău park": {
    note: "Fast games for small money under the chestnut trees: a quiet con-man thriller.",
    tags: ["chess", "con man", "thriller", "park"], traits: t(0.45, 0.75, 0.5, 0.45, 0.2, 0.65, 0.4),
  },
  "A ferry captain in the Danube Delta": {
    note: "Reeds, slow water and the same faces every crossing: a warm, gentle road movie.",
    tags: ["delta", "river", "road movie", "slow"], traits: t(0.25, 0.15, 0.65, 0.8, 0.6, 0.45, 0.75),
  },
};

/** The mood chips per Drop, keyed by one of its option labels (Drop ids differ per database). */
const MOODS_BY_OPTION = {
  "A frozen lake: eyes open under the ice": ["tense", "eerie", "mythic", "cinematic", "raw"],
  "Ten seconds of silence, then the countdown": ["euphoric", "nostalgic", "tense", "raw", "hopeful"],
  "A night-shift taxi driver in Bucharest": ["dark", "playful", "tender", "tense", "cinematic"],
};

const squash = (s) => String(s).toLowerCase().normalize("NFC").replace(/\s+/g, " ").trim();
const FACTS = new Map(Object.entries(CHOICE_FACTS).map(([label, f]) => [squash(label), f]));
const enrich = (o) => {
  if (!o || typeof o !== "object" || typeof o.label !== "string") return o;
  const f = FACTS.get(squash(o.label));
  return f ? { ...o, ...f } : o;
};
const moodsFor = (options) => {
  for (const o of options) {
    const m = MOODS_BY_OPTION[Object.keys(MOODS_BY_OPTION).find((l) => squash(l) === squash(o?.label ?? o))];
    if (m) return m;
  }
  return null;
};

/** Seed content: enrich every choice Drop's options (and fan-added ones) and set its moods. */
export function applyChoiceMoods(c) {
  for (const d of c.drops) {
    if (d.type !== "choice" || !Array.isArray(d.config?.options)) continue;
    d.config.options = d.config.options.map(enrich);
    if (Array.isArray(d.config.fan_added_options)) d.config.fan_added_options = d.config.fan_added_options.map(enrich);
    const moods = moodsFor(d.config.options);
    if (moods) d.config.moods = moods;
  }
  return c;
}

// CLI: enrich a seeded database in place (seeded rows keep labels in config.options and the
// objects in config.option_list).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const apply = process.argv.includes("--apply");
  if (!apply && !process.argv.includes("--dry")) {
    console.log("usage: node scripts/seed/choice-moods.mjs --dry | --apply");
    process.exit(2);
  }
  const { default: postgres } = await import("postgres");
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  let url = process.env.DATABASE_URL;
  if (!url) url = fs.readFileSync(path.join(root, ".env.local"), "utf8").match(/^DATABASE_URL=(.*)$/m)?.[1]?.trim();
  if (!url) throw new Error("no DATABASE_URL");
  const sql = postgres(url, { max: 1 });
  try {
    const rows = await sql`select id, title, config from drops where type = 'choice'`;
    let changed = 0;
    for (const row of rows) {
      const config = { ...row.config };
      const labels = Array.isArray(config.options) ? config.options.map((o) => (typeof o === "string" ? o : o?.label)) : [];
      const list = Array.isArray(config.option_list) ? config.option_list : labels.map((label, i) => ({ id: `o${i + 1}`, label }));
      const enriched = list.map(enrich);
      const moods = moodsFor(list);
      const hits = enriched.filter((o, i) => o !== list[i]).length;
      if (hits === 0 && !moods) continue;
      config.option_list = enriched;
      if (Array.isArray(config.fan_added_options)) config.fan_added_options = config.fan_added_options.map(enrich);
      if (Array.isArray(config.options) && config.options.some((o) => o && typeof o === "object")) config.options = config.options.map(enrich);
      if (moods) config.moods = moods;
      changed += 1;
      console.log(`${apply ? "update" : "would update"} ${row.id} "${row.title}": ${hits} options${moods ? `, moods ${moods.join(", ")}` : ""}`);
      if (apply) await sql`update drops set config = ${sql.json(config)} where id = ${row.id}`;
    }
    console.log(`${changed} choice Drop(s) ${apply ? "updated" : "to update"}`);
  } finally {
    await sql.end();
  }
}
