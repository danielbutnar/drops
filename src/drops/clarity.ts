/**
 * What every Drop must say at a glance (ops/PRODUCT_MODEL.md §3): who asks, what you make, what
 * the winner gets, and whether it is open. One language for the feed, Discover, profile grids,
 * the Drop page and the stage. Pure functions; the components live in components/Clarity.tsx.
 */
import {
  Clapperboard, Disc3, ListChecks, PenLine, Shapes, Shirt, Sparkles, Ticket, type LucideIcon,
} from "lucide-react";
import { getDropType, parseConfig } from "@/drops/registry";
import { parseRules } from "@/drops/rules";
import { isDemoConcept } from "@/drops/types/shared/credits";
import type { Drop, ProfileKind } from "@/lib/types";

/** The one sentence (PRODUCT_MODEL §1): /welcome, the empty feed, the pitch. */
export const ONE_SENTENCE =
  "Artists and brands post a challenge, a Drop. Fans answer it with a title, a pick, a design or a video. Everyone votes. The winner is made real, and everyone who helped is credited.";

export type DropState = "draft" | "open" | "final" | "ended" | "made_real";
/** volt = open (you can act now), heat = final vote, grey = ended (or not open yet), cream = made real. */
export type StatusTone = "volt" | "heat" | "grey" | "cream";

export type DropStatusInfo = {
  state: DropState;
  /** "Open · 2 days left", "Final vote · live now", "Ended · winner @x", "Made real". The part before " · " is set in capitals. */
  label: string;
  tone: StatusTone;
  /** The main button's words: "Take part · Write it", "Vote for a finalist", "See the winner", "See what it became". */
  cta: string;
  /** Volt only when you can act now; ended is an outline button; made real is cream. */
  ctaTone: "volt" | "outline" | "cream";
  /** Final vote is live: show a pulsing dot. */
  pulse: boolean;
  /** Fans can still enter (open, not past its close time). */
  canEnter: boolean;
  /** Ended or made real: desaturate the art and show the ENDED ribbon (made real shows proof instead). */
  ended: boolean;
  /** A demo concept: show the small outline tag next to the status, never instead of it. */
  demo: boolean;
  /** The owner's one next step (the Run panel's only Volt button) and the secondary ones (§3.4). */
  owner: { label: string; step: OwnerStep; more: { label: string; step: OwnerStep }[] };
};

/** What the owner's next-step buttons do; the Run panel wires each to its action. */
export type OwnerStep = "share" | "start_final" | "close" | "pick" | "make_real" | "insights" | "share_winner";

type StatusInput = Pick<Drop, "status" | "phase" | "closes_at" | "is_live_real" | "winner_entry_id"> & {
  type?: string;
  closed_at?: string | null;
  entries_lock_at?: string | null;
  result?: Drop["result"];
  owner?: { kind?: string | null; demo_note?: string | null } | null;
  /** For "MADE REAL · {what it became}". */
  made_real?: { text?: string | null } | null;
  /** For the owner's secondary steps (Start final when the room decides). */
  rules?: unknown;
};

/** "Sung by the South Stand at the derby, 29 Nov" → "sung by the South Stand at the…": the chip's detail. */
function madeRealWhat(text: string | null | undefined): string {
  const t = (text ?? "").replace(/\{(votes|participants)\}/g, "").replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
  if (t === "") return "";
  // Lower-case the first letter of a sentence ("Sung…" → "sung…"), never of a name or acronym ("NIBIRU").
  const first = /^[A-ZĂÂÎȘȚ][a-zăâîșț]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
  return clip(first, 34);
}

const shortDate = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/Bucharest" }) : "";
};

/** "2 days left", "5 h left", "12 min left", "closing now". */
export function timeLeft(ms: number): string {
  if (ms <= 60_000) return "closing now";
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min} min left`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h left`;
  const d = Math.floor(h / 24);
  return d === 1 ? "1 day left" : `${d} days left`;
}

/**
 * The status of a Drop in the shared language. `now` may be null (server render, first paint):
 * then an open Drop shows no time left rather than a guess. Pass the winner's handle when you
 * have it for "Ended · winner @x".
 */
/**
 * Entries stop at entries_lock_at, like the create RPCs (`entries_lock_at <= now()`): a lock set
 * for later still takes entries. `now` is null on the server and during hydration: a Drop with a
 * lock is shown as locked until the clock is known, so nothing offers an entry that would fail.
 */
