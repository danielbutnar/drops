/**
 * The Drop type contract (SPEC §6). A new type is one folder, `src/drops/types/<key>/`, that
 * default-exports `defineDropType({...})`, plus one line in `src/drops/registry.ts`.
 *
 * Everything type-specific goes through this interface: the engine (Drop page, create sheet,
 * feed cards, entry page, clips) never looks inside a payload.
 */
import type { LucideIcon } from "lucide-react";
import type { ComponentType } from "react";
import type { z } from "zod";
import type { DropRules } from "@/drops/rules";
import type { Drop, Entry, ProfileLite } from "@/lib/types";

export type DropCategory = "music" | "festival" | "film" | "brand" | "design" | "merch" | "sport" | "game";

/** Build tier: 0 = P0 (hero types), 1 = P1, 2 = P2. Sorts the Open-a-Drop list; merch is last. */
export type DropTier = 0 | 1 | 2;

/** A ready-made Drop idea shown when opening one. */
export type DropSuggestion<Config> = {
  title: string;
  brief: string;
  config: Config;
  rules: Partial<DropRules>;
};

/** One deterministic live check while creating. `hint` says what to fix, or confirms it. */
export type FeedbackCheck = {
  label: string; ok: boolean; hint: string;
  /** A measurable check drawn as a meter: the value against a target band (target ± tolerance). */
  meter?: { value: number; target: number; tolerance?: number };
  /** A rhyme drawn as two words with their shared ending marked. */
  pair?: { yours: string; target: string; sound?: string };
  /** Originality against the other entries: false when someone already made the same. */
  fresh?: boolean;
  /** The one-line words for a studio footer ("Name it to post"). */
  short?: string;
  /** A fix-this problem (amber triangle) rather than a step still to do (dashed ring). */
  warn?: boolean;
};
export type FeedbackResult = { score?: number; checks: FeedbackCheck[] };

/** What a check may look at besides the draft itself. */
export type FeedbackContext<Payload> = {
  /** Other published entries in the Drop (uniqueness checks). May be empty while loading. */
  others: Payload[];
  /** The entry being remixed, if any. */
  parent: Payload | null;
};

/** A link of the credit chain: root first, winner last. */
export type ChainLink<Payload> = {
  entry: Entry<Payload>;
  author: ProfileLite;
  role: "winner" | "chain";
  /** Credit share in percent; null before the Drop is made real. */
  sharePct: number | null;
};

export type ClipKind = "entry_clip" | "winner_clip" | "helped_card";

/**
 * One scene of the 9:16 clip. The clip engine (src/clip) draws these; types only describe
 * what to show. `art` picks the palette; text is drawn in cream on a scrim or chip.
 */
export type ClipScene = {
  kind: "title" | "entry" | "credits" | "stat" | "cta";
  durationMs: number;
  /** Small caps label above the main text. */
  label?: string;
  /** The main words (what the fan made, the Drop title, the number). */
  text?: string;
  /** Extra lines: the credit roll, a brief, a call to action. */
  lines?: string[];
  /** Type-specific data for a custom renderer registered by the clip engine. */
  data?: Record<string, unknown>;
};

export type ConfigEditorProps<Config> = {
  value: Config;
  onChange: (next: Config) => void;
};

export type CreateProps<Config, Payload> = {
  drop: Drop<Config>;
  /** The current draft. Controlled: call onChange on every keystroke (the preview is live). */
  value: Payload;
  onChange: (next: Payload) => void;
  /** Set when remixing: the parent's payload. */
  parent: Payload | null;
  /** A type's own AI helper shaped this draft (e.g. a pick made from an AI ranking): tag it AI-assisted. */
  onAiAssist?: () => void;
  /**
   * For a type with its own AI helper (`ownAi`): Try puts an idea in the draft through the sheet,
   * which keeps the fan's own draft one tap away (`back`) and tags the entry AI-assisted.
   */
  assist?: { tryIdea: (payload: Payload) => void; back: (() => void) | null };
};

/** The Drop page's showcase: the Drop and its leading entry (validated), if any. */
export type ShowcaseProps<Config, Payload> = {
  drop: Drop<Config>;
  /** The winner once decided, else the entry leading the votes; null before the first entry. */
  lead: { id: string; payload: Payload; author: ProfileLite | null; winner: boolean } | null;
  /** Another live view is open over the page (the create sheet): show the still picture instead. */
  still?: boolean;
  /** The type's honesty line for this Drop (see `notice`), shown with the showcase. */
  notice?: string | null;
};

export type EntryViewProps<Config, Payload> = {
  drop: Drop<Config>;
  /** A validated payload (the engine runs entrySchema before rendering). */
  payload: Payload;
  /** Who made it; absent in the create preview before posting. */
  author?: ProfileLite | null;
  /**
   * Set where exactly one live view is wanted (the create preview): a type may run a real-time
   * renderer (merch's 3D). Feeds and grids never set it, so they never open a WebGL context.
   */
  live?: boolean;
  /**
   * The host shows the MADE REAL stamp on this render (the winner of a Drop made real): keep the
   * top-right corner free of labels (STAMP_ZONE in shared/ui).
   */
  stamped?: boolean;
};

