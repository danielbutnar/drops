/**
 * Open a Drop (PRODUCT_MODEL §5–6): the wizard's words and its draft. No JSX here.
 *
 * The wizard is six named steps (Instagram "new post" / Eventbrite "create event"):
 *   1 What fans make → 2 The ask → 3 How you post it → 4 Prize & end → 5 Rules → 6 Preview.
 * The step and the format live in the URL (?step=, ?type=); the draft lives in sessionStorage,
 * so it survives a sign-up in the middle ("You'll sign in at the end; your draft is kept").
 */
import { DEFAULT_RULES, defaultDecision, type Decision, type DropRules, type RewardKind } from "@/drops/rules";
import type { DropSuggestion, RegisteredDropType } from "@/drops/types/types";
import type { DropDraft } from "@/lib/api/ai";
import type { QualityBar } from "@/drops/quality";
import type { DropCoverValue } from "./CoverSlot";

export const STEPS = [
  { key: "format", short: "Format", title: "What do you want from your fans?" },
  { key: "ask", short: "The ask", title: "The ask" },
  { key: "post", short: "Post", title: "How you post it" },
  { key: "prize", short: "Prize", title: "Prize and end date" },
  { key: "rules", short: "Rules", title: "Rules and terms" },
  { key: "preview", short: "Preview", title: "Preview" },
] as const;
export type StepKey = (typeof STEPS)[number]["key"];

export function stepIndex(key: string | null): number {
  const i = STEPS.findIndex((s) => s.key === key);
  return i < 0 ? 0 : i;
}

/** The title fans read first: an imperative, at most 60 characters (PRODUCT_MODEL §3.2). */
export const TITLE_MAX = 60;
export const BRIEF_MAX = 400;

// --- who is asking -----------------------------------------------------------------------------------

export type Audience = "artist" | "event" | "club" | "brand" | "fan";

/** The account kind, grouped by how they talk to their people. */
export function audienceOf(kind: string | null | undefined): Audience {
  switch (kind) {
    case "artist": case "comedian": case "creator": case "streamer": return "artist";
    case "festival": case "venue": return "event";
    case "club": return "club";
    case "brand": case "label": case "film": case "studio": return "brand";
    default: return kind ? "fan" : "brand";
  }
}

/** "your fans", "your crowd", "your supporters": who the Drop speaks to. */
export const PEOPLE: Record<Audience, string> = {
  artist: "your fans",
  event: "your crowd",
  club: "your supporters",
  brand: "your fans",
  fan: "other fans",
};

// --- the formats (step 1) ----------------------------------------------------------------------------

type Format = { name: string; examples: Record<Audience, string> };

/**
 * The format cards, in this order. A card shows only when its Drop type is registered in this
 * build (the "video" type lands with slice 11). Each example is a real ask in the imperative.
 */
export const FORMATS: Record<string, Format> = {
  song_title: { name: "Name it", examples: {
    artist: "Name my new single", event: "Name our new stage", club: "Name the new home kit",
    brand: "Name our new flavour", fan: "Name our fan-club mixtape",
  } },
  design: { name: "Design it", examples: {
    artist: "Design the tour poster", event: "Design the entrance sign", club: "Design the match-day banner",
    brand: "Design our limited-edition can", fan: "Design our fan banner",
  } },
  choice: { name: "Pick one", examples: {
    artist: "Pick the encore", event: "Pick who closes Sunday", club: "Pick the goal song",
    brand: "Pick our next city", fan: "Pick the next meet-up city",
  } },
  video: { name: "Film it", examples: {
    artist: "Film your take on the chorus", event: "Film your best festival moment", club: "Film your match-day ritual",
    brand: "Film how you'd use it", fan: "Film your best concert moment",
  } },
  merch: { name: "Wear it", examples: {
    artist: "Design the tour tee", event: "Design the festival tee", club: "Design the supporters' scarf",
    brand: "Design our crew tee", fan: "Design the fan-club hoodie",
  } },
  lineup: { name: "Book an act", examples: {
    artist: "Pick my opening act", event: "Pick who plays the sunrise set", club: "Pick the half-time act",
    brand: "Pick the act for our launch party", fan: "Pick the act for our fan party",
  } },
};

export const FORMAT_ORDER = ["song_title", "design", "choice", "video", "merch", "lineup"];

export function formatName(type: Pick<RegisteredDropType, "key" | "label">): string {
  return FORMATS[type.key]?.name ?? type.label;
}