export function isEntriesLocked(lockAt: string | null | undefined, now: number | null): boolean {
  if (!lockAt) return false;
  if (now === null) return true;
  const at = Date.parse(lockAt);
  return Number.isFinite(at) && at <= now;
}

export function dropStatus(drop: StatusInput, now: number | null, opts: { winnerHandle?: string | null } = {}): DropStatusInfo {
  // The DEMO CONCEPT tag follows the owner's demo note (a real name shown with permission), the same rule as
  // the phone cards; is_live_real is false on fictional owners too, which put the tag beside MADE REAL (Q04).
  const demo = drop.status !== "made_real" && isDemoConcept(drop);
  const insights = { label: "See insights", step: "insights" as const };
  const base = { pulse: false, canEnter: false, ended: false, demo, owner: { ...insights, more: [] } };
  if (drop.status === "made_real") {
    const what = madeRealWhat(drop.made_real?.text);
    return {
      ...base, state: "made_real", label: what ? `Made real · ${what}` : "Made real", tone: "cream", cta: "See what it became", ctaTone: "cream", ended: true,
      owner: { label: "Share the winner clip", step: "share_winner", more: [insights] },
    };
  }
  if (drop.status === "draft") {
    return { ...base, state: "draft", label: "Not open yet", tone: "grey", cta: "Preview", ctaTone: "outline" };
  }
  const closesAt = drop.closes_at ? Date.parse(drop.closes_at) : NaN;
  const pastClose = now !== null && Number.isFinite(closesAt) && closesAt <= now;
  // The live final runs as status "finalists" with phase "final" (start_final).
  if ((drop.status === "finalists" || drop.status === "live") && drop.phase === "final") {
    return {
      ...base, state: "final", label: "Final vote · live now", tone: "heat", cta: "Vote for a finalist", ctaTone: "volt", pulse: true,
      owner: { label: "Close the vote", step: "close", more: [insights] },
    };
  }
  if (drop.status === "finalists" && !drop.winner_entry_id) {
    // Shortlisted; the owner is picking. Still in play, so Heat, but nothing to do: no Volt.
    const who = drop.owner?.kind ? kindLabel(drop.owner.kind).toLowerCase() : "owner";
    return {
      ...base, state: "final", label: `Finalists · ${who} picks`, tone: "heat", cta: "See the finalists", ctaTone: "outline",
      owner: { label: "Pick the winner", step: "pick", more: [insights] },
    };
  }
  if (drop.status === "live" && !pastClose) {
    const left = now !== null && Number.isFinite(closesAt) ? ` · ${timeLeft(closesAt - now)}` : "";
    const locked = isEntriesLocked(drop.entries_lock_at, now);
    const verb = getDropType(drop.type)?.verb;
    const room = drop.rules !== undefined && parseRules(drop.rules).decision === "live_final";
    const owner = {
      label: "Share the Drop", step: "share" as const,
      more: [...(room ? [{ label: "Start the final", step: "start_final" as const }] : []), { label: "Close now", step: "close" as const }, insights],
    };
    // Entries locked: voting goes on; "Vote on the entries" opens Top entries and never casts a vote.
    if (locked) return { ...base, state: "open", label: `Open · voting only${left}`, tone: "volt", cta: "Vote on the entries", ctaTone: "volt", owner };
    return { ...base, state: "open", label: `Open${left}`, tone: "volt", cta: verb ? `Take part · ${verb}` : "Take part", ctaTone: "volt", canEnter: true, owner };
  }
  const ended = { ...base, state: "ended" as const, tone: "grey" as const, ctaTone: "outline" as const, ended: true };
  if (drop.winner_entry_id) {
    const when = shortDate(drop.closed_at);
    const label = opts.winnerHandle ? `Ended · winner @${opts.winnerHandle}` : when ? `Ended · ${when}` : "Ended";
    // A demo concept is never made real (§3.6).
    const owner = isDemoConcept(drop) ? base.owner : { label: "Make it real", step: "make_real" as const, more: [insights] };
    return { ...ended, label, cta: "See the winner", owner };
  }
  if (drop.status === "closed") return { ...ended, label: "Ended · no winner", cta: "See the entries" };
  // Live, but past its close time: the server has not closed it yet.
  return { ...ended, label: "Ended · results soon", cta: "See the entries" };
}

