/**
 * "Ask your data" (insights analyst): the facts, the prompt and the number checker. No imports, so
 * the route and the eval script (scripts/eval-insights-ask.mjs) share exactly this code.
 *
 * Grounding: the model sees ONLY the insights_pulse JSON the page renders, reshaped into named cards
 * with percentages precomputed (so it can quote, not compute). Every number in an answer must
 * appear in these facts (checkNumbers); an answer that fails is replaced by "the data can't tell".
 */

type W = { cur: number; prev: number; d1: number; d0: number };
type PulseLike = {
  period: { since: string | null; now: string };
  kpis: Record<string, W | null>;
  funnel: { joined: number; voted: number; created: number; shared: number; returned: number; followed: number | null };
  rising: { label: string; drop_title: string; d1: number; d0: number }[];
  cities_rising: { city: string; country_code: string; d1: number; d0: number; voters: number }[];
  drops: {
    title: string; type: string; status: string; closes_at: string | null; fans: number; votes: number; votes_d1: number; votes_d0: number;
    entries: number; remixes: number; shares: number; top: { label: string; votes: number; share: number }[]; lead_z: number | null;
  }[];
  attributes: { attr: string; value: string; votes: number; share: number }[];
  overlap: { fans: number; owners: { display_name: string; kind: string; shared: number }[] } | null;
  source: string;
  k: number;
  generated_at: string;
};

export const ASK_CARDS = ["kpis", "decisions", "trend", "funnel", "demand", "moving", "overlap", "colourways", "drops", "made_real"] as const;
export type AskCard = (typeof ASK_CARDS)[number];

const pc = (part: number, whole: number) => (whole > 0 ? Math.round((100 * part) / whole) : 0);
const p100 = (share: number) => Math.round(share * 100);

export function buildFacts(p: PulseLike) {
  const now = Date.parse(p.generated_at);
  const kpi = (w: W | null) => (w ? { total: w.cur, last_24h: w.d1, previous_24h: w.d0 } : null);
  const f = p.funnel;
  return {
    scope: { data: p.source === "live" ? "real people" : "demo data (seeded)", window_start: p.period.since ?? "all time", min_voters_per_city: p.k },
    cards: {
      kpis: {
        fans: kpi(p.kpis.fans), new_fans: kpi(p.kpis.new_fans), votes: kpi(p.kpis.votes), entries: kpi(p.kpis.entries),
        remixes: kpi(p.kpis.remixes), shares: kpi(p.kpis.shares), joined_via_shares: kpi(p.kpis.joins), new_followers: kpi(p.kpis.follows ?? null),
      },
      demand: p.drops.filter((d) => d.votes > 0).slice(0, 8).map((d) => {
        const hours = d.closes_at && ["live", "finalists"].includes(d.status) ? Math.round((Date.parse(d.closes_at) - now) / 3_600_000) : null;
        return {
          drop: d.title, type: d.type, status: d.status, votes: d.votes, fans: d.fans,
          options: d.top.map((t) => ({ label: t.label, votes: t.votes, pct: p100(t.share) })),
          lead: d.votes < 30 || d.top.length < 2 || d.lead_z === null ? "too early to call" : d.lead_z >= 1.96 ? "clear lead (95% test)" : "too close to call",
          votes_last_24h: d.votes_d1, votes_previous_24h: d.votes_d0,
          ...(hours !== null && hours > 0 ? { forecast_votes_at_close_if_pace_holds: Math.round(d.votes + (d.votes_d1 / 24) * hours), hours_to_close: hours } : {}),
        };
      }),
      moving: {
        entries_last_24h: p.rising.map((r) => ({ label: r.label, drop: r.drop_title, votes_last_24h: r.d1, votes_previous_24h: r.d0 })),
        cities_last_24h: p.cities_rising.map((c) => ({ city: c.city, country: c.country_code, votes_last_24h: c.d1, votes_previous_24h: c.d0, voters_last_24h: c.voters })),
      },
      funnel: {
        joined: f.joined, voted: f.voted, voted_pct: pc(f.voted, f.joined), created: f.created, created_pct: pc(f.created, f.joined),
        shared: f.shared, shared_pct: pc(f.shared, f.joined), came_back_another_day: f.returned, came_back_pct: pc(f.returned, f.joined),
        ...(f.followed !== null ? { follow_you: f.followed, follow_pct: pc(f.followed, f.joined) } : {}),
        views: "not tracked",
      },
      overlap: p.overlap ? {
        your_fans: p.overlap.fans,
        also_take_part_with: p.overlap.owners.map((o) => ({ name: o.display_name, kind: o.kind, shared_fans: o.shared, pct_of_your_fans: pc(o.shared, p.overlap?.fans ?? 0) })),
      } : null,
      colourways: p.attributes.filter((a) => a.attr === "color").map((a) => ({ colour: a.value, votes: a.votes, pct: p100(a.share) })),
      garments: p.attributes.filter((a) => a.attr === "garment").map((a) => ({ garment: a.value, votes: a.votes, pct: p100(a.share) })),
      drops: p.drops.map((d) => ({
        drop: d.title, type: d.type, status: d.status, fans: d.fans, votes: d.votes, entries: d.entries, remixes: d.remixes, shares: d.shares,
        votes_per_fan: d.fans > 0 ? Number((d.votes / d.fans).toFixed(1)) : null,
      })),
      made_real: p.drops.filter((d) => d.status === "made_real").map((d) => ({ drop: d.title, winner: d.top[0]?.label ?? null, fans: d.fans, votes: d.votes, shares: d.shares })),
    },
  };
}
export type AskFacts = ReturnType<typeof buildFacts>;

