"use client";

/**
 * A merch print can be a real fan design from a `design` Drop (print.design_entry_ref): the design
 * entry, drawn with the design tool's own face renderer and its Drop's locked word. The drawing is
 * synchronous (canvas), so the resolved designs live in a small cache the hooks fill; a component
 * that draws a garment reads its source through useDesignSource, which re-renders it once loaded.
 */
import { useDrop, useDropEntries, useEntry } from "@/lib/api/drops";
import { aspectOf, configSchema, entrySchema, MODELS, type DesignEntry } from "@/drops/types/design/model";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";

export type DesignSource = {
  id: string;
  design: DesignEntry;
  /** The Drop's locked word (ZEFIRA, NIBIRU). */
  text: string;
  aspect: number;
  /** „Orbit Pulse” by @maria.lupu · the Zefira sign */
  label: string;
};

const cache = new Map<string, DesignSource>();

export const designSourceOf = (ref: string | null | undefined): DesignSource | null => (ref ? cache.get(ref) ?? null : null);

/** The credit line for a design used as a print; a fan concept says so. */
export function sourceLabel(entry: Pick<EntryWithAuthor, "payload" | "author">, drop: Pick<DropWithOwner, "config" | "owner">): string | null {
  const design = entrySchema.safeParse(entry.payload);
  const config = configSchema.safeParse(drop.config);
  if (!design.success || !config.success) return null;
  const name = design.data.name.trim();
  const concept = drop.owner?.demo_note?.trim() ? " (fan concept)" : "";
  return `${name ? `„${name}”` : "A design"} by @${entry.author.handle} · the ${drop.owner?.display_name ?? ""} ${MODELS[config.data.model].noun}${concept}`;
}

function resolve(entry: EntryWithAuthor, drop: DropWithOwner): DesignSource | null {
  const design = entrySchema.safeParse(entry.payload);
  const config = configSchema.safeParse(drop.config);
  if (!design.success || !config.success) return null;
  return { id: entry.id, design: design.data, text: config.data.locked.text, aspect: aspectOf(config.data.locked.aspect), label: sourceLabel(entry, drop) ?? "" };
}

/** Loads (once) the design a print refers to; null until it is in, or when there is none. */
export function useDesignSource(ref: string | null | undefined): DesignSource | null {
  const entry = useEntry(ref ?? "");
  const drop = useDrop(entry.data?.drop_id ?? "");
  if (ref && !cache.has(ref) && entry.data && drop.data) {
    const src = resolve(entry.data, drop.data);
    if (src) cache.set(ref, src);
  }
  return designSourceOf(ref);
}

/** The designs a fan can print: the top entries of one source Drop, resolved and cached. */
export function useSourceDesigns(dropId: string): { drop: DropWithOwner | null; designs: DesignSource[] } {
  const drop = useDrop(dropId);
  const entries = useDropEntries(dropId, "top");
  const designs: DesignSource[] = [];
  if (drop.data && drop.data.type === "design") {
    for (const e of (entries.data ?? []).slice(0, 4)) {
      const src = cache.get(e.id) ?? resolve(e, drop.data);
      if (src) { cache.set(e.id, src); designs.push(src); }
    }
  }
  return { drop: drop.data ?? null, designs };
}
