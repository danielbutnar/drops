/**
 * The Drop type registry. Adding a type = one import and one entry in TYPES below.
 * Order here does not matter; lists are sorted by tier, then by this order.
 */
import type { Drop } from "@/lib/types";
import type { RegisteredDropType } from "@/drops/types/types";
import choice from "@/drops/types/choice";
import line from "@/drops/types/line";
import song_title from "@/drops/types/song_title";
import lineup from "@/drops/types/lineup";
import design from "@/drops/types/design";
import merch from "@/drops/types/merch";

const TYPES: RegisteredDropType[] = [
  choice,
  line,
  song_title,
  lineup,
  design,
  merch,
];

/**
 * Types kept in the code (their Drops and entries still render) but taken off the product
 * surface: nobody can open one, and their Drops are hidden (drops.hidden_at,
 * scripts/seed/no-lines.mjs). 13 Dec: lyric Drops are cut from the demo.
 */
export const RETIRED_TYPES: ReadonlySet<string> = new Set(["line"]);

/** Every type that can be opened, lowest tier first. Safe when empty. */
export const dropTypes: readonly RegisteredDropType[] = [...TYPES].filter((type) => !RETIRED_TYPES.has(type.key)).sort((a, b) => a.tier - b.tier);

const byKey = new Map(TYPES.map((type) => [type.key, type]));

/** The type for a Drop, or undefined when this build does not know it (render the fallback). */
export function getDropType(key: string | null | undefined): RegisteredDropType | undefined {
  return key ? byKey.get(key) : undefined;
}

/** drops.config through the type's schema. Null when the type is unknown or the config invalid. */
export function parseConfig(type: RegisteredDropType | undefined, config: unknown): Record<string, unknown> | null {
  if (!type) return null;
  const parsed = type.configSchema.safeParse(config ?? {});
  if (!parsed.success) return null;
  // The quality bar (src/drops/quality.ts) is shared by every type: keep it through the type's schema.
  const bar = config !== null && typeof config === "object" ? (config as Record<string, unknown>).quality_bar : undefined;
  return typeof bar === "string" ? { ...parsed.data, quality_bar: bar } : parsed.data;
}

/** entries.payload through the type's schema. Null when it does not fit (render the fallback). */
export function parseEntry(type: RegisteredDropType | undefined, payload: unknown): Record<string, unknown> | null {
  if (!type) return null;
  const parsed = type.entrySchema.safeParse(payload ?? {});
  return parsed.success ? parsed.data : null;
}

const TEXT_KEYS = ["title", "line", "text", "option", "pick", "name", "artist"] as const;

/**
 * One line of text for any entry, even of a type this build does not know: the type's own
 * entryText when the payload validates, else the first familiar string field.
 */
export function entryText(typeKey: string, payload: unknown): string {
  const type = getDropType(typeKey);
  const parsed = parseEntry(type, payload);
  if (type && parsed) return type.entryText(parsed);
  if (payload !== null && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    for (const key of TEXT_KEYS) {
      const value = record[key];
      if (typeof value === "string" && value.trim() !== "") return value;
    }
  }
  return "Untitled entry";
}

/** The Drop with its config validated for its type, or null when it cannot be rendered by type. */
export function typedDrop(drop: Drop): { type: RegisteredDropType; drop: Drop } | null {
  const type = getDropType(drop.type);
  const config = parseConfig(type, drop.config);
  return type && config ? { type, drop: { ...drop, config } } : null;
}

/** Verb for the primary button of a Drop ("Call it"); "Enter" for unknown types. */
export function dropVerb(typeKey: string): string {
  return getDropType(typeKey)?.verb ?? "Enter";
}
