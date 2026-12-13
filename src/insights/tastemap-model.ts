import { formatCount } from "@/components/ui/Bits";
import type { MapCity, Segment } from "@/insights/api";
import { pct, times } from "@/insights/format";
import { mx, my } from "@/insights/map/geo";

/**
 * The taste map's reading of the payload (BUILD_SPEC §3.5, §8): which act leads each city, how close
 * it is, how much the city over-indexes, the act colours, and every sentence the card says. Pure
 * functions of the payload, shared by the map, its lists and the place card.
 */

/** Display name of a pick: acts as they are; a tee design becomes "<first lettered segment> tee". */
export function actName(label: string, type: string | undefined): string {
  if (type !== "merch") return label;
  const segs = label.split(" · ").map((s) => s.trim()).filter(Boolean);
  const head = segs.find((s) => /^\p{L}/u.test(s)) ?? segs[0] ?? label;
  return `${head.length > 24 ? `${head.slice(0, 24).trimEnd()}…` : head} tee`;
}

export type Lead = { name: string; votes: number; share: number; basis: "act" | "entry"; dropId: string | null; dropTitle: string | null };

/** The act that leads the city: by act since migration 20261213022000, by single entry before it. */
export function leadOf(c: MapCity): Lead | null {
  if (c.lead) {
    return {
      name: actName(c.lead.label, c.lead.type), votes: c.lead.votes, share: c.lead.share ?? c.lead.votes / Math.max(1, c.votes),
      basis: "act", dropId: c.lead.drop_id ?? null, dropTitle: c.lead.drop_title ?? null,
    };
  }
  if (c.top) return { name: actName(c.top.label, c.top.type), votes: c.top.votes, share: c.top.votes / Math.max(1, c.votes), basis: "entry", dropId: null, dropTitle: c.top.drop_title };
  return null;
}

export function runnerOf(c: MapCity): { name: string; votes: number } | null {
  return c.runner_up ? { name: actName(c.runner_up.label, c.runner_up.type), votes: c.runner_up.votes } : null;
}

/**
 * Over-index: the city's share of these fans divided by its share of all consenting fans, both over
 * the same set of cities. Empty without the base rate (an older payload).
 */
export function lifts(cities: readonly MapCity[]): Map<string, number> {
  const based = cities.filter((c) => typeof c.fans_share === "number" && c.fans_share > 0);
  const fans = based.reduce((s, c) => s + c.voters, 0);
  const base = based.reduce((s, c) => s + (c.fans_share as number), 0);
  const out = new Map<string, number>();
  if (fans === 0 || base === 0) return out;
  for (const c of based) out.set(cityKey(c), c.voters / fans / ((c.fans_share as number) / base));
  return out;
}

export const cityKey = (c: { country_code: string; city: string }) => `${c.country_code}|${c.city}`;

export type Pin = {
  key: string; city: string; cc: string; seg: Segment; fans: number; votes: number; x: number; y: number;
  lead: Lead | null; runner: { name: string; votes: number } | null; tie: boolean; narrow: boolean;
  color: string; lift: number | null; src: MapCity;
  /** A tie draws as a split dot: the two acts' colours, left and right. */
  split: [string, string] | null;
};

/** Steel, apricot, leaf, orchid, straw: five hue families. Sky and periwinkle read as steel, so never. */
const ACT_TOKENS = ["var(--chart-1)", "var(--chart-5)", "var(--chart-4)", "var(--chart-2)", "var(--chart-6)"];
const OTHER = "var(--chart-8)";

