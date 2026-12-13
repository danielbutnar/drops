/**
 * Turns a Drop, an entry, its remix chain and the Drop's other entries into a timed story
 * (one model for every type; the type only supplies how its object is drawn):
 *   the ask → the field of real entries → the entry evolving through its remix chain (one object,
 *   changing in place, its authors on a timeline) → the vote (real counts) → the result (made
 *   real only when it is) → the credits with the link.
 * Every number is a row's number; a beat whose data does not exist is left out, never invented.
 */
import { getDropType, parseEntry, typedDrop } from "@/drops/registry";
import type { ClipKind, ClipScene } from "@/drops/types/types";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";
import { beatMs, hashSeed } from "@/clip/engine/audio";

export type ClipSource = {
  drop: DropWithOwner;
  entry: EntryWithAuthor;
  /** Remix ancestors, root first, without the entry itself. */
  ancestors: EntryWithAuthor[];
  /** The Drop's published entries, most votes first (useDropEntries "top"); the story's field. */
  field?: EntryWithAuthor[];
  /** Credit share in percent per author id, once made real. */
  shares?: Record<string, number>;
};

/** SPEC §10: config.audio = {title, artist, path, start_s, bpm}; the file is in `event-media`. */
export type ClipAudio = { title: string; artist: string; path: string; startS: number; bpm: number };

export function clipAudio(config: Record<string, unknown> | null | undefined): ClipAudio | null {
  const raw = config?.audio;
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Record<string, unknown>;
  const path = typeof a.path === "string" ? a.path.trim() : "";
  const bpm = Number(a.bpm);
  if (path === "" || !Number.isFinite(bpm) || bpm < 40 || bpm > 220) return null;
  const start = Number(a.start_s);
  return {
    title: typeof a.title === "string" && a.title.trim() !== "" ? a.title.trim() : "Official audio",
    artist: typeof a.artist === "string" ? a.artist.trim() : "",
    path,
    startS: Number.isFinite(start) && start >= 0 ? start : 0,
    bpm,
  };
}

/** The beats of the story: the ask → the field → the chain → the vote → the result → the credits. */
export type StoryKind = "hook" | "field" | "link" | "race" | "result" | "end";

export type PlannedScene = ClipScene & {
  startMs: number;
  story?: StoryKind;
  /** The chain link a `link` scene shows (index into plan.chain). */
  link?: number;
};

/** One entry as the story draws it: real rows only (payload parsed through the type when it validates). */
export type StoryEntry = {
  id: string;
  handle: string;
  payload: Record<string, unknown>;
  /** The entry as one line (its title, line, pick, design name). */
  text: string;
  /** The fan's own words on the entry, e.g. what the remix changed. */
  caption: string;
  /** entries.votes_count (room votes included), as the row says. */
  votes: number;
  generation: number;
};

export type ClipPlan = {
  kind: ClipKind;
  scenes: PlannedScene[];
  totalMs: number;
  bpm: number;
  beatMs: number;
  seed: number;
  dropType: string;
  ownerHandle: string;
  ownerName: string;
  dropTitle: string;
  /** drops.config through the type's schema when it validates (defaults filled), else as stored. */
  config: Record<string, unknown>;
  payload: Record<string, unknown>;
  authorHandle: string;
  /** The end card's printed link (short, with the ref code). */
  link: string;
  /** Same link with the scheme, for the QR code. */
  linkUrl: string;
  isLiveReal: boolean;
  /** The Drop's official track (config.audio), when set: clips play it and cut on its BPM. */
  audio: ClipAudio | null;
  /** Owner-confirmed made real, and never for a demo concept. */
  madeReal: boolean;
  /** A real-world account run by us for the demo (owner.demo_note): marked, never claims a release. */
  demoConcept: boolean;
  /** The remix chain, root first, ending with the clip's entry (one link when it is an original). */
  chain: StoryEntry[];
  /** The Drop's published entries, most votes first (the field the entry stood in). */
  field: StoryEntry[];
  /** drops.entries_count (or the field when it is larger). */
  entriesCount: number;
  /** drops.participants_count. */
  participants: number;
  /** The entry's place by votes in the field (1 = most votes); null when unknown or nobody voted. */
  rank: number | null;
  /** What one entry is called ("title", "design", "pick"). */
  noun: string;
  /** The result scene's words: the made-real proof, "The fans' pick", or the ask for votes. */
  resultLine: string;
};