const ICONS: Record<string, LucideIcon> = {
  line: PenLine, song_title: Disc3, lineup: Ticket, choice: ListChecks, design: Shapes, merch: Shirt,
  video: Clapperboard, video_moment: Clapperboard,
};

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** PRODUCT_MODEL §3 question 3, as one chip: "1 line · ~8 syllables", "Pick 1 of 4", "A tee design". */
export function youMake(drop: Pick<Drop, "type" | "config">): { icon: LucideIcon; text: string } {
  const type = getDropType(drop.type);
  const config = (parseConfig(type, drop.config) ?? (drop.config as Record<string, unknown> | null) ?? {}) as Record<string, unknown>;
  const icon = ICONS[drop.type] ?? type?.icon ?? Sparkles;
  switch (drop.type) {
    case "line": {
      const syllables = num(config.target_syllables, 8);
      return { icon, text: `${config.mode === "script" ? "1 line of dialogue" : "1 line"} · ~${syllables} syllables` };
    }
    case "song_title":
      return { icon, text: `A song title · up to ${num(config.title_max_words, 6)} words` };
    case "lineup": {
      const n = list(config.candidates).length;
      return { icon, text: n > 1 ? `Pick 1 act of ${n}` : "Pick 1 act" };
    }
    case "choice": {
      const n = list(config.options).length + list(config.fan_added_options).length;
      return { icon, text: n > 1 ? `Pick 1 of ${n}` : "Make the call" };
    }
    case "design": {
      const object = typeof config.object === "string" && config.object.trim() !== "" ? config.object.trim().toLowerCase() : "";
      return { icon, text: object ? `A design · ${object}` : "A design" };
    }
    case "merch": {
      const garments = list(config.garments).filter((g): g is string => typeof g === "string");
      const hoodie = garments.includes("hoodie");
      const tees = garments.some((g) => g !== "hoodie");
      return { icon, text: hoodie && tees ? "A tee or hoodie design" : hoodie ? "A hoodie design" : "A tee design" };
    }
    case "video":
    case "video_moment": {
      const s = num(config.max_seconds ?? config.max_duration_s ?? config.duration_s, 20);
      return { icon, text: `A vertical video · up to ${s} s` };
    }
    default:
      return { icon, text: type ? `Your ${type.noun}` : "Your entry" };
  }
}

/** The noun for "Make your …" (the 3-step strip). */
export function entryNoun(drop: Pick<Drop, "type">): string {
  if (drop.type === "video" || drop.type === "video_moment") return "video";
  return getDropType(drop.type)?.noun ?? "entry";
}

type RewardInput = Pick<Drop, "rules"> & { owner?: unknown };

/**
 * PRODUCT_MODEL §3 question 4: the first reward, "+ N more" when there are several. A demo
 * concept's reward reads "(concept)": nobody promised it (§3.6). Pass the owner to get that.
 */
export function winnerGets(drop: RewardInput, max = Infinity): string {
  const rewards = parseRules(drop.rules).rewards.filter((r) => r.label.trim() !== "");
  const concept = isDemoConcept(drop) ? " (concept)" : "";
  if (rewards.length === 0) return `Credit in the clip${concept}`;
  // Reward labels may name the winner as @handle: on a card that reads as "you".
  const first = clip(rewards[0].label.trim().replace(/@handle\b/g, "@you"), Math.max(12, max - concept.length));
  return rewards.length > 1 ? `${first}${concept} + ${rewards.length - 1} more` : `${first}${concept}`;
}

/**
 * The fan's stake (PRODUCT_MODEL §4.1): where their best entry stands. `ladder` is every entry's
 * votes, highest first; `rank` is 1-based. "#12 of 214 · 9 votes behind #3".
 */
export function stakeLine(rank: number, ladder: number[], of = ladder.length): string {
  const votes = ladder[rank - 1] ?? 0;
  const head = `#${rank} of ${of}`;
  const gap = (n: number) => `${n} ${n === 1 ? "vote" : "votes"}`;
  if (of <= 1) return `${head} · the only entry so far`;
  if (rank === 1) {
    const lead = votes - (ladder[1] ?? 0);
    return lead > 0 ? `${head} · leading by ${gap(lead)}` : `${head} · level for the lead`;
  }
  const target = rank <= 3 ? 1 : 3;
  const behind = (ladder[target - 1] ?? 0) - votes;
  const zone = rank <= 3 ? " · in the top 3" : "";
  return behind > 0 ? `${head}${zone} · ${gap(behind)} behind #${target}` : `${head}${zone} · level with #${target}`;
}