/** Pins for every mappable city of the lens (before any country filter), coloured by act rank. */
export function buildPins(cities: readonly MapCity[]): { pins: Pin[]; colors: Map<string, string>; maxFans: number } {
  const lift = lifts(cities);
  const bare: Pin[] = [];
  for (const c of cities) {
    if (c.lat === null || c.lng === null) continue;
    const lead = leadOf(c), runner = runnerOf(c);
    const gap = lead && runner ? lead.votes - runner.votes : null;
    bare.push({
      key: cityKey(c), city: c.city, cc: c.country_code, seg: c.segment, fans: c.voters, votes: c.votes, x: mx(c.lng), y: my(c.lat),
      lead, runner, tie: gap === 0, narrow: gap !== null && gap > 0 && gap <= Math.max(2, Math.round(0.1 * (lead?.votes ?? 0))),
      color: OTHER, lift: lift.get(cityKey(c)) ?? null, src: c, split: null,
    });
  }
  const colors = new Map(leaders(bare).map((a, i) => [a.name, ACT_TOKENS[i] ?? OTHER]));
  for (const p of bare) {
    p.color = p.lead && !p.tie ? colors.get(p.lead.name) ?? OTHER : OTHER;
    if (p.tie && p.lead && p.runner) p.split = [colors.get(p.lead.name) ?? OTHER, colors.get(p.runner.name) ?? OTHER];
  }
  return { pins: bare.sort((a, b) => b.fans - a.fans), colors, maxFans: Math.max(1, ...bare.map((p) => p.fans)) };
}

export type ActGroup = { name: string; cities: Pin[]; fans: number };
/** Acts by the number of cities they lead (ties skipped), then by fans. */
export function leaders(pins: readonly Pin[]): ActGroup[] {
  const by = new Map<string, ActGroup>();
  for (const p of pins) {
    if (!p.lead || p.tie) continue;
    const g = by.get(p.lead.name) ?? { name: p.lead.name, cities: [], fans: 0 };
    g.cities.push(p);
    g.fans += p.fans;
    by.set(p.lead.name, g);
  }
  return [...by.values()].sort((a, b) => b.cities.length - a.cities.length || b.fans - a.fans);
}

/** Lift is shown only where it means something: 20 fans or more. */
export const shownLift = (p: Pin) => (p.lift !== null && p.fans >= 20 ? p.lift : null);
const biggestOf = (pins: readonly Pin[]) => pins.reduce<Pin | null>((a, b) => (!a || b.fans > a.fans ? b : a), null);

const VERB: Record<string, string> = {
  lineup: "Book", choice: "Go with", song_title: "Title the song", line: "Use the line", design: "Print", merch: "Print", video_moment: "Shoot",
};
export type Scope = { kind: "drop"; type: string } | { kind: "all" } | { kind: "platform" };

/** h2: the finding. */
export function headline(pins: readonly Pin[]): string {
  const ls = leaders(pins);
  const led = ls.reduce((s, a) => s + a.cities.length, 0);
  if (led < 3 || !ls[0]) return "Too few cities to call a winner yet";
  if (ls[1] && ls[1].cities.length === ls[0].cities.length) return `${ls[0].name} and ${ls[1].name} lead ${ls[0].cities.length} cities each`;
  return `${ls[0].name} leads ${ls[0].cities.length} of ${pins.length} cities`;
}

/** The decision line after the bold "Decision:". */
export function decision(pins: readonly Pin[], scope: Scope, k: number): string {
  if (scope.kind === "platform") return "Across every Drop. Open a brand view to act on it.";
  const ls = leaders(pins);
  const led = ls.reduce((s, a) => s + a.cities.length, 0);
  if (led < 3 || !ls[0]) return `Only ${pins.length} ${pins.length === 1 ? "city clears" : "cities clear"} the privacy minimum of ${k} fans. Widen the time window or the region.`;
  const top = ls[0];
  const verb = scope.kind === "drop" ? VERB[scope.type] ?? "Go with" : "Lead your pre-sale creative with";
  const fans = pins.reduce((s, p) => s + p.fans, 0);
  let out = `${verb} ${top.name}. It leads ${top.cities.length} of ${pins.length} cities (${pct(top.fans, fans)} of fans).`;
  const big = biggestOf(pins);
  if (big?.lead) {
    if (big.tie && big.runner) out += ` ${big.city}, your biggest city, is a tie between ${big.lead.name} and ${big.runner.name}.`;
    else if (big.lead.name !== top.name) out += ` ${big.city}, your biggest city, picks ${big.lead.name}, so headline ${big.city}'s ads with ${big.lead.name}.`;
    else out += ` ${big.city}, your biggest city, agrees.`;
  }
  return out;
}