const TEXT_KEYS = ["line", "title", "option", "option_label", "artist", "name", "text", "headline"] as const;

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** The entry as one line: the type's entryText when it validates, else a familiar field. */
export function clipEntryText(dropType: string, payload: Record<string, unknown>): string {
  const type = getDropType(dropType);
  const parsed = parseEntry(type, payload);
  if (type && parsed) {
    const text = type.entryText(parsed).trim();
    if (text !== "") return text;
  }
  for (const key of TEXT_KEYS) {
    const value = str(payload[key]);
    if (value !== "") return value;
  }
  return "A fan's entry";
}

/** "hook", "title", "pick": what one entry is called, for "hook by @a". */
function nounFor(dropType: string): string {
  const fromType = getDropType(dropType)?.noun;
  if (fromType) return fromType;
  return dropType === "line" ? "line" : dropType === "song_title" ? "title" : dropType === "lineup" ? "pick" : "entry";
}

/** Real-world accounts run by us for the demo carry a demo_note: their Drops are demo concepts. */
export function isDemoConcept(drop: DropWithOwner): boolean {
  return typeof drop.owner?.demo_note === "string" && drop.owner.demo_note.trim() !== "";
}

/** "title by @c · remixed from @b · originally @a", winner first. */
export function creditLines(source: ClipSource): string[] {
  const chain = [...source.ancestors, source.entry];
  const noun = nounFor(source.drop.type);
  const lines: string[] = [];
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const handle = chain[i].author?.handle ?? "a fan";
    if (i === chain.length - 1) lines.push(`${noun} by @${handle}`);
    else if (i === 0) lines.push(`originally @${handle}`);
    else lines.push(`remixed from @${handle}`);
  }
  return lines;
}

