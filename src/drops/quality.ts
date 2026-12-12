/**
 * The quality bar (slice 12): how strict a Drop is about what gets in. drops.config.quality_bar
 *   open     everything that passes the safety check is published (the default);
 *   checked  an entry must also pass the Drop's own rules, the checks shown while writing
 *            (the app checks first and names the rule; create_entry and edit_entry enforce a
 *            SQL port of the same rules, 20261212221012_quality_checked.sql);
 *   curated  the owner approves each entry (create_entry stores it as pending, held_by
 *            "owner_review"; Approve in the Run panel publishes it).
 */
import { z } from "zod";
import { getDropType, parseConfig, parseEntry } from "@/drops/registry";
import type { Drop } from "@/lib/types";

export const QUALITY_BARS = ["open", "checked", "curated"] as const;
export type QualityBar = (typeof QUALITY_BARS)[number];
export const qualityBarSchema = z.enum(QUALITY_BARS).catch("open");

export const QUALITY_COPY: Record<QualityBar, { label: string; explainer: string; rule: string }> = {
  open: { label: "Open", explainer: "Everything that's safe is published.", rule: "Quality bar: Open — every entry that passes the safety check goes live" },
  checked: { label: "Checked", explainer: "Must meet the Drop's rules.", rule: "Quality bar: Checked — entries must pass the rules shown while writing" },
  curated: { label: "Curated", explainer: "You approve each entry.", rule: "Quality bar: Curated — the owner approves each entry before it goes live" },
};

/** The Drop's quality bar; anything missing or unknown reads as "open". */
export function qualityBar(config: unknown): QualityBar {
  const raw = config !== null && typeof config === "object" ? (config as Record<string, unknown>).quality_bar : undefined;
  return qualityBarSchema.parse(raw);
}

/** A post (or an edit) refused by a Checked Drop: the toast says which rule failed. */
export class QualityBarError extends Error {
  readonly friendly: string;
  constructor(hint: string, saving = false) {
    super("quality_bar");
    this.name = "QualityBarError";
    const rule = hint.replace(/[.\s]+$/, "");
    this.friendly = saving ? `Not saved yet: ${rule}. Fix it and save again.` : `Not published yet: ${rule}. Fix it and post again.`;
  }
}

/**
 * On a Checked Drop: the first rule the entry fails (the type's own feedback, as the create sheet
 * shows it), or null. "Fresh" never blocks (the list of other entries may be stale); types with
 * no feedback rules pass.
 */
export function qualityFailure(drop: Pick<Drop, "type" | "config"> & Partial<Drop>, payload: unknown, parent: unknown = null): string | null {
  if (qualityBar(drop.config) !== "checked") return null;
  const type = getDropType(drop.type);
  if (!type) return null;
  const config = parseConfig(type, drop.config);
  const entry = parseEntry(type, payload);
  if (!config || !entry) return null;
  const parentEntry = parent ? parseEntry(type, parent) : null;
  const result = type.feedback(entry, { ...(drop as Drop), config }, { others: [], parent: parentEntry });
  const failed = result.checks.find((c) => !c.ok && c.label !== "Fresh");
  return failed ? failed.hint : null;
}