/** "{lens} · 2,050 votes from 906 fans in 26 cities · 3 tied" */
export function subLine(pins: readonly Pin[], lensName: string): string {
  const votes = pins.reduce((s, p) => s + p.votes, 0), fans = pins.reduce((s, p) => s + p.fans, 0);
  const tied = pins.filter((p) => p.tie).length;
  const byEntry = pins.some((p) => p.lead?.basis === "entry");
  return `${lensName} · ${formatCount(votes)} votes from ${formatCount(fans)} fans in ${pins.length} ${pins.length === 1 ? "city" : "cities"}${tied ? ` · ${tied} tied` : ""}${byEntry ? " · by top entry" : ""}`;
}

/** The sentence a place card ends in (first rule that applies). */
export function cityAction(p: Pin, all: readonly Pin[], k: number): string {
  const act = p.lead?.name ?? "the top pick";
  if (p.tie && p.runner) return `Tied: ${act} and ${p.runner.name} have ${p.lead?.votes} votes each. Run both in ${p.city}'s ads and let the pre-sale decide.`;
  if (p.fans < 15) return `Test small first: ${p.fans} fans, close to the privacy minimum of ${k}.`;
  if (biggestOf(all)?.key === p.key) return `Headline every ${p.city} ad with ${act}: it is your biggest city.`;
  const lift = shownLift(p);
  if (lift !== null && lift >= 1.3) return `Pre-sale here first: fans over-index ${times(lift)} against the platform. Lead the ads with ${act}.`;
  if (p.narrow && p.runner) return `Narrow lead for ${act} over ${p.runner.name} (${p.lead?.votes}–${p.runner.votes}): test both creatives.`;
  return `Lead ${p.city}'s ads with ${act} (${pct(p.lead?.share ?? 0)} of votes here).`;
}

/** The action line on an act row. */
export function actAction(g: ActGroup): string {
  const clear = g.cities.filter((p) => !p.tie && !p.narrow && shownLift(p) !== null && (p.lift as number) >= 1.2);
  const best = clear.reduce<Pin | null>((a, b) => (!a || (b.lift as number) > (a.lift as number) ? b : a), null);
  if (best) return `Start ${g.name}'s pre-sale in ${best.city} (${times(best.lift)} the platform rate)`;
  const big = biggestOf(g.cities);
  return big ? `Lead the ads in ${big.city}` : "";
}

/** The plan a country card ends in. */
export function regionPlan(country: string, pins: readonly Pin[], k: number): string {
  if (!pins.length) return `No city here has ${k} or more consenting fans yet (privacy minimum).`;
  const ls = leaders(pins);
  let out: string;
  if (ls.length === 1) out = `One creative for ${country}: ${ls[0].name} leads ${pins.length === 1 ? "its one mapped city" : `all ${pins.length} cities`}.`;
  else if (ls.length === 0) out = `${country} is too close to call: every mapped city is a tie.`;
  else out = `Split ${country}: ${ls.map((g) => `${g.name} in ${g.cities.map((p) => p.city).join(", ")}`).join("; ")}.`;
  const fans = pins.reduce((s, p) => s + p.fans, 0);
  if ((pins[0].seg === "diaspora" || pins[0].seg === "global") && fans >= 50) out += ` Tour stop or satellite show: ${formatCount(fans)} fans in ${pins.length} ${pins.length === 1 ? "city" : "cities"}.`;
  return out;
}
