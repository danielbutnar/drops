/**
 * The quality bar (slice 12): how strict a Drop is about what gets in. drops.config.quality_bar
 *   open     everything that passes the safety check is published (only when the owner picks it);
 *   checked  the default (13 Dec): every entry is checked to fit the Drop (src/ai/fit.ts, judged in
 *            the same call as the safety check) and must pass the Drop's own rules, the checks shown while writing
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
export const qualityBarSchema = z.enum(QUALITY_BARS).catch("checked");

export const QUALITY_COPY: Record<QualityBar, { label: string; explainer: string; rule: string }> = {
  open: { label: "Open", explainer: "Anything safe is published, on the brief or not.", rule: "Quality bar: Open — every entry that passes the safety check goes live" },
  checked: { label: "Checked", explainer: "Every entry is checked to fit the Drop.", rule: "Every entry is checked to fit the Drop before it goes live" },
  curated: { label: "Curated", explainer: "Checked to fit, then you approve each entry.", rule: "Every entry is checked to fit the Drop, then the owner approves it before it goes live" },
};

/** The Drop's quality bar; anything missing or unknown reads as "checked" (the default). */
export function qualityBar(config: unknown): QualityBar {
  const raw = config !== null && typeof config === "object" ? (config as Record<string, unknown>).quality_bar : undefined;
  return qualityBarSchema.parse(raw);
}

/**
 * The type's own rules are enforced only where the owner picked "checked" (as before 13 Dec): a
 * Drop with no bar gets the fit check by default, not stricter rules it never asked for.
 */
export function rulesChecked(config: unknown): boolean {
  return config !== null && typeof config === "object" && (config as Record<string, unknown>).quality_bar === "checked";
}

/** Every bar but an explicit "open" judges whether an entry fits the Drop (src/ai/fit.ts). */
export function fitChecked(config: unknown): boolean {
  return qualityBar(config) !== "open";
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
  if (!rulesChecked(drop.config)) return null;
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