export function randomRefCode(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

const count = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

/** The chain links a clip has room for: the root, then the last ones (the winner always). */
export const MAX_LINKS = 4;
export function shownLinks(length: number): number[] {
  if (length <= MAX_LINKS) return Array.from({ length }, (_, i) => i);
  return [0, ...Array.from({ length: MAX_LINKS - 1 }, (_, i) => length - (MAX_LINKS - 1) + i)];
}

/** What the result scene may say: only an owner-confirmed made-real Drop claims it happened. */
function resultLine(drop: DropWithOwner, kind: ClipKind, madeReal: boolean, demoConcept: boolean): string {
  if (kind !== "winner_clip") return "Vote for mine";
  if (madeReal) {
    const proof = drop.made_real as { real_view?: unknown } | null;
    const view = str(proof?.real_view);
    return view !== "" ? view : "Made real";
  }
  return demoConcept ? "Demo concept · the fans' pick" : "The fans' pick";
}

/**
 * The plan for one clip. `origin` is where the link points (production on stage laptops),
 * `refCode` the share's code printed on the end card; `path` replaces the /r/<code> link (the
 * stage points at /live/<id>).
 */
export function planClip(source: ClipSource, kind: ClipKind, link: { origin: string; refCode: string; path?: string }): ClipPlan {
  const { drop, entry } = source;
  const demoConcept = isDemoConcept(drop);
  const madeReal = drop.status === "made_real" && !demoConcept;
  const typed = typedDrop(drop);
  const type = typed?.type;
  const toStory = (row: EntryWithAuthor): StoryEntry => {
    const parsed = parseEntry(type, row.payload);
    const payload = parsed ?? (row.payload as Record<string, unknown>) ?? {};
    return {
      id: row.id,
      handle: row.author?.handle ?? "a fan",
      payload,
      text: clipEntryText(drop.type, payload),
      caption: str(row.caption),
      votes: count(row.votes_count),
      generation: count(row.generation),
    };
  };

  const chain = [...source.ancestors, entry].map(toStory);
  const self = chain[chain.length - 1];
  // The field: published rows, most votes first; the clip's own entry always stands in it.
  const rows = (source.field ?? []).filter((row) => row.drop_id === drop.id && row.status === "published");
  const field = rows.map(toStory);
  if (!field.some((e) => e.id === self.id)) field.push(self);
  field.sort((a, b) => b.votes - a.votes);
  const anyVotes = field.some((e) => e.votes > 0);
  const rank = anyVotes && self.votes > 0 ? field.filter((e) => e.votes > self.votes).length + 1 : null;
  const entriesCount = Math.max(count(drop.entries_count), field.length);
  const noun = nounFor(drop.type);
  const ownerName = drop.owner?.display_name ?? "Drops";

  // The story. Durations are targets; every scene is then snapped to whole beats.
  const scenes: (ClipScene & { story: StoryKind; link?: number })[] = [];
  scenes.push({ kind: "title", story: "hook", durationMs: 2000, label: `${ownerName} asked the fans`, text: drop.title });
  if (field.length >= 2) {
    scenes.push({ kind: "stat", story: "field", durationMs: 2100, label: `${entriesCount.toLocaleString("en-US")} ${entriesCount === 1 ? noun : `${noun}s`} came in`, text: drop.title });
  }
  const links = chain.length >= 2 ? shownLinks(chain.length) : [];
  for (const i of links) {
    scenes.push({ kind: "entry", story: "link", link: i, durationMs: links.length > 3 ? 1500 : 1750, label: i === 0 ? "It started with" : `Remix by @${chain[i].handle}`, text: chain[i].text });
  }
  const racers = field.filter((e) => e.votes > 0);
  if (kind === "winner_clip" && racers.length >= 2) {
    scenes.push({ kind: "stat", story: "race", durationMs: 2100, label: "The crowd voted", text: drop.title });
  }
  scenes.push({ kind: "entry", story: "result", durationMs: links.length > 0 ? 2300 : 3000, label: kind === "winner_clip" ? "The winner" : "My entry", text: self.text });
  scenes.push({ kind: "cta", story: "end", durationMs: 3000, text: kind === "winner_clip" ? (madeReal ? "Made by the fans" : "Picked by the fans") : "Vote for mine", lines: [drop.title] });

  // Cap at ~15 s (snapping to beats can add a little): take time from the scene with the most to
  // spare above its floor; the credits keep enough time to read the link.
  const FLOOR: Record<StoryKind, number> = { hook: 1700, field: 1700, link: 1100, race: 1800, result: 2000, end: 2700 };
  let total = scenes.reduce((sum, s) => sum + s.durationMs, 0);
  while (total > 14200) {
    const target = scenes.reduce((a, b) => (b.durationMs - FLOOR[b.story] > a.durationMs - FLOOR[a.story] ? b : a));
    const spare = Math.min(100, target.durationMs - FLOOR[target.story]);
    if (spare <= 0) break;
    target.durationMs -= spare;
    total -= spare;
  }

  // Beat-synced cuts: every scene lasts a whole number of beats, so each cut lands on the beat.
  const config = (typed?.drop.config ?? drop.config ?? {}) as Record<string, unknown>;
  const audio = clipAudio(config);
  const bpmValue = Number(config.bpm);
  const bpm = audio ? audio.bpm : Number.isFinite(bpmValue) && bpmValue >= 50 && bpmValue <= 200 ? bpmValue : 100 + (hashSeed(drop.id) % 24);
  const beat = beatMs(bpm);
  // Never fewer than 2 beats a scene.
  for (const scene of scenes) scene.durationMs = Math.max(2, Math.round(scene.durationMs / beat)) * beat;
  // Snapping can push past 15 s: give back whole beats where there is the most to spare.
  let snapped = scenes.reduce((sum, s) => sum + s.durationMs, 0);
  while (snapped > 15000) {
    const target = scenes.reduce((a, b) => (b.durationMs - FLOOR[b.story] > a.durationMs - FLOOR[a.story] ? b : a));
    if (target.durationMs - beat < Math.max(2 * beat, FLOOR[target.story])) break;
    target.durationMs -= beat;
    snapped -= beat;
  }

  let cursor = 0;
  const planned: PlannedScene[] = scenes.map((scene) => {
    const withStart = { ...scene, startMs: cursor };
    cursor += scene.durationMs;
    return withStart;
  });

  const host = link.origin.replace(/^https?:\/\//, "");
  return {
    kind,
    scenes: planned,
    totalMs: cursor,
    bpm,
    beatMs: beat,
    seed: hashSeed(`${drop.id}:${entry.id}`),
    dropType: drop.type,
    ownerHandle: drop.owner?.handle ?? "",
    ownerName,
    dropTitle: drop.title,
    config,
    payload: self.payload,
    authorHandle: entry.author?.handle ?? "",
    link: `${host}${link.path ?? `/r/${link.refCode}`}`,
    linkUrl: `${link.origin}${link.path ?? `/r/${link.refCode}`}`,
    isLiveReal: drop.is_live_real === true,
    audio,
    madeReal,
    demoConcept,
    chain,
    field,
    entriesCount,
    participants: count(drop.participants_count),
    rank,
    noun,
    resultLine: resultLine(drop, kind, madeReal, demoConcept),
  };
}
