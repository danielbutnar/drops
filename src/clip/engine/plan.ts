/**
 * Turns a Drop, an entry and its remix chain into a timed list of scenes. The type supplies its
 * scenes through `clip()` (SPEC §6); the engine guarantees the rest: the entry's own render, a
 * credit roll for winners and remixes, and an end card with the link. Unknown types and seeded
 * payloads that do not validate still get a clip from the default scenes.
 */
import { getDropType, parseEntry, typedDrop } from "@/drops/registry";
import type { ChainLink, ClipKind, ClipScene } from "@/drops/types/types";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";
import { beatMs, hashSeed } from "@/clip/engine/audio";

export type ClipSource = {
  drop: DropWithOwner;
  entry: EntryWithAuthor;
  /** Remix ancestors, root first, without the entry itself. */
  ancestors: EntryWithAuthor[];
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

export type PlannedScene = ClipScene & { startMs: number };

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

function statLine(drop: DropWithOwner): string | null {
  const people = drop.participants_count ?? 0;
  const votes = drop.votes_count ?? 0;
  if (people <= 0 && votes <= 0) return null;
  const peopleText = `shaped by ${people.toLocaleString("en-US")} ${people === 1 ? "person" : "people"}`;
  return votes > 0 ? `${peopleText} · ${votes.toLocaleString("en-US")} ${votes === 1 ? "vote" : "votes"}` : peopleText;
}

function defaultScenes(source: ClipSource, kind: ClipKind): ClipScene[] {
  const { drop } = source;
  const text = clipEntryText(drop.type, source.entry.payload);
  return [
    { kind: "title", durationMs: 2400, label: `${drop.owner?.display_name ?? "Drops"} asks`, text: drop.title },
    { kind: "entry", durationMs: 4200, label: `Fan ${nounFor(drop.type)}`, text },
    kind === "winner_clip"
      ? { kind: "credits", durationMs: 3400, label: "Made by the fans", lines: creditLines(source) }
      : { kind: "cta", durationMs: 2800, text: "Vote for mine", lines: [drop.title] },
  ];
}

function typeScenes(source: ClipSource, kind: ClipKind): ClipScene[] | null {
  const typed = typedDrop(source.drop);
  if (!typed) return null;
  const payload = parseEntry(typed.type, source.entry.payload);
  if (!payload) return null;
  const all = [...source.ancestors, source.entry];
  const chain: ChainLink<Record<string, unknown>>[] = all.map((entry, index) => ({
    entry: { ...entry, payload: parseEntry(typed.type, entry.payload) ?? entry.payload },
    author: entry.author,
    role: index === all.length - 1 ? "winner" : "chain",
    sharePct: source.shares?.[entry.author_id] ?? null,
  }));
  try {
    const scenes = typed.type.clip(typed.drop, { ...source.entry, payload }, chain, kind);
    return Array.isArray(scenes) && scenes.length > 0 ? scenes : null;
  } catch {
    return null;
  }
}

const clampMs = (ms: number) => Math.min(Math.max(Number.isFinite(ms) ? ms : 3000, 1400), 6500);

export function randomRefCode(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

/**
 * The plan for one clip. `origin` is where the link points (production on stage laptops),
 * `refCode` the share's code printed on the end card; `path` replaces the /r/<code> link (the
 * stage points at /live/<id>).
 */
export function planClip(source: ClipSource, kind: ClipKind, link: { origin: string; refCode: string; path?: string }): ClipPlan {
  const { drop, entry } = source;
  const demoConcept = isDemoConcept(drop);
  const scenes = (typeScenes(source, kind) ?? defaultScenes(source, kind)).map((scene) => ({ ...scene, durationMs: clampMs(scene.durationMs) }));

  // The entry's own render always appears.
  if (!scenes.some((s) => s.kind === "entry")) {
    scenes.splice(Math.min(1, scenes.length), 0, { kind: "entry", durationMs: 4200, label: `Fan ${nounFor(drop.type)}`, text: clipEntryText(drop.type, entry.payload) });
  }
  // Winners and remixes carry the credit roll, with the honest people count.
  const needsCredits = kind === "winner_clip" || source.ancestors.length > 0;
  let credits = scenes.find((s) => s.kind === "credits");
  if (!credits && needsCredits) {
    credits = { kind: "credits", durationMs: 3400, label: kind === "winner_clip" ? "Made by the fans" : "The remix chain", lines: creditLines(source) };
    const ctaIndex = scenes.findIndex((s) => s.kind === "cta");
    scenes.splice(ctaIndex === -1 ? scenes.length : ctaIndex, 0, credits);
  }
  if (credits) {
    const stat = statLine(drop);
    const lines = (credits.lines ?? []).filter((l) => l.trim() !== "");
    credits.lines = stat && !lines.includes(stat) ? [...lines, stat] : lines.length > 0 ? lines : creditLines(source);
    credits.durationMs = Math.max(credits.durationMs, 1200 + credits.lines.length * 550);
  }
  // Always end on the Drops end card with the link.
  const last = scenes[scenes.length - 1];
  const winnerLine = drop.status === "made_real" && !demoConcept ? "It's real now" : "The fans picked it";
  if (last.kind !== "cta") {
    scenes.push({ kind: "cta", durationMs: 2800, text: kind === "winner_clip" ? winnerLine : "Vote for mine", lines: [drop.title] });
  } else if (!last.text || (demoConcept && /real/i.test(last.text))) {
    last.text = kind === "winner_clip" ? winnerLine : "Vote for mine";
  }
  // A demo concept never claims a release: no "made real" wording in any scene.
  if (demoConcept) {
    for (const scene of scenes) {
      if (scene.label && /made real|it's real|out now|released|\bbook(ed|ing)?\b/i.test(scene.label)) scene.label = "Picked by the fans";
      if (scene.text && /made real|it's real|out now|released|\bbook(ed|ing)?\b/i.test(scene.text)) scene.text = "The fans picked it";
      if (scene.lines) scene.lines = scene.lines.filter((l) => !/made real|it's real|out now|released|\bbook(ed|ing)?\b/i.test(l));
    }
  }
  // The end card holds a little longer so the link can be read.
  scenes[scenes.length - 1].durationMs = Math.max(scenes[scenes.length - 1].durationMs, 2800);

  // Cap the clip at ~15 s by trimming the longest scenes.
  let total = scenes.reduce((sum, s) => sum + s.durationMs, 0);
  while (total > 15000) {
    const longest = scenes.reduce((a, b) => (b.durationMs > a.durationMs ? b : a));
    longest.durationMs -= 250;
    total -= 250;
  }

  // Beat-synced cuts: every scene lasts a whole number of beats, so each cut lands on the beat.
  const config = (drop.config ?? {}) as Record<string, unknown>;
  const audio = clipAudio(config);
  const bpmValue = Number(config.bpm);
  const bpm = audio ? audio.bpm : Number.isFinite(bpmValue) && bpmValue >= 50 && bpmValue <= 200 ? bpmValue : 100 + (hashSeed(drop.id) % 24);
  const beat = beatMs(bpm);
  for (const scene of scenes) scene.durationMs = Math.max(4, Math.round(scene.durationMs / beat)) * beat;

  let cursor = 0;
  const planned = scenes.map((scene) => {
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
    ownerName: drop.owner?.display_name ?? "Drops",
    dropTitle: drop.title,
    config,
    payload: entry.payload,
    authorHandle: entry.author?.handle ?? "",
    link: `${host}${link.path ?? `/r/${link.refCode}`}`,
    linkUrl: `${link.origin}${link.path ?? `/r/${link.refCode}`}`,
    isLiveReal: drop.is_live_real === true,
    audio,
    madeReal: drop.status === "made_real" && !demoConcept,
    demoConcept,
  };
}