/** "Name my new single" for an artist: the example on the format card. */
export function formatExample(type: Pick<RegisteredDropType, "key" | "blurb">, audience: Audience): string {
  return FORMATS[type.key]?.examples[audience] ?? type.blurb;
}

// --- rewards and credit (step 4) ----------------------------------------------------------------------

export type DraftRewardKind = Exclude<RewardKind, "royalty">;
export type RewardDraft = { id: string; label: string; kind: DraftRewardKind; amount: string; shared: boolean };

/** The reward chips, with a label that reads well as "Winner gets …". */
export const REWARD_CHIPS: { kind: DraftRewardKind; chip: string; label: Record<Audience, string> }[] = [
  { kind: "tickets", chip: "Tickets", label: { artist: "2 tickets to my next show", event: "2 VIP passes", club: "2 season tickets", brand: "2 tickets to our launch party", fan: "2 concert tickets" } },
  { kind: "meet", chip: "Meet & greet", label: { artist: "Meet me backstage", event: "Backstage tour for 2", club: "Meet the team after the match", brand: "A day with our team", fan: "Meet-up with the fan club" } },
  { kind: "merch", chip: "Merch", label: { artist: "Signed merch pack", event: "Festival merch pack", club: "Signed home shirt", brand: "Our product pack", fan: "Fan-club merch pack" } },
  { kind: "cash", chip: "Cash", label: { artist: "Cash prize", event: "Cash prize", club: "Cash prize", brand: "Cash prize", fan: "Cash prize" } },
  { kind: "credit", chip: "Credit only", label: { artist: "Credit on the release", event: "Name on the festival poster", club: "Name on the banner", brand: "Credit in the campaign", fan: "Credit in the clip" } },
];

export const CREDIT_OPTIONS: Record<Audience, string[]> = {
  artist: ["Credited as @handle", "Title by @handle", "Designed by @handle"],
  event: ["Credited as @handle", "Picked by @handle and the crowd", "Name on the poster: @handle"],
  club: ["Credited as @handle", "Designed by @handle and the stands", "Name on the banner: @handle"],
  brand: ["Credited as @handle", "Created by @handle with our fans", "Idea by @handle"],
  fan: ["Credited as @handle", "Made by @handle", "Idea by @handle"],
};

// --- the draft ---------------------------------------------------------------------------------------

export const VOTES = ["1", "2", "3", "5"] as const;
export type Votes = (typeof VOTES)[number];

export type Deal = {
  v: 2;
  type: string;
  title: string;
  brief: string;
  config: Record<string, unknown>;
  cover: DropCoverValue;
  /** ISO time the Drop closes (default: 3 days from when the draft started). */
  closesAt: string;
  votes: Votes;
  decision: Decision;
  threshold: string;
  allowed: string;
  rewards: RewardDraft[];
  credit: string;
  remix: boolean;
  ownerTerms: boolean;
  /** How strict entry is (src/drops/quality.ts); missing in older drafts = "open". */
  quality?: QualityBar;
  /** From the one-sentence helper. */
  aiNote: string | null;
  /** The form started from the AI helper's draft: stored as rules.ai_drafted ("AI-drafted"). */
  aiDrafted?: boolean;
  /** An optional photo for the For You card (src/ai/open/art.ts): its path, focus and colours. */
  photo?: { path: string; focus: [number, number]; colors: string[] } | null;
  unofficial: boolean;
};

export const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()));

/** A whole-hour time `hours` from `from` (ms). Only call from events and effects. */
export function hoursFrom(from: number, hours: number): string {
  const t = new Date(from + hours * 3_600_000);
  // A day or more: on the hour. Shorter (a live event): up to the next 5 minutes.
  if (hours >= 24) t.setMinutes(0, 0, 0);
  else t.setMinutes(Math.ceil((t.getMinutes() + t.getSeconds() / 60) / 5) * 5, 0, 0);
  return t.toISOString();
}

function snapVotes(votes: number): Votes {
  return (votes >= 5 ? "5" : votes <= 1 ? "1" : votes === 2 ? "2" : "3") as Votes;
}

function rewardsFrom(rules: Partial<DropRules>): RewardDraft[] {
  return (rules.rewards ?? [])
    .filter((r) => r.kind !== "royalty")
    .map((r) => ({ id: newId(), label: r.label, kind: r.kind as DraftRewardKind, amount: r.amount === undefined ? "" : String(r.amount), shared: r.shared_along_chain }));
}

