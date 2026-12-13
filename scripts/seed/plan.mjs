// Builds the whole seed in memory from seed/content.json: accounts, generated fans, Drops,
// entries, comments, follows, likes, shares, votes, credits and the demo fan's notifications.
// Pure and deterministic for a given (content, now, random seed): no database access here.
import crypto from "node:crypto";

const H = 3600e3;
const DAY = 24 * H;

// ---------------------------------------------------------------------------------------------
// ids, randomness, text helpers
// ---------------------------------------------------------------------------------------------

/** Every seeded row id starts with this, so a reseed can find (and only touch) its own rows. */
export const SEED_PREFIX = "5eed5eed-";

export function seedUuid(key) {
  const h = crypto.createHash("sha1").update(`drops-seed:${key}`).digest("hex");
  return `5eed5eed-${h.slice(0, 4)}-4${h.slice(5, 8)}-8${h.slice(9, 12)}-${h.slice(12, 24)}`;
}

function mulberry32(a) {
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRng(seed) {
  const r = mulberry32(seed);
  const api = {
    next: r,
    int: (min, max) => min + Math.floor(r() * (max - min + 1)),
    pick: (arr) => arr[Math.floor(r() * arr.length)],
    chance: (p) => r() < p,
    uniform: (a, b) => a + r() * (b - a),
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    },
    /** items: array; weight(item) >= 0 */
    weighted(items, weight) {
      let total = 0;
      const ws = items.map((it) => {
        const w = Math.max(0, weight(it));
        total += w;
        return w;
      });
      if (total <= 0) return undefined;
      let x = r() * total;
      for (let i = 0; i < items.length; i++) {
        x -= ws[i];
        if (x < 0) return items[i];
      }
      return items[items.length - 1];
    },
  };
  return api;
}

const DIACRITICS = { ș: "s", ş: "s", ț: "t", ţ: "t", ă: "a", â: "a", î: "i", ö: "o", ü: "u", ç: "c", ğ: "g", ı: "i" };
export function slug(text) {
  return text
    .toLowerCase()
    .replace(/[șşțţăâîöüçğı]/g, (ch) => DIACRITICS[ch])
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** content handles use dots; the schema allows [a-z0-9_-] only. */
export function toHandle(raw) {
  return slug(raw).replace(/\./g, "_").replace(/[^a-z0-9_-]/g, "").slice(0, 24);
}

const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{2,23}$/;

// Names that the pools could produce and that belong to well-known people: re-rolled.
const REAL_PEOPLE = new Set([
  "sebastian stan", "alexandra stan", "elena gheorghe", "andreea marin", "cristina neagu",
  "alexandra dinu", "adrian ilie", "ionuț radu", "răzvan marin", "cosmin matei", "sorin matei",
  "paul stănescu", "mihai constantin", "ștefan radu", "adrian popa", "mihai popa", "gabriel matei",
  "florin popescu", "ion ceban", "igor grosu", "andrei radu", "mihai neagu", "elena udrea",
  "emma thompson", "jack smith", "charlie brown", "sophie turner", "noah taylor", "ella hughes",
  "harry brown", "olivia williams", "caleb williams", "jordan davis", "pablo lópez", "hugo sánchez",
  "javier fernández", "adrián lópez", "sergio garcía", "javier martínez", "daniel garcía",
  "andrea rossi", "matteo ricci", "max weber", "max müller", "jonas hofmann", "thiago silva",
  "gabriel silva", "lucas silva", "burak yılmaz", "ádám nagy", "martin petrov", "georgi ivanov",
  "dimitar ivanov", "ariel cohen", "oliver turner", "jack wilson", "george brown", "jack jones",
]);

// ---------------------------------------------------------------------------------------------
// time helpers (local hour and weekday per time zone, cached per hour)
// ---------------------------------------------------------------------------------------------
const tzFormatters = new Map();
const localCache = new Map();
const WEEKDAYS = { Mon: "Mon", Tue: "Tue", Wed: "Wed", Thu: "Thu", Fri: "Fri", Sat: "Sat", Sun: "Sun" };
function localParts(tz, ms) {
  const hourStart = Math.floor(ms / H) * H;
  const key = `${tz}|${hourStart}`;
  let v = localCache.get(key);
  if (v) return v;
  let f = tzFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23", weekday: "short" });
    tzFormatters.set(tz, f);
  }
  const parts = f.formatToParts(new Date(hourStart));
  const hour = Number(parts.find((p) => p.type === "hour").value) % 24;
  const weekday = WEEKDAYS[parts.find((p) => p.type === "weekday").value];
  v = { hour, weekday };
  localCache.set(key, v);
  return v;
}

function hourWeight(table, hour) {
  for (const [range, w] of Object.entries(table)) {
    const [a, b] = range.split("-").map(Number);
    if (hour >= a && hour <= b) return w;
  }
  return 1;
}

// ---------------------------------------------------------------------------------------------
// the plan
// ---------------------------------------------------------------------------------------------

/**
 * @param content  seed/content.json after patches
 * @param opts { now: ms, minCloseAt: ms, enabledTypes: Set<string>|null, randomSeed: number,
 *               reservedHandles: Set<string> }
 */