/** One place on the leaderboard: everything a row can show, whatever it looks like. */
export type LeaderRow<E> = {
  entry: E;
  /** 1-based; ties go to the earlier entry. */
  rank: number;
  votes: number;
  /** Of all the votes on the list, 0..1. */
  shareOfTotal: number;
  /** Against the leader's votes, 0..1 (the leader is 1). */
  shareOfTop: number;
  /** Votes to the place above (0 when level); null for #1. */
  gapAbove: number | null;
  /** #1 only: its lead over #2 (0 when level); null otherwise or with one entry. */
  leadOverNext: number | null;
  /** Votes behind #1 (0 for #1). */
  gapToLeader: number;
  isMine: boolean;
};

/** The ranked list (PRODUCT_MODEL §4.1): live votes, highest first, ties to the earlier entry. */
export function leaderRows<E extends { author_id: string; created_at: string }>(
  entries: E[], votesOf: (entry: E) => number, userId: string | null,
): LeaderRow<E>[] {
  const sorted = [...entries].sort((a, b) => votesOf(b) - votesOf(a) || Date.parse(a.created_at) - Date.parse(b.created_at));
  const votes = sorted.map(votesOf);
  const total = votes.reduce((sum, v) => sum + v, 0);
  const top = votes[0] ?? 0;
  return sorted.map((entry, i) => ({
    entry,
    rank: i + 1,
    votes: votes[i],
    shareOfTotal: total > 0 ? votes[i] / total : 0,
    shareOfTop: top > 0 ? votes[i] / top : 0,
    gapAbove: i === 0 ? null : votes[i - 1] - votes[i],
    leadOverNext: i === 0 && sorted.length > 1 ? votes[0] - votes[1] : null,
    gapToLeader: top - votes[i],
    isMine: userId !== null && entry.author_id === userId,
  }));
}

/** "results Sun 21:00" (Bucharest time), or "" with no close time. */
export function resultsAt(closesAt: string | null | undefined): string {
  const t = closesAt ? Date.parse(closesAt) : NaN;
  if (!Number.isFinite(t)) return "";
  const f = new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Bucharest" });
  return `results ${f.format(new Date(t)).replace(",", "")}`;
}

/** A sponsored Drop (PRODUCT_MODEL §4.4): `config.sponsor`, or null when there is none. */
export type Sponsor = { handle: string; name: string; label: string; funds: string };
export function sponsorOf(config: unknown): Sponsor | null {
  const raw = (config as { sponsor?: unknown } | null)?.sponsor;
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const name = str(s.display_name) || str(s.handle);
  if (name === "") return null;
  return { handle: str(s.handle).replace(/^@/, ""), name, label: str(s.label) || `Presented by ${name}`, funds: str(s.funds) };
}

/** "Funded by VÂRTEJ: the €400 buyout and the tee run". */
export function fundedLine(sponsor: Sponsor): string {
  return sponsor.funds ? `Funded by ${sponsor.name}: ${sponsor.funds}` : `Funded by ${sponsor.name}`;
}

/** Real Drops only (§8.1): who funds the prize. Never on a demo concept. */
export function promiseLine(ownerHandle: string): string {
  return `Promised by @${ownerHandle} · Drops doesn't hold or guarantee rewards`;
}

/** The Rules page's sentence on a demo concept, in place of the promise (§3.6). */
export function conceptRewardLine(ownerName: string): string {
  return `Concept reward. ${ownerName} hasn't promised it: this Drop is a demo concept and won't be decided.`;
}

/** A made-real claim names who vouches for it: unverified owners self-declare. */
export function proofLine(owner: { handle: string; verified: boolean }): string {
  return owner.verified ? `Confirmed by @${owner.handle}` : `Self-declared by @${owner.handle}`;
}