/** A fresh draft for a format, from its first ready-made idea (every word stays editable). */
export function dealFor(type: RegisteredDropType, ownerKind: string, now: number, start?: DropSuggestion<Record<string, unknown>>): Deal {
  const s = start ?? type.suggestions[0];
  return {
    v: 2, type: type.key,
    title: start ? start.title : "", brief: start ? start.brief : "",
    config: s?.config ?? {}, cover: { kind: "post" }, closesAt: hoursFrom(now, 72),
    votes: snapVotes(s?.rules.votes_per_user ?? 3), decision: s?.rules.decision ?? defaultDecision(ownerKind),
    threshold: String(s?.rules.vote_threshold ?? DEFAULT_RULES.vote_threshold), allowed: s?.rules.allowed ?? "",
    rewards: start ? rewardsFrom(start.rules) : [], credit: s?.rules.credit ?? DEFAULT_RULES.credit, remix: s?.rules.remix_allowed ?? true,
    ownerTerms: false, aiNote: null, unofficial: false,
  };
}

/** Fill the ask from a ready-made idea, keeping the deal the owner already set. */
export function withSuggestion(deal: Deal, s: DropSuggestion<Record<string, unknown>>): Deal {
  return {
    ...deal, title: s.title, brief: s.brief, config: s.config,
    allowed: deal.allowed || s.rules.allowed || "",
    rewards: deal.rewards.length > 0 ? deal.rewards : rewardsFrom(s.rules),
  };
}

/** Human words for the settings' codes, for anything the helper writes that a brand reads. */
const PLAIN: Record<string, string> = {
  crowd: "fans decide", artist_pick: "you pick the winner", live_final: "a live final vote",
  made_real: "made real", finalists: "final vote", votes_per_user: "votes per fan", vote_threshold: "minimum votes",
  open_hours: "how long it stays open", shortlist_size: "shortlist size", names_real_people: "names real people",
  owner_terms: "owner terms", shared_along_chain: "shared along the remix chain",
};

/**
 * The helper's "why" note in plain words: any setting code it slipped in (artist_pick, the type's
 * key, votes_per_user...) becomes its label; any other snake_case word (not an @handle) loses its underscores.
 */
export function plainNote(text: string, type?: { key: string; label: string }): string {
  return text
    .replace(/(?<![@\w])[`'"]?\b([a-z]+(?:_[a-z0-9]+)+|crowd)\b[`'"]?/g, (match, word: string) => {
      if (word === "crowd" && match === word) return match; // the plain word, not the code
      if (type && word === type.key) return `"${type.label}"`;
      if (word in PLAIN) return PLAIN[word];
      return word.includes("_") ? word.replace(/_/g, " ") : match;
    });
}

/** The one-sentence helper's draft, as the wizard's form. */
export function dealFromDraft(type: RegisteredDropType, draft: DropDraft, now: number): Deal {
  // The AI's settings must pass the type's own schema; otherwise its keys fill in the
  // type's first ready-made idea, and failing that the idea is used as is.
  const example = type.suggestions[0]?.config ?? {};
  const direct = type.configSchema.safeParse(draft.config ?? {});
  const merged = type.configSchema.safeParse({ ...example, ...(draft.config ?? {}) });
  const config = (direct.success ? direct.data : merged.success ? merged.data : example) as Record<string, unknown>;
  const hours = Math.min(Math.max(draft.open_hours || 72, 1), 24 * 14);
  return {
    v: 2, type: type.key, title: draft.title,
    brief: draft.names_real_people && !/unofficial/i.test(draft.brief) ? `Unofficial fan Drop. ${draft.brief}` : draft.brief,
    config, cover: { kind: "post" }, closesAt: hoursFrom(now, hours),
    votes: snapVotes(draft.votes_per_user), decision: draft.decision, threshold: String(draft.vote_threshold), allowed: draft.allowed,
    rewards: draft.rewards.map((r) => ({ id: newId(), label: r.label, kind: r.kind as DraftRewardKind, amount: r.amount ?? "", shared: r.shared_along_chain })),
    credit: draft.credit || DEFAULT_RULES.credit, remix: true, ownerTerms: false, aiNote: draft.why ? plainNote(draft.why, type) : null, aiDrafted: true, unofficial: draft.names_real_people,
  };
}