export function buildPlan(content, opts) {
  const rng = makeRng(opts.randomSeed);
  const now = opts.now;
  const fg = content.fan_generator;
  const vp = content.vote_plan;
  const log = [];

  // --- cities and segments ------------------------------------------------------------------
  const cityInfo = new Map(fg.cities.map((c) => [c.city, c]));
  const segmentOf = new Map();
  for (const [seg, cities] of Object.entries(fg.segments)) for (const c of cities) segmentOf.set(c, seg);

  // --- hand-written accounts ----------------------------------------------------------------
  const usedHandles = new Set(opts.reservedHandles ?? []);
  const handleMap = new Map(); // content handle -> db handle (for @mentions)
  const accounts = new Map(); // local id -> account row
  const demoIds = new Set(["acc_ioana_m", "acc_beachplease", "acc_drops"]);

  const roomOwner = {
    id: "acc_drops", handle: "drops", display_name: "Drops", kind: "brand",
    bio: "The Drops team. We open the HACKSTAGE Room Drop: everything in it is real people, live.",
    city: "Bucharest", country_code: "RO", lat: 44.4268, lng: 26.1025, verified: false,
    demo_note: null, official_links: {}, avatar: { seed: "drops", palette: ["#111111", "#F7F5F0", "#FF3D7F"] },
    accent_color: "#111111", interests: ["music", "festivals", "creators"], consent_insights: true,
    is_test: false, joined_days_ago: 30,
  };

  for (const a of [...content.accounts, roomOwner]) {
    let handle = toHandle(a.handle);
    if (!HANDLE_RE.test(handle)) throw new Error(`Bad handle after mapping: ${a.handle}`);
    if (usedHandles.has(handle)) {
      log.push(`handle @${handle} is taken by a non-seed account; using @${handle}_seed`);
      handle = `${handle}_seed`.slice(0, 24);
    }
    usedHandles.add(handle);
    handleMap.set(a.handle, handle);
    const links = Array.isArray(a.official_links)
      ? a.official_links
      : Object.entries(a.official_links ?? {}).map(([k, url]) => ({
          label: { website: "Website", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook", spotify: "Spotify", x: "X", links: "Links", global_records_page: "Global Records" }[k] ?? k[0].toUpperCase() + k.slice(1),
          url,
        }));
    accounts.set(a.id, {
      local: a.id,
      id: seedUuid(`account:${a.id}`),
      handle,
      display_name: a.display_name,
      kind: a.kind,
      bio: (a.bio ?? "").slice(0, 300),
      avatar: a.avatar ?? { seed: handle },
      accent_color: a.accent_color ?? null,
      city: a.city ?? null,
      country_code: a.country_code ?? null,
      lat: a.lat ?? null,
      lng: a.lng ?? null,
      verified: false,
      demo_note: a.demo_note ?? null,
      official_links: links,
      consent_insights: a.consent_insights !== false,
      is_test: false,
      interests: a.interests ?? [],
      plannedCreated: now - (a.joined_days_ago ?? 60) * DAY,
      demo: demoIds.has(a.id),
      hero: a.kind === "fan",
      segment: segmentOf.get(a.city) ?? "RO",
      tz: cityInfo.get(a.city)?.tz ?? "Europe/Bucharest",
      firstActivity: Infinity,
    });
  }

  const mention = (text) =>
    typeof text === "string"
      ? text.replace(/@([a-z0-9._-]+[a-z0-9])/gi, (m, h) => (handleMap.has(h) ? `@${handleMap.get(h)}` : m))
      : text;

  // --- generated fans -----------------------------------------------------------------------
  const fans = [];
  const totalFans = fg.count_visible + fg.count_voter_only;
  const pools = fg.name_pools;
  const cityList = fg.cities;
  const names = new Set();
  const lastPool = (pool, g) => pool.last ?? (g === "f" ? pool.last_f : pool.last_m);
  const city3 = (c) => slug(c).replace(/[^a-z]/g, "").slice(0, 3);
  const jitter = (c) => {
    const km = c.jitter_km ?? 3;
    const r = km * Math.sqrt(rng.next());
    const t = rng.next() * 2 * Math.PI;
    return {
      lat: +(c.lat + (r / 111) * Math.cos(t)).toFixed(4),
      lng: +(c.lng + (r / (111 * Math.cos((c.lat * Math.PI) / 180))) * Math.sin(t)).toFixed(4),
    };
  };
  const bios = fg.bio_templates;
  const fill = (tpl, city) =>
    tpl.replace(/\{(\w+)\}/g, (_, k) => {
      if (k === "city") return city;
      const arr = bios.fill[k];
      return arr ? String(rng.pick(arr)) : "";
    });
  const allInterests = [...fg.interests_pool.genres, ...fg.interests_pool.other];
  const accents = ["#FF3D7F", "#FFD23F", "#3D5AFE", "#22C55E", "#FF6B3D", "#7A5CFF", "#00B8A9", "#F4A261", "#E76F51", "#2A9D8F"];

  for (let i = 0; i < totalFans; i++) {
    const visible = i < fg.count_visible;
    const c = rng.weighted(cityList, (x) => x.weight);
    const origin = rng.weighted(Object.keys(c.name_mix), (k) => c.name_mix[k]);
    const pool = pools[origin] ?? pools.RO;
    let first, last, g, full;
    for (let tries = 0; tries < 50; tries++) {
      g = rng.chance(fg.gender_mix.f) ? "f" : "m";
      first = rng.pick(pool[g]);
      last = rng.pick(lastPool(pool, g));
      full = `${first} ${last}`;
      if (!REAL_PEOPLE.has(full.toLowerCase())) break;
    }
    names.add(full);
    const f = slug(first).replace(/[^a-z0-9-]/g, "");
    const l = slug(last).replace(/[^a-z0-9-]/g, "");
    const nn = () => String(rng.int(10, 99));
    const pattern = rng.pick(fg.handle_patterns);
    let handle = pattern
      .replace("{first}", f)
      .replace("{last_initial}", l[0])
      .replace("{last}", l)
      .replace("{city3}", city3(c.city))
      .replace(/\{nn\}/g, nn())
      .replace(/\./g, "_")
      .slice(0, 22);
    if (handle.length < 3) handle = `${handle}${nn()}`;
    while (usedHandles.has(handle) || !HANDLE_RE.test(handle)) handle = `${handle.slice(0, 20)}${nn()}`;
    usedHandles.add(handle);

    const seg = segmentOf.get(c.city);
    const roName = origin === "RO" || origin === "MD";
    let bio = "";
    let interests = [];
    if (visible) {
      const lang = roName && rng.chance(0.75) ? "ro" : "en";
      bio = fill(rng.pick(bios[lang]), c.city).slice(0, 300);
      const n = rng.int(fg.interests_pool.per_fan.min, fg.interests_pool.per_fan.max);
      interests = rng.shuffle([...allInterests]).slice(0, n);
    }
    // joined: 25% in the last 14 days, the rest spread to 120 days (more recent more likely)
    const daysAgo = rng.chance(0.25) ? rng.uniform(1, 14) : 14 + (120 - 14) * Math.pow(rng.next(), 1.3);
    const { lat, lng } = jitter(c);
    fans.push({
      local: `fan_${String(i + 1).padStart(5, "0")}`,
      id: seedUuid(`fan:${i + 1}`),
      handle,
      display_name: full,
      kind: "fan",
      bio,
      avatar: visible ? { seed: handle } : { seed: handle, lurker: true },
      accent_color: visible ? rng.pick(accents) : null,
      city: c.city,
      country_code: c.country_code,
      lat,
      lng,
      verified: false,
      demo_note: null,
      official_links: [],
      consent_insights: rng.chance(fg.consent_rate),
      is_test: false,
      interests,
      plannedCreated: now - daysAgo * DAY,
      visible,
      segment: seg,
      tz: c.tz,
      firstActivity: Infinity,
      joinedVia: null,
    });
  }
  const fansByCity = new Map();
  for (const f of fans) {
    if (!fansByCity.has(f.city)) fansByCity.set(f.city, []);
    fansByCity.get(f.city).push(f);
  }

  // --- Drops --------------------------------------------------------------------------------
  const drops = new Map();
  const skippedDrops = [];
  for (const d of content.drops) {
    if (opts.enabledTypes && !opts.enabledTypes.has(d.type)) {
      skippedDrops.push(`${d.id} (${d.type})`);
      continue;
    }
    const t = d.timing;
    let openedAt;
    let closesAt;
    if (d.status === "live") {
      openedAt = now - t.opened_hours_ago * H;
      closesAt = Math.max(now + t.closes_in_hours * H, opts.minCloseAt);
    } else {
      openedAt = Date.parse(t.opened_at);
      closesAt = Date.parse(t.closes_at);
    }
    drops.set(d.id, {
      local: d.id,
      id: seedUuid(`drop:${d.id}`),
      src: d,
      owner: accounts.get(d.owner),
      openedAt,
      closesAt,
      voteEnd: d.status === "live" ? now : closesAt,
      entries: [],
    });
  }

  // --- entries ------------------------------------------------------------------------------
  const entries = new Map();
  for (const e of content.entries) {
    const drop = drops.get(e.drop);
    if (!drop) continue;
    const author = accounts.get(e.author);
    if (!author) throw new Error(`Unknown author ${e.author} on ${e.id}`);
    const row = {
      local: e.id,
      id: seedUuid(`entry:${e.id}`),
      drop,
      author,
      parentLocal: e.parent,
      at: drop.openedAt + e.at_hours_after_open * H,
      src: e,
    };
    if (drop.src.status === "live" && row.at > now) throw new Error(`${e.id} is posted after now`);
    entries.set(e.id, row);
    drop.entries.push(row);
  }
  for (const e of entries.values()) {
    e.parent = e.parentLocal ? entries.get(e.parentLocal) : null;
    if (e.parentLocal && !e.parent) throw new Error(`${e.local}: parent ${e.parentLocal} missing`);
  }
  for (const e of entries.values()) {
    let gen = 0;
    let r = e;
    while (r.parent) {
      r = r.parent;
      gen++;
    }
    e.root = r;
    e.generation = gen;
    if (e.src.root !== r.local || e.src.generation !== gen) {
      throw new Error(`${e.local}: root/generation ${e.src.root}/${e.src.generation} != computed ${r.local}/${gen}`);
    }
    if (e.parent && e.parent.at >= e.at) throw new Error(`${e.local} is posted before its parent`);
  }

  // payloads/configs: drop _check, map local ids to UUIDs (and keep the handle alongside)
  const mapRefs = (value) => {
    // A Drop named by its local id (merch design_entry_sources) becomes its UUID.
    if (typeof value === "string" && /^drop_[a-z0-9_]+$/.test(value) && drops.has(value)) return drops.get(value).id;
    if (Array.isArray(value)) return value.map(mapRefs);
    if (value && typeof value === "object") {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if (k === "_check") continue;
        if (typeof v === "string" && /^acc_[a-z0-9_]+$/.test(v) && accounts.has(v)) {
          out[k] = accounts.get(v).id;
          out[`${k}_handle`] = accounts.get(v).handle;
        } else if (typeof v === "string" && /^e_[a-z0-9_]+$/.test(v) && entries.has(v)) {
          out[k] = entries.get(v).id;
        } else out[k] = mapRefs(v);
      }
      return out;
    }
    return mention(value);
  };

  for (const d of drops.values()) {
    const config = mapRefs(d.src.config);
    if (d.src.type === "choice" && Array.isArray(d.src.config.options)) {
      // The registered `choice` type reads options as strings; the structured list stays alongside.
      const structured = [...d.src.config.options, ...(d.src.config.fan_added_options ?? [])];
      config.option_list = mapRefs(structured);
      config.options = structured.map((o) => o.label);
      config.subject = d.src.config.subject ?? "the last song of 2026";
      config.allow_custom = (d.src.config.fans_may_add ?? 0) > 0;
    }
    if (d.src.timing.pick_due_at) config.pick_due_at = d.src.timing.pick_due_at;
    if (d.src.timing.opened_note) config.opened_note = d.src.timing.opened_note;
    const rules = { ...d.src.rules };
    if (rules.commission_pct == null) delete rules.commission_pct;
    d.config = config;
    d.rules = mapRefs(rules);
    d.cover = { ...mapRefs(d.src.cover ?? {}), demo_data: true };
    d.title = mention(d.src.title);
    d.brief = mention(d.src.brief);
  }
  for (const e of entries.values()) {
    const payload = mapRefs(e.src.payload);
    if (e.drop.src.type === "choice" && payload.option_label && !payload.option) {
      payload.option = payload.option_label;
      if (typeof payload.why === "string") payload.why = payload.why.slice(0, 140);
    }
    e.payload = payload;
    e.caption = e.src.caption ? mention(e.src.caption).slice(0, 280) : null;
  }

  const touch = (acct, t) => {
    if (acct && t < acct.firstActivity) acct.firstActivity = t;
  };
  for (const d of drops.values()) touch(d.owner, d.openedAt);
  for (const e of entries.values()) touch(e.author, e.at);

  // --- votes --------------------------------------------------------------------------------
  const votes = [];
  const segOrder = ["RO", "MD", "diaspora", "global"];
  const remixesByRoot = new Map();
  for (const e of entries.values()) {
    if (e.generation >= 1) {
      if (!remixesByRoot.has(e.root.local)) remixesByRoot.set(e.root.local, []);
      remixesByRoot.get(e.root.local).push(e.at);
    }
  }
  const curveDefault = vp.time_curve_default;
  const dowW = vp.day_of_week;
  const hodW = vp.hour_of_day_local;

  // drop-specific time shapes (vote_plan.drops.*.time_curve, written as prose in the content)
  const entryBoosts = {
    e_nv_5: [{ from: 12, to: 36, x: 2.2 }],
    e_hm_5: [{ from: 20, to: 68, x: 2.0 }],
    e_ct_3: [{ fromEnd: 168, x: 2.6 }],
  };
  const earlyRules = {
    drop_cometa_chant: { hours: 2, frac: 0.41, city: "Bucharest", cityShare: 0.8 },
    drop_kosma_title: { hours: 24, frac: 0.05 },
    drop_irina_title: { hours: 12, frac: 0.35, segment: "MD" },
  };
  const kosmaFriday = Date.parse("2026-11-13T16:00:00Z"); // Friday 18:00 Bucharest after the Tuesday opening

  const binCache = new Map();
  function sampleTime(drop, entry, tz, from, to) {
    from = Math.max(from, entry.at + 60e3);
    to = Math.min(to, drop.voteEnd - 60e3);
    if (to <= from) return from;
    const key = `${entry.local}|${tz}|${from}|${to}`;
    let bins = binCache.get(key);
    if (!bins) {
      const starts = [];
      const cum = [];
      let total = 0;
      const chain = remixesByRoot.get(entry.root.local) ?? [];
      for (let t = from; t < to; t += H) {
        const mid = Math.min(t + H / 2, to);
        const sinceOpen = (mid - drop.openedAt) / H;
        let w = 1;
        if (sinceOpen < 6) w *= curveDefault.first_6h;
        else if (drop.src.status !== "live" && drop.closesAt - mid < DAY) w *= curveDefault.last_24h;
        else w *= curveDefault.middle;
        const lp = localParts(tz, mid);
        w *= hourWeight(hodW, lp.hour) * (dowW[lp.weekday] ?? 1);
        for (const r of chain) if (mid >= r && mid < r + 48 * H) {
          w *= 1.6;
          break;
        }
        for (const b of entryBoosts[entry.local] ?? []) {
          if (b.fromEnd != null ? drop.closesAt - mid <= b.fromEnd * H : sinceOpen >= b.from && sinceOpen < b.to) w *= b.x;
        }
        if (drop.local === "drop_kosma_title") {
          if (mid < kosmaFriday) w *= 0.35;
          else if (["Fri", "Sat", "Sun"].includes(localParts("Europe/Bucharest", mid).weekday)) w *= 2.5;
        }
        total += w;
        starts.push(t);
        cum.push(total);
      }
      bins = { starts, cum, total, to };
      binCache.set(key, bins);
    }
    const x = rng.next() * bins.total;
    let lo = 0;
    let hi = bins.cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bins.cum[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    const start = bins.starts[lo];
    const end = Math.min(start + H, bins.to);
    return Math.floor(start + rng.next() * (end - start));
  }

  const joinerTaken = new Set(); // fans reserved as share sign-ups (they vote on one Drop only)
  const votedSomewhere = new Set();
  const heroPool = [...accounts.values()].filter((a) => a.hero && !a.demo);
  const shareSignups = []; // {fan, entry}

  const dropModel = (drop) => {
    const plan = vp.drops[drop.local];
    if (!plan) return null;
    const shares = plan.entry_shares;
    const skews = plan.skews ?? [];
    const dropEntries = drop.entries.filter((e) => shares[e.local] != null);
    const entryWeight = (e, seg, city) => {
      let w = shares[e.local];
      for (const s of skews) {
        const targets = s.entries ?? [s.entry];
        if (!targets.includes(e.local)) continue;
        const m = s.match;
        const cities = m.city == null ? null : Array.isArray(m.city) ? m.city : [m.city];
        if ((m.segment && m.segment === seg) || (cities && cities.includes(city))) w *= s.x;
      }
      return w;
    };
    return { plan, mix: plan.segment_mix ?? vp.default_segment_mix, boosts: plan.city_boost ?? {}, dropEntries, entryWeight };
  };

  // Share sign-ups are reserved before any vote: new fans whose first and only Drop is this one,
  // placed in the cities where the shared entry is voted (segment mix × city weight × its skews).
  const reservedJoiners = new Map(); // drop local -> [{fan, entry}]
  for (const drop of drops.values()) {
    const m = dropModel(drop);
    if (!m) continue;
    const list = [];
    for (const [entryLocal, count] of Object.entries(m.plan.share_signups ?? {})) {
      const entry = entries.get(entryLocal);
      if (!entry) continue;
      for (let k = 0; k < count; k++) {
        const seg = rng.weighted(segOrder, (x) => m.mix[x] ?? 0);
        const cities = fg.segments[seg].filter((c) => cityInfo.has(c));
        const pOf = (city) => {
          const total = m.dropEntries.reduce((s2, e) => s2 + m.entryWeight(e, seg, city), 0);
          return total ? m.entryWeight(entry, seg, city) / total : 0;
        };
        const city = rng.weighted(cities, (x) => cityInfo.get(x).weight * (m.boosts[x] ?? 1) * pOf(x));
        const candidates = (fansByCity.get(city) ?? []).filter((f) => !joinerTaken.has(f.id));
        if (!candidates.length) {
          log.push(`${entryLocal}: no free fan in ${city} for a share sign-up`);
          continue;
        }
        const fan = rng.pick(candidates);
        joinerTaken.add(fan.id);
        list.push({ fan, entry, seg });
      }
    }
    reservedJoiners.set(drop.local, list);
  }

  for (const drop of drops.values()) {
    const model = dropModel(drop);
    if (!model) continue;
    const { plan, mix, boosts, dropEntries, entryWeight } = model;
    if (dropEntries.length !== drop.entries.length) {
      log.push(`${drop.local}: entries without a vote share get none: ${drop.entries.filter((e) => plan.entry_shares[e.local] == null).map((e) => e.local).join(", ")}`);
    }

    // 1. split votes by segment, then city (weight × boost)
    const groups = []; // {seg, city, picks: entry[]}
    let assigned = 0;
    segOrder.forEach((seg, i) => {
      const n = i === segOrder.length - 1 ? plan.votes - assigned : Math.round(plan.votes * (mix[seg] ?? 0));
      assigned += n;
      const cities = fg.segments[seg].filter((c) => cityInfo.has(c));
      const counts = new Map();
      for (let k = 0; k < n; k++) {
        const c = rng.weighted(cities, (x) => cityInfo.get(x).weight * (boosts[x] ?? 1));
        counts.set(c, (counts.get(c) ?? 0) + 1);
      }
      for (const [city, cnt] of counts) {
        const picks = [];
        for (let k = 0; k < cnt; k++) picks.push(rng.weighted(dropEntries, (e) => entryWeight(e, seg, city)));
        groups.push({ seg, city, picks });
      }
    });

    // 2. share sign-ups: their first vote is the shared entry, through the share
    const voterVotes = []; // {voter, seg, entries: [entry], joinerOf?: entry}
    for (const { fan, entry, seg } of reservedJoiners.get(drop.local) ?? []) {
      const home = groups.find((g) => g.city === fan.city && g.picks.includes(entry));
      const g = home ?? groups.find((x) => x.seg === seg && x.picks.includes(entry)) ?? groups.find((x) => x.picks.includes(entry));
      const extra = [];
      if (g) {
        g.picks.splice(g.picks.indexOf(entry), 1);
        const extraN = home ? rng.weighted([0, 1, 2], (x) => [0.4, 0.3, 0.3][x]) : 0;
        for (let j = 0; j < extraN; j++) {
          const idx = g.picks.findIndex((p) => p !== entry && !extra.includes(p));
          if (idx >= 0) extra.push(g.picks.splice(idx, 1)[0]);
        }
      }
      voterVotes.push({ voter: fan, seg, entries: [entry, ...extra], joinerOf: entry });
      shareSignups.push({ fan, entry });
    }

    // 3. pack the remaining picks into voters of each city (≤ 3 per voter, ≤ 1 per entry)
    const authorsHere = new Set(drop.entries.map((e) => e.author.id));
    const usedHere = new Set();
    for (const g of groups) {
      if (!g.picks.length) continue;
      const counts = new Map();
      for (const p of g.picks) counts.set(p, (counts.get(p) ?? 0) + 1);
      const maxCount = Math.max(...counts.values());
      let pool = (fansByCity.get(g.city) ?? []).filter((f) => !joinerTaken.has(f.id) && !usedHere.has(f.id));
      if (drop.src.status !== "live") {
        pool = pool.concat(heroPool.filter((h) => h.city === g.city && !authorsHere.has(h.id) && !usedHere.has(h.id)));
      }
      rng.shuffle(pool);
      let want = Math.max(Math.ceil(g.picks.length / 2.3), maxCount);
      if (want > pool.length) {
        // small city: borrow fans from the same segment (their profile city is used for the vote)
        const extra = fans.filter((f) => f.segment === g.seg && f.city !== g.city && !joinerTaken.has(f.id) && !usedHere.has(f.id));
        rng.shuffle(extra);
        pool = pool.concat(extra.slice(0, want - pool.length));
      }
      want = Math.min(want, pool.length);
      const voters = pool.slice(0, Math.max(want, Math.ceil(g.picks.length / 3))).map((v) => ({ voter: v, seg: g.seg, entries: [], key: rng.next() }));
      const order = [...counts.entries()].sort((a, b) => b[1] - a[1]);
      for (const [entry, cnt] of order) {
        voters.sort((a, b) => a.entries.length - b.entries.length || a.key - b.key);
        let placed = 0;
        for (const v of voters) {
          if (placed >= cnt) break;
          if (v.entries.length >= 3 || v.entries.includes(entry)) continue;
          v.entries.push(entry);
          placed++;
        }
        if (placed < cnt) log.push(`${drop.local}/${g.city}: ${cnt - placed} votes for ${entry.local} could not be placed`);
        for (const v of voters) v.key = rng.next();
      }
      for (const v of voters) if (v.entries.length) {
        voterVotes.push(v);
        votedSomewhere.add(v.voter.id);
        usedHere.add(v.voter.id);
      }
    }

    // 4. times, early-window rules, refs
    const rule = earlyRules[drop.local];
    const dropVotes = [];
    for (const vv of voterVotes) {
      for (const entry of vv.entries) {
        dropVotes.push({ drop, entry, voter: vv.voter, seg: vv.seg, joiner: vv.joinerOf === entry, joinerVV: vv.joinerOf ? vv : null, at: 0, ref: null });
      }
    }
    if (rule) {
      const inScope = dropVotes.filter((v) => !rule.segment || v.seg === rule.segment);
      const eligible = inScope.filter((v) => v.entry.at < drop.openedAt + rule.hours * H && !v.joinerVV);
      const target = Math.round(rule.frac * inScope.length);
      let chosen;
      if (rule.city) {
        const inCity = rng.shuffle(eligible.filter((v) => v.voter.city === rule.city));
        const outCity = rng.shuffle(eligible.filter((v) => v.voter.city !== rule.city));
        const nCity = Math.min(inCity.length, Math.round(target * rule.cityShare));
        chosen = inCity.slice(0, nCity).concat(outCity.slice(0, target - nCity));
      } else chosen = rng.shuffle([...eligible]).slice(0, target);
      if (chosen.length < target) log.push(`${drop.local}: early window got ${chosen.length} of ${target} votes`);
      const early = new Set(chosen);
      for (const v of dropVotes) {
        if (early.has(v)) {
          const a = Math.max(drop.openedAt, v.entry.at) + 60e3;
          const b = drop.openedAt + rule.hours * H - 60e3;
          v.at = Math.floor(a + rng.next() * Math.max(0, b - a));
        } else if (!rule.segment || v.seg === rule.segment) {
          v.at = sampleTime(drop, v.entry, v.voter.tz, drop.openedAt + rule.hours * H, drop.voteEnd);
        } else v.at = sampleTime(drop, v.entry, v.voter.tz, drop.openedAt, drop.voteEnd);
      }
    } else {
      for (const v of dropVotes) v.at = sampleTime(drop, v.entry, v.voter.tz, drop.openedAt, drop.voteEnd);
    }
    // a share sign-up's other votes come after their first one
    for (const v of dropVotes) {
      if (v.joinerVV && !v.joiner) {
        const first = dropVotes.find((x) => x.joinerVV === v.joinerVV && x.joiner);
        if (v.at <= first.at) v.at = Math.min(first.at + Math.floor(rng.uniform(2, 90) * 60e3), drop.voteEnd - 30e3);
        if (v.at <= first.at) v.at = first.at + 1000;
      }
    }
    votes.push(...dropVotes);
  }

  // refs: the share-driven fraction of each entry's votes
  const votesByEntry = new Map();
  for (const v of votes) {
    if (!votesByEntry.has(v.entry)) votesByEntry.set(v.entry, []);
    votesByEntry.get(v.entry).push(v);
  }
  for (const [entry, list] of votesByEntry) {
    const plan = vp.drops[entry.drop.local];
    const f = plan.share_refs?.[entry.local] ?? vp.share_defaults.via_share_fraction;
    const joiners = list.filter((v) => v.joiner);
    for (const v of joiners) v.ref = entry;
    const want = Math.max(Math.round(f * list.length), joiners.length);
    const rest = rng.shuffle(list.filter((v) => !v.joiner));
    for (const v of rest.slice(0, want - joiners.length)) v.ref = entry;
  }

  // shares: the author's own share at posting, then share_rows (or a default) spread like votes
  const sharesOut = [];
  const channelMap = { story: "web_share", chat: "web_share", short_video: "download", link: "link" };
  const sharesByEntry = new Map();
  for (const drop of drops.values()) {
    const plan = vp.drops[drop.local] ?? {};
    for (const entry of drop.entries) {
      const list = votesByEntry.get(entry) ?? [];
      const refs = list.filter((v) => v.ref).length;
      const explicit = plan.share_rows?.[entry.local];
      const n = explicit ?? Math.max(plan.share_rows?.others_each ?? 1, Math.round(refs / 8));
      const rows = [];
      for (let k = 0; k < n; k++) {
        const at = k === 0 ? entry.at : sampleTime(drop, entry, "Europe/Bucharest", entry.at, drop.voteEnd);
        const earlier = list.filter((v) => v.at < at && v.voter.visible !== false);
        const user = k === 0 || !earlier.length ? entry.author : rng.pick(earlier).voter;
        rows.push({
          id: seedUuid(`share:${entry.local}:${k}`),
          user,
          drop,
          entry,
          kind: "entry_clip",
          channel: channelMap[rng.weighted(Object.keys(vp.share_defaults.share_channels), (c) => vp.share_defaults.share_channels[c])] ?? "link",
          ref_code: seedUuid(`ref:${entry.local}:${k}`).replace(/-/g, "").slice(8, 20),
          at,
        });
      }
      rows.sort((a, b) => a.at - b.at);
      sharesByEntry.set(entry, rows);
      sharesOut.push(...rows);
    }
  }
  // every ref vote comes after a share of that entry (the author's share is at posting time)
  // sign-ups: created within 6 h after the share they came through, before their first vote
  for (const { fan, entry } of shareSignups) {
    const first = votes.find((v) => v.voter === fan && v.joiner);
    const rows = sharesByEntry.get(entry);
    const before = rows.filter((s) => s.at <= first.at - 3 * 60e3);
    const share = before.length ? before[before.length - 1] : rows[0];
    const span = Math.max(60e3, Math.min(6 * H, first.at - share.at - 60e3));
    fan.joinedVia = `share:${share.id}`;
    fan.created = Math.min(first.at - 30e3, share.at + 60e3 + Math.floor(rng.next() * span));
    fan.firstActivity = first.at;
  }

  for (const v of votes) touch(v.voter, v.at);

  // --- comments -----------------------------------------------------------------------------
  const commentsOut = [];
  const visibleByCity = new Map();
  for (const f of fans) {
    if (!f.visible || !f.consent_insights || joinerTaken.has(f.id)) continue;
    if (!visibleByCity.has(f.city)) visibleByCity.set(f.city, []);
    visibleByCity.get(f.city).push(f);
  }
  for (const c of content.comments) {
    const isDrop = c.target.startsWith("drop_");
    const target = isDrop ? drops.get(c.target) : entries.get(c.target);
    if (!target) continue;
    const drop = isDrop ? target : target.drop;
    let author;
    if (c.author) author = accounts.get(c.author);
    else {
      const city = c.author_gen.city;
      const seg = segmentOf.get(city);
      const pool = visibleByCity.get(city) ?? fans.filter((f) => f.visible && f.segment === seg && !joinerTaken.has(f.id));
      author = rng.pick(pool);
    }
    const at = drop.openedAt + c.at_hours_after_open * H;
    if (at > now) throw new Error(`${c.id} is in the future`);
    touch(author, at);
    commentsOut.push({
      local: c.id,
      id: seedUuid(`comment:${c.id}`),
      target_kind: isDrop ? "drop" : "entry",
      target,
      drop,
      author,
      body: mention(c.body).slice(0, 500),
      at,
    });
  }

  // --- created_at for everyone: never after their first activity --------------------------
  for (const a of accounts.values()) {
    a.created = Math.min(a.plannedCreated, a.firstActivity - DAY);
  }
  for (const f of fans) {
    if (f.created != null) continue;
    f.created = Math.min(f.plannedCreated, f.firstActivity - rng.uniform(2, 96) * H);
  }

  // --- follows ------------------------------------------------------------------------------
  const follows = new Map(); // key -> {follower, followee, at}
  const addFollow = (follower, followee) => {
    if (!follower || !followee || follower === followee) return;
    const key = `${follower.id}|${followee.id}`;
    if (follows.has(key)) return;
    const from = Math.max(follower.created, followee.created);
    const at = Math.floor(from + rng.next() * Math.max(H, now - from - H));
    follows.set(key, { follower, followee, at: Math.min(at, now - 60e3) });
  };
  const fr = fg.follow_rules;
  const artistW = fr.artist_follow_weights_by_segment;
  const heroes = [...accounts.values()].filter((a) => a.hero);
  const acc = (id) => accounts.get(id);
  const interestFollows = [
    ["football", ["acc_cometa"]], ["gaming", ["acc_pixelbivol", "acc_boba"]], ["film", ["acc_pescarus"]],
    ["series", ["acc_pescarus"]], ["stand-up", ["acc_anamaria"]], ["streetwear", ["acc_vartej"]], ["podcasts", ["acc_cafea"]],
  ];
  const followArtists = (fan, n) => {
    const w = artistW[fan.segment] ?? artistW.RO;
    const ids = Object.keys(w);
    const chosen = new Set();
    for (let k = 0; k < n && chosen.size < ids.length; k++) {
      const id = rng.weighted(ids.filter((x) => !chosen.has(x)), (x) => w[x]);
      if (!id) break;
      chosen.add(id);
      addFollow(fan, acc(id));
    }
  };
  for (const f of fans) {
    if (f.visible) {
      const target = rng.int(fr.visible_fans_follow.min, fr.visible_fans_follow.max);
      if (rng.chance(0.7)) addFollow(f, acc("acc_beachplease"));
      if (rng.chance(0.55)) addFollow(f, acc("acc_nibiru"));
      for (const [interest, ids] of interestFollows) if (f.interests.includes(interest)) for (const id of ids) addFollow(f, acc(id));
      const heroN = rng.int(0, 3);
      for (let k = 0; k < heroN; k++) addFollow(f, rng.pick(heroes));
      followArtists(f, Math.max(1, target - heroN - 2));
    } else if (!joinerTaken.has(f.id) || rng.chance(0.5)) {
      followArtists(f, rng.int(1, 3));
    }
  }
  for (const h of heroes) {
    followArtists(h, rng.int(4, 9));
    addFollow(h, acc("acc_beachplease"));
    const n = rng.int(3, 8);
    for (let k = 0; k < n; k++) addFollow(h, rng.pick(heroes));
  }
  // the Drops team account follows the hero fans it features
  for (const h of heroes) if (rng.chance(0.3)) addFollow(acc("acc_drops"), h);

  // --- likes --------------------------------------------------------------------------------
  const likes = new Map();
  const addLike = (user, kind, target, at) => {
    const key = `${user.id}|${kind}|${target.id}`;
    if (!likes.has(key)) likes.set(key, { user, kind, target, at: Math.min(at, now - 30e3) });
  };
  for (const v of votes) {
    if (rng.chance(0.3)) addLike(v.voter, "entry", v.entry, v.at + Math.floor(rng.uniform(5, 600) * 1000));
  }
  const participantsByDrop = new Map();
  for (const v of votes) {
    if (!participantsByDrop.has(v.drop)) participantsByDrop.set(v.drop, new Map());
    const m = participantsByDrop.get(v.drop);
    if (!m.has(v.voter) || m.get(v.voter) > v.at) m.set(v.voter, v.at);
  }
  for (const [drop, m] of participantsByDrop) {
    for (const [voter, at] of m) if (rng.chance(0.18)) addLike(voter, "drop", drop, at + 60e3);
  }
  for (const c of commentsOut) {
    const m = participantsByDrop.get(c.drop);
    const pool = m ? [...m.entries()].filter(([, at]) => at > c.at) : [];
    const n = Math.min(pool.length, Math.floor(Math.pow(rng.next(), 2) * 24));
    rng.shuffle(pool);
    for (const [voter, at] of pool.slice(0, n)) addLike(voter, "comment", c, Math.max(at, c.at + 60e3));
  }

  // --- credits for made-real Drops (same rule as mark_made_real) ---------------------------
  const credits = [];
  for (const drop of drops.values()) {
    if (drop.src.status !== "made_real") continue;
    const winner = entries.get(drop.src.winner_entry_id);
    const chain = [];
    for (let e = winner; e; e = e.parent) chain.push(e);
    const n = chain.length;
    let sum = 0;
    chain.forEach((e, depth) => {
      let share;
      if (n === 1) share = 100;
      else if (depth === 0) share = 50;
      else if (depth === n - 1) share = +(100 - sum).toFixed(6);
      else share = +(25 / (n - 2)).toFixed(6);
      sum += share;
      const rewards = (drop.rules.rewards ?? [])
        .filter((r) => depth === 0 || (r.shared_along_chain && ["cash", "royalty"].includes(r.kind)))
        .map((r) =>
          r.shared_along_chain && ["cash", "royalty"].includes(r.kind)
            ? { ...r, ...(typeof r.amount === "number" ? { amount: Math.round(r.amount * share) / 100 } : {}), share_pct: share }
            : r,
        );
      credits.push({
        id: seedUuid(`credit:${drop.local}:${e.local}`),
        drop,
        entry: e,
        user: e.author,
        role: depth === 0 ? "winner" : "chain",
        share_pct: share,
        rewards,
        at: Date.parse(drop.src.made_real.at),
      });
    });
  }

  // --- the demo fan's inbox -------------------------------------------------------------------
  const notifications = [];
  const demoFan = accounts.get("acc_ioana_m");
  const note = (key, kind, actor, drop, entry, data, at) =>
    notifications.push({ id: seedUuid(`notification:${key}`), user: demoFan, kind, actor, drop, entry, data, at });
  if (demoFan) {
    const mine = [...entries.values()].filter((e) => e.author === demoFan);
    for (const e of entries.values()) {
      if (e.parent && e.parent.author === demoFan && e.author !== demoFan) {
        note(`remix:${e.local}`, "remix", e.author, e.drop, e, { drop_title: e.drop.title }, e.at + 5 * 60e3);
      }
    }
    for (const c of commentsOut) {
      if (c.target_kind === "entry" && c.target.author === demoFan && c.author !== demoFan) {
        note(`comment:${c.local}`, "comment", c.author, c.drop, c.target, { drop_title: c.drop.title, excerpt: c.body.slice(0, 80) }, c.at + 60e3);
      }
    }
    for (const e of mine) {
      const list = (votesByEntry.get(e) ?? []).sort((a, b) => a.at - b.at);
      for (const m of [100, 250, 500]) {
        if (list.length >= m) note(`milestone:${e.local}:${m}`, "vote_milestone", null, e.drop, e, { drop_title: e.drop.title, votes: m }, list[m - 1].at + 60e3);
      }
      if (e.drop.src.finalist_entry_ids?.includes(e.local) && e.drop.src.status === "finalists") {
        note(`finalist:${e.local}`, "drop_closing", e.drop.owner, e.drop, e, { stage: "finalist", drop_title: e.drop.title }, e.drop.closesAt + 2 * H);
      }
      if (e.drop.src.winner_entry_id === e.local) {
        note(`winner:${e.local}`, "winner", e.drop.owner, e.drop, e, { drop_title: e.drop.title, votes: (votesByEntry.get(e) ?? []).length }, e.drop.closesAt + H);
      }
    }
    for (const cr of credits) {
      if (cr.user !== demoFan) continue;
      const at = Date.parse(cr.drop.src.made_real.at);
      note(`credit:${cr.drop.local}`, "credit", cr.drop.owner, cr.drop, cr.entry, {
        role: cr.role, share_pct: cr.share_pct, rewards: cr.rewards, drop_title: cr.drop.title, credit: cr.drop.rules.credit,
      }, at + 60e3);
      note(`made_real:${cr.drop.local}`, "made_real", cr.drop.owner, cr.drop, entries.get(cr.drop.src.winner_entry_id), {
        drop_title: cr.drop.title, proof_kind: cr.drop.src.made_real.kind, proof_text: mention(cr.drop.src.made_real.text),
        entered: true, remixed: false, voted: false,
      }, at);
    }
    const followedByFan = new Set([...follows.values()].filter((f) => f.follower === demoFan).map((f) => f.followee));
    for (const d of drops.values()) {
      if (d.src.status === "live" && followedByFan.has(d.owner)) note(`live:${d.local}`, "drop_live", d.owner, d, null, { drop_title: d.title }, d.openedAt + 60e3);
    }
    const followers = [...follows.values()].filter((f) => f.followee === demoFan).sort((a, b) => b.at - a.at).slice(0, 4);
    for (const f of followers) note(`follow:${f.follower.id}`, "follow", f.follower, null, null, {}, f.at);
    const likesOnMine = [...likes.values()].filter((l) => l.kind === "entry" && l.target.author === demoFan && l.user.visible !== false).sort((a, b) => b.at - a.at).slice(0, 2);
    for (const l of likesOnMine) note(`like:${l.user.id}:${l.target.local}`, "like", l.user, l.target.drop, l.target, { target_kind: "entry", drop_title: l.target.drop.title }, l.at);
    notifications.sort((a, b) => b.at - a.at);
    notifications.forEach((n, i) => {
      n.read = i >= 5; // the newest five stay unread
      if (n.at > now) n.at = now - (i + 1) * 60e3;
    });
  }

  // --- made-real proof texts: {votes}/{participants} are filled after the counters ---------
  for (const d of drops.values()) {
    if (d.src.made_real) {
      const { real_view, ...proof } = d.src.made_real;
      d.madeReal = { ...proof, text: mention(proof.text), ...(real_view ? { real_view: mention(real_view) } : {}) };
    }
  }

  return {
    accounts: [...accounts.values()],
    fans,
    drops: [...drops.values()],
    entries: [...entries.values()],
    comments: commentsOut,
    votes,
    follows: [...follows.values()],
    likes: [...likes.values()],
    shares: sharesOut,
    credits,
    notifications,
    shareSignups,
    skippedDrops,
    handleMap,
    log,
    segments: fg.segments,
  };
}