const MAKE: Record<string, [string, string]> = {
  // [what you do now, what fans did]
  line: ["Write your line", "Fans wrote"],
  song_title: ["Name the song", "Fans named it"],
  lineup: ["Book your act", "Fans picked"],
  choice: ["Make your call", "Fans called it"],
  design: ["Make your design", "Fans designed"],
  merch: ["Design your tee", "Fans designed"],
  video: ["Film your video", "Fans filmed"],
  video_moment: ["Film your video", "Fans filmed"],
};

export type Step = { title: string; sub: string; done: boolean; now: boolean };

/**
 * The 3-step strip (PRODUCT_MODEL §4): "1 Write your line → 2 The room votes → 3 Winner gets …",
 * with the real thing you make and the real reward. It shows progress: open = step 1 now,
 * final vote = step 2 now, ended or made real = steps 1–2 done and step 3 now.
 */
export function howItWorks(
  drop: Pick<Drop, "type" | "config" | "rules" | "entries_count" | "votes_count"> & { made_real?: Drop["made_real"]; status?: Drop["status"]; phase?: Drop["phase"]; owner?: unknown },
  state: DropState,
  ownerName?: string,
): [Step, Step, Step] {
  const rules = parseRules(drop.rules);
  const [makeNow, madePast] = MAKE[drop.type] ?? [`Make your ${entryNoun(drop)}`, "Fans made"];
  const made = youMake(drop).text.replace(/^1 line · /, "");
  const reward = winnerGets(drop, 36);
  // Shortlisted, and the owner is picking: making and voting are done, the pick is now.
  if (state === "final" && drop.status === "finalists" && drop.phase !== "final") {
    return [
      { title: madePast, sub: `${formatInt(drop.entries_count)} ${drop.entries_count === 1 ? "entry" : "entries"}`, done: true, now: false },
      { title: "The room voted", sub: `${formatInt(drop.votes_count)} ${drop.votes_count === 1 ? "vote" : "votes"}`, done: true, now: false },
      { title: `${ownerName ?? "The owner"} picks`, sub: reward, done: false, now: true },
    ];
  }
  const over = state === "ended" || state === "made_real";
  const owner = ownerName ?? "The owner";
  const step1: Step = over
    ? { title: madePast, sub: `${formatInt(drop.entries_count)} ${drop.entries_count === 1 ? "entry" : "entries"}`, done: true, now: false }
    : { title: makeNow, sub: made, done: state === "final", now: state === "open" || state === "draft" };
  const voteSub = rules.decision === "artist_pick" ? `${owner} picks from the top ${rules.shortlist_size}`
    : rules.decision === "live_final" ? `${rules.votes_per_user} votes each, then a live final`
    : `${rules.votes_per_user} votes each`;
  const step2: Step = over
    ? { title: rules.decision === "artist_pick" ? `${owner} picked` : "The room voted", sub: `${formatInt(drop.votes_count)} ${drop.votes_count === 1 ? "vote" : "votes"}`, done: true, now: false }
    : state === "final"
      ? { title: "The room votes", sub: "Final vote, live now", done: false, now: true }
      : { title: "The room votes", sub: voteSub, done: false, now: false };
  const step3: Step = state === "made_real"
    ? { title: "Made real", sub: clip(drop.made_real?.text?.trim() || winnerGets(drop), 56), done: false, now: true }
    : { title: over ? "Winner got" : "Winner gets", sub: reward, done: false, now: over };
  return [step1, step2, step3];
}

/** Shortens at a word boundary, never mid-word. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.5 ? cut.slice(0, at) : cut.slice(0, max)).replace(/[\s,.:;·+–-]+$/, "")}…`;
}

const formatInt = (n: number) => new Intl.NumberFormat("en-US").format(n);

const KIND_LABEL: Record<ProfileKind, string> = {
  fan: "Fan", artist: "Artist", festival: "Festival", venue: "Venue", label: "Label", brand: "Brand",
  film: "Film", creator: "Creator", club: "Club", studio: "Studio", streamer: "Streamer", comedian: "Comedian", actor: "Actor",
};

/** The kind badge's words. Unknown kinds read as "Fan" (one kind of account; everyone can take part). */
export function kindLabel(kind: string | null | undefined): string {
  return (kind && KIND_LABEL[kind as ProfileKind]) || "Fan";
}

/** Open first, then final vote, then made real, then ended (feeds, grids, Discover). */
export function statusRank(state: DropState): number {
  return { final: 0, open: 1, made_real: 2, ended: 3, draft: 4 }[state];
}
