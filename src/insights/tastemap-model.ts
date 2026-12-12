import type { MapCity } from "@/insights/api";

/**
 * The taste map's reading of the payload: which act leads each city, how close it is, how much the
 * city over-indexes, and the act colours. Pure functions, shared by the map and its sheet.
 */

/** Display name of a pick: acts as they are; a tee design becomes "<short head> tee". */
export function actName(label: string, type: string | undefined): string {
  if (type !== "merch") return label;
  const head = label.split(" · ")[0].split(/[,.]/)[0].trim();
  return `${head.length > 26 ? `${head.slice(0, 25).trimEnd()}…` : head} tee`;
}

export type Lead = { name: string; votes: number; share: number; basis: "act" | "entry"; dropId: string | null };

/** The act that leads the city (by act since migration 20261213003500; by single entry before it). */
export function leadOf(c: MapCity): Lead | null {
  if (c.lead) return { name: actName(c.lead.label, c.lead.type), votes: c.lead.votes, share: c.lead.share ?? c.lead.votes / Math.max(1, c.votes), basis: "act", dropId: c.lead.drop_id ?? null };
  if (c.top) return { name: actName(c.top.label, c.top.type), votes: c.top.votes, share: c.top.votes / Math.max(1, c.votes), basis: "entry", dropId: null };
  return null;
}

export function runnerOf(c: MapCity): { name: string; votes: number } | null {
  return c.runner_up ? { name: actName(c.runner_up.label, c.runner_up.type), votes: c.runner_up.votes } : null;
}

/** Too close to call: the runner-up is within 10% of the leader (at least 1 vote). */
export function isClose(c: MapCity): boolean {
  const lead = leadOf(c);
  const run = runnerOf(c);
  return !!lead && !!run && lead.basis === "act" && lead.votes - run.votes <= Math.max(1, Math.round(lead.votes * 0.1));
}

/**
 * Over-index: the city's share of these fans divided by its share of all consenting fans, both over
 * the same set of cities. Null without the base rate (an older payload).
 */
export function lifts(cities: MapCity[]): Map<MapCity, number> {
  const based = cities.filter((c) => typeof c.fans_share === "number" && c.fans_share > 0);
  const fans = based.reduce((s, c) => s + c.voters, 0);
  const base = based.reduce((s, c) => s + (c.fans_share as number), 0);
  const out = new Map<MapCity, number>();
  if (fans === 0 || base === 0) return out;
  for (const c of based) out.set(c, c.voters / fans / ((c.fans_share as number) / base));
  return out;
}

/** Acts by the number of cities they lead (then by fans), with those cities. */
export function leaders(cities: MapCity[]): { name: string; cities: MapCity[]; fans: number }[] {
  const by = new Map<string, { name: string; cities: MapCity[]; fans: number }>();
  for (const c of cities) {
    const lead = leadOf(c);
    if (!lead) continue;
    const g = by.get(lead.name) ?? { name: lead.name, cities: [], fans: 0 };
    g.cities.push(c);
    g.fans += c.voters;
    by.set(lead.name, g);
  }
  return [...by.values()].sort((a, b) => b.cities.length - a.cities.length || b.fans - a.fans);
}

const ACT_TOKENS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)", "var(--chart-3)", "var(--chart-7)"];
/** One chart token per act, in the order of `leaders`; acts past the seventh share the neutral stone. */
export function actColors(ranked: { name: string }[]): Map<string, string> {
  return new Map(ranked.map((a, i) => [a.name, ACT_TOKENS[i] ?? "var(--chart-8)"]));
}