export const ASK_SYSTEM = `You are the analyst inside a brand's insights dashboard (festivals, venues, artists, labels, merch).
Answer the question using ONLY the JSON facts you are given. No outside knowledge, no assumptions about the world.
Rules:
- Every number you write must appear literally in the facts (copy it; do not compute new numbers, sums, ratios or averages).
- Percentages: only the *_pct / pct values given. Write them as "16%".
- "What should we do" questions (who to book or put on stage, where to tour or promote, what to make, what to drop next) are answered as a recommendation from the signals: the vote leader and whether its lead is clear, the cities with the most votes, the leading colourway, the format with the most votes per fan, the weakest funnel step. Say how strong the signal is (clear lead, too close to call) instead of refusing.
- Set cant_tell to true only when the facts hold no relevant signal at all (revenue, ticket sales, streams, ages, anything not in the facts): then say "The data can't tell" and what is missing, in one sentence.
- Lead with the recommendation in one short sentence, then the evidence. At most 70 words. Plain text, no markdown.
- If the scope is demo data, do not pretend it is a real audience.
- cites: the card keys of the facts you used (kpis, demand, moving, funnel, overlap, colourways, drops, made_real).`;

export const ASK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["answer", "cites", "cant_tell"],
  properties: {
    answer: { type: "string" },
    cites: { type: "array", items: { type: "string", enum: [...ASK_CARDS] } },
    cant_tell: { type: "boolean" },
  },
} as const;

export function askPrompt(facts: AskFacts, question: string): string {
  return `Facts (JSON):\n${JSON.stringify(facts)}\n\nQuestion: ${question.slice(0, 300)}`;
}

export type AskAnswer = { answer: string; cites: AskCard[]; cant_tell: boolean };

export function parseAsk(value: unknown): AskAnswer | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.answer !== "string" || !Array.isArray(v.cites) || typeof v.cant_tell !== "boolean") return null;
  const cites = v.cites.filter((c): c is AskCard => typeof c === "string" && (ASK_CARDS as readonly string[]).includes(c));
  return { answer: v.answer.slice(0, 900), cites: [...new Set(cites)], cant_tell: v.cant_tell };
}

/** Every number written in the facts (values, numbers inside strings and keys), in the forms an answer may quote. */
export function allowedNumbers(facts: unknown): Set<string> {
  const out = new Set<string>();
  const addText = (s: string) => { for (const m of s.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) out.add(norm(m)); };
  const walk = (x: unknown) => {
    if (typeof x === "number") { out.add(norm(String(x))); out.add(norm(String(Math.round(x)))); return; }
    if (typeof x === "string") { addText(x); return; }
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) { addText(k); walk(v); }
  };
  walk(facts);
  return out;
}

function norm(n: string): string {
  const v = Number(n.replace(/,/g, ""));
  return Number.isFinite(v) ? String(v) : n;
}

/** The numbers in an answer that do not appear in the facts (empty = grounded). */
export function inventedNumbers(answer: string, facts: unknown): string[] {
  const allowed = allowedNumbers(facts);
  const found = answer.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  return found.filter((n) => !allowed.has(norm(n)));
}

export const ASK_SUGGESTIONS = [
  "Who should close the Beach Stage?",
  "Where should we tour?",
  "What merch should we make?",
  "What should we drop next?",
];