export type RealViewProps<Config, Payload> = EntryViewProps<Config, Payload> & {
  chain: ChainLink<Payload>[];
};

export interface DropTypeDef<Config, Payload> {
  /** Stored in drops.type. Lowercase snake case; never rename once Drops exist. */
  key: string;
  /** "Name the song", "Write the line". */
  label: string;
  /** The primary button: "Name it", "Write it", "Book it". */
  verb: string;
  /** What one entry is called: "title", "line", "pick". Used in "Post line", "FAN LINE". */
  noun: string;
  /** One sentence for the Open-a-Drop list. */
  blurb: string;
  icon: LucideIcon;
  category: DropCategory;
  tier: DropTier;

  /** 3 to 6 ready-made Drop ideas. */
  suggestions: DropSuggestion<Config>[];

  /** The owner's type-specific settings (drops.config). */
  configSchema: z.ZodType<Config>;
  ConfigEditor: ComponentType<ConfigEditorProps<Config>>;

  /** What a fan's entry is (entries.payload). Parametric JSON, never a file. */
  entrySchema: z.ZodType<Payload>;
  /** The blank draft the create sheet starts from. */
  emptyEntry: (drop: Drop<Config>) => Payload;
  /** The entry as one line of text (lists, notifications, share text, the sleeve slot). */
  entryText: (payload: Payload) => string;
  /** The words that complete "licence to use it in …" in the terms. */
  termsContext: (drop: Drop<Config>) => string;

  /** The creator: playful, full-height, calls onChange on every change. */
  Create: ComponentType<CreateProps<Config, Payload>>;
  /** Card in feeds, grids and the create preview. Fills its container; renders on `art`. */
  Preview: ComponentType<EntryViewProps<Config, Payload>>;
  /** Height of the create preview box; default "h-56". Merch's 3D garment needs more room. */
  createPreviewClass?: string;
  /**
   * false: the create sheet shows no generic Spark row, because the type has its own AI helper
   * (one AI entry point per tool: choice ranks the options by mood and the fan writes the why).
   */
  spark?: boolean;
  /** true: the live preview comes after the type's tool (its tool must open the sheet, e.g. choice's mood picker). */
  previewAfter?: boolean;
  /** Studio layout: the live preview is pinned above the editor on phones and fills the left of a wide sheet from lg; one-row footer. */
  studio?: boolean;
  /**
   * Shown once on the Drop page, first under the ask: the type's one real-time view (the design
   * type's object in 3D, wearing the leading entry). Optional; the Drop page never shows two.
   */
  Showcase?: ComponentType<ShowcaseProps<Config, Payload>>;
  /**
   * One honesty line for a Drop that is a fan concept about a real owner's object ("A fan concept
   * inspired by NIBIRU's globe. Not NIBIRU's plan."): shown with the showcase and in the studio header.
   */
  notice?: (drop: Drop<Config>, owner: Pick<ProfileLite, "display_name" | "demo_note">) => string | null;
  /** The type brings its own AI helper inside Create (song_title's title ideas): the sheet hides Spark. */
  ownAi?: boolean;
  /** The entry page render. */
  Full: ComponentType<EntryViewProps<Config, Payload>>;
  /** How the winner looks once made real. */
  RealView: ComponentType<RealViewProps<Config, Payload>>;
  /**
   * Optional: one view of the whole Drop's standings for the Drop page (lineup: the fans' lineup
   * as a typeset poster of the leading picks). Rendered above the entries once there are entries.
   */
  Board?: ComponentType<{ drop: Drop<Config> }>;

  /** Draft for a remix of an entry. Default behaviour is a copy; reset what should change. */
  remix: (payload: Payload) => Payload;
  /** True when a remix draft really differs from its parent (guard against credit sniping). */
  differs: (parent: Payload, draft: Payload) => boolean;

  /** Scenes for the 9:16 clip. */
  clip: (drop: Drop<Config>, entry: Entry<Payload>, chain: ChainLink<Payload>[], kind: ClipKind) => ClipScene[];
  /** Deterministic, instant checks while creating (AI coaching is separate). */
  feedback: (payload: Payload, drop: Drop<Config>, context: FeedbackContext<Payload>) => FeedbackResult;
}

/**
 * A type as the engine sees it: config and payload are plain JSON objects that the engine has
 * validated with the type's own schemas before handing them over.
 */
export type RegisteredDropType = DropTypeDef<Record<string, unknown>, Record<string, unknown>>;

/**
 * Registers a type. Keeps Config/Payload precise inside the type's folder and erases them at
 * the registry boundary; the engine only ever calls a type with data that passed its schemas
 * (see parseConfig / parseEntry in registry.ts), which is what makes the erasure sound.
 */
export function defineDropType<Config extends Record<string, unknown>, Payload extends Record<string, unknown>>(
  def: DropTypeDef<Config, Payload>,
): RegisteredDropType {
  return def as unknown as RegisteredDropType;
}