/** drops.rules from the draft (open_drop adds owner_terms_accepted_at). */
export function rulesOf(deal: Deal): Partial<DropRules> {
  const threshold = Number.parseInt(deal.threshold, 10);
  return {
    decision: deal.decision,
    votes_per_user: Number(deal.votes),
    vote_threshold: Number.isFinite(threshold) && threshold >= 0 ? threshold : DEFAULT_RULES.vote_threshold,
    shortlist_size: 3,
    remix_allowed: deal.remix,
    allowed: deal.allowed.trim(),
    credit: deal.credit.trim() === "" ? DEFAULT_RULES.credit : deal.credit.trim(),
    ...(deal.aiDrafted ? { ai_drafted: true } : {}),
    rewards: deal.rewards
      .filter((r) => r.label.trim() !== "")
      .map((r) => ({
        label: r.amount.trim() !== "" && r.kind === "cash" ? `${r.label.trim()} (${r.amount.trim()})` : r.label.trim(),
        kind: r.kind, shared_along_chain: r.shared,
        ...(r.amount.trim() !== "" && r.kind !== "credit" ? { amount: r.amount.trim() } : {}),
      })),
  };
}

/** Rewards that promise something to a person (anything but the credit): need a full account. */
export function hasPrize(deal: Deal): boolean {
  return deal.rewards.some((r) => r.kind !== "credit" && r.label.trim() !== "");
}

// --- what blocks each step -------------------------------------------------------------------------

export function askProblems(deal: Deal, type: RegisteredDropType): string[] {
  const title = deal.title.trim();
  return [
    title.length < 3 ? "Write the ask: what should fans do?" : null,
    title.length > TITLE_MAX ? `Keep the ask to ${TITLE_MAX} characters, so it fits on the card.` : null,
    deal.brief.trim().length < 10 ? "Add a sentence or two for fans who want the details." : null,
    !type.configSchema.safeParse(deal.config).success ? `Finish the ${formatName(type).toLowerCase()} details.` : null,
  ].filter((p): p is string => p !== null);
}

export function prizeProblems(deal: Deal, now: number | null): string[] {
  const closes = Date.parse(deal.closesAt);
  return [
    !Number.isFinite(closes) ? "Pick when it ends." : null,
    Number.isFinite(closes) && now !== null && closes <= now + 30 * 60_000 ? "Let it run for at least 30 minutes." : null,
    Number.isFinite(closes) && now !== null && closes > now + 30 * 86_400_000 ? "End it within 30 days." : null,
    deal.rewards.some((r) => r.label.trim() === "") ? "Name every reward, or remove the empty one." : null,
  ].filter((p): p is string => p !== null);
}

export function rulesProblems(deal: Deal): string[] {
  const threshold = Number.parseInt(deal.threshold, 10);
  return [
    !Number.isFinite(threshold) || threshold < 0 ? "Minimum votes must be a number." : null,
    !deal.ownerTerms ? "Tick the owner terms to continue." : null,
  ].filter((p): p is string => p !== null);
}

// --- the draft store (survives the sign-up in the middle) -------------------------------------------

const KEY = "drops.open.draft";
const listeners = new Set<() => void>();
let cache: { raw: string | null; deal: Deal | null } | null = null;

function readRaw(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return cache?.raw ?? null;
  }
}

/** For useSyncExternalStore: the draft in this tab (null = none yet). */
export function dealSnapshot(): Deal | null {
  const raw = readRaw();
  if (cache && cache.raw === raw) return cache.deal;
  let deal: Deal | null = null;
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<Deal>) : null;
    deal = parsed && parsed.v === 2 && typeof parsed.type === "string" ? (parsed as Deal) : null;
  } catch {
    deal = null;
  }
  cache = { raw, deal };
  return deal;
}

/** Server render and hydration: undefined = not read yet. */
export const dealServerSnapshot = (): Deal | null | undefined => undefined;

export function subscribeDeal(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function saveDeal(deal: Deal | null): void {
  const raw = deal ? JSON.stringify(deal) : null;
  try {
    if (raw) window.sessionStorage.setItem(KEY, raw);
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked; the draft then lives only in this tab's memory.
  }
  cache = { raw, deal };
  for (const listener of listeners) listener();
}

/** "Tue 15 Dec, 18:00" in Bucharest time. */
export function endLabel(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" });
}

/** ISO → the value of <input type="datetime-local"> in the device's time zone. */
export function toLocalInput(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value: string): string | null {
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
