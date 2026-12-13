/**
 * Spark for `merch` (pure: no imports outside src/ai). The fan's design is parameters, not text,
 * so Spark here critiques the design against the brief and proposes 3 concrete variants, each a
 * choice from the owner's own lists (garment, colour, placement, size, ink). The lists become JSON
 * schema enums, so the model can only answer inside the owner's range.
 *
 * What goes to Claude: the Drop's public text, the owner's lists, the fan's design in words (their
 * lettering included, redacted), contrast numbers and vote shares across the whole Drop. Never a
 * user id, handle, email or city.
 */
import { redact } from "./redact";
import { prose, type SparkDrop } from "./spark-prompt";

export type MerchFacts = {
  garments: string[];
  /** Colour names from the owner's range. */
  colours: string[];
  /** Area keys with their labels, e.g. ["back_full", "Back"]. */
  areas: [string, string][];
  /** Ink names. */
  inks: string[];
  /** "Sand: Black 13.9, Sea 4.6 …" — the inks that pass the 2.2:1 rule on each colour. */
  readable: string[];
  /** The artist's palette in words ("Sand, Black, Sunset"). */
  palette: string;
  /** The fan's design in words. */
  design: string;
  /** "Readable: no (Sea ink on Sea reads 1.0:1)". */
  checks: string[];
  /** "Black 46% · Sand 30%", vote shares across the Drop; empty when there are no votes yet. */
  crowd: string[];
  /** The print is the fans' sign, which keeps its own inks. */
  signPrint: boolean;
  /** Owner rules the lists can't say, e.g. "A tank top has no sleeves". */
  notes: string[];
};

export type MerchVariantOut = { title: string; why: string; garment: string; colour: string; placement: string; size: "small" | "medium" | "large"; ink: string };
export type MerchSparkOut = { critique: string; variants: MerchVariantOut[] };

export const MERCH_SPARK_SYSTEM = [
  "You are Spark, the design helper inside Drops, an app where fans co-create with artists and brands. This Drop asks fans to design a garment; the room votes and the winner is made and sold.",
  "Help one fan with their design. First critique it, then give exactly 3 variants.",
  "Each variant is a concrete combination chosen only from the lists given: garment, cloth colour, placement, size and the main ink. Keep the fan's own print (their words or art): never rewrite or replace it. Make the 3 variants clearly different from each other and from the current design, and each a good answer to the brief.",
  "Use an ink from the readable inks listed for the colour you pick (if the print is the fans' sign, its inks are fixed: still name an ink, it is ignored).",
  "title: the look in under 7 words (e.g. 'Black oversized tee, sun ink on the back'). why: under 12 words, specific to the brief, the brand palette or the votes. critique: two short sentences in English, 35 words at most, warm and specific: what works, then the one change that would help most. In prose, name a placement by its label (Back, Chest), never its key. No real people's names. Nothing sexual, hateful or violent.",
].join("\n");

export function merchSparkPrompt(drop: SparkDrop, facts: MerchFacts): string {
  return [
    `Drop title: ${redact(drop.title, 120)}`,
    `Brief: ${redact(drop.brief, 500)}`,
    drop.allowed ? `What's allowed: ${redact(drop.allowed, 300)}` : "",
    facts.palette ? `Brand palette: ${facts.palette}` : "",
    `Garments: ${facts.garments.join(", ")}`,
    `Colours: ${facts.colours.join(", ")}`,
    `Placements: ${facts.areas.map(([key, label]) => `${key} (${label})`).join(", ")}`,
    "Sizes: small, medium, large",
    ...facts.notes,
    "Readable inks on each colour (contrast ratio, the Drop needs at least 2.2):",
    ...facts.readable.map((line) => `- ${line}`),
    facts.crowd.length ? `Votes across this Drop so far: ${facts.crowd.join("; ")}` : "No votes in this Drop yet.",
    "",
    `The fan's current design: ${redact(facts.design, 300)}`,
    facts.signPrint ? "The print is the fans' NIBIRU sign; it keeps its own three inks." : "",
    "The Drop's checks on it now:",
    ...facts.checks.map((line) => `- ${line}`),
  ].filter((line, index, all) => line !== "" || (index > 0 && all[index - 1] !== "")).join("\n");
}

/** The output schema: every choice is an enum of the owner's own lists. */
export function merchSparkSchema(facts: MerchFacts): Record<string, unknown> {
  const variant = {
    type: "object",
    properties: {
      title: { type: "string" },
      why: { type: "string" },
      garment: { type: "string", enum: facts.garments },
      colour: { type: "string", enum: facts.colours },
      placement: { type: "string", enum: facts.areas.map(([key]) => key) },
      size: { type: "string", enum: ["small", "medium", "large"] },
      ink: { type: "string", enum: facts.inks },
    },
    required: ["title", "why", "garment", "colour", "placement", "size", "ink"],
    additionalProperties: false,
  };
  return {
    type: "object",
    properties: { critique: { type: "string" }, variants: { type: "array", items: variant } },
    required: ["critique", "variants"],
    additionalProperties: false,
  };
}

const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().replace(/^["“„«]+|["”»]+$/g, "").trim().slice(0, max) : "";

/** Validates the answer against the lists again (never trust the shape alone); null when nothing usable came back. */
export function parseMerchSpark(facts: MerchFacts) {
  return (value: unknown): MerchSparkOut | null => {
    if (!value || typeof value !== "object") return null;
    const record = value as { critique?: unknown; variants?: unknown };
    if (!Array.isArray(record.variants)) return null;
    const areaKeys = facts.areas.map(([key]) => key);
    const seen = new Set<string>();
    const variants: MerchVariantOut[] = [];
    for (const raw of record.variants) {
      if (!raw || typeof raw !== "object") continue;
      const v = raw as Record<string, unknown>;
      const pick = <T extends string>(x: unknown, list: readonly T[]) => (typeof x === "string" && (list as readonly string[]).includes(x) ? (x as T) : null);
      const garment = pick(v.garment, facts.garments);
      const colour = pick(v.colour, facts.colours);
      const placement = pick(v.placement, areaKeys);
      const size = pick(v.size, ["small", "medium", "large"] as const);
      const ink = pick(v.ink, facts.inks);
      const title = clean(v.title, 60);
      if (!garment || !colour || !placement || !size || !ink || title === "") continue;
      const key = [garment, colour, placement, size, facts.signPrint ? "" : ink].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      variants.push({ title, why: prose(v.why, 120), garment, colour, placement, size, ink });
      if (variants.length === 3) break;
    }
    if (variants.length === 0) return null;
    return { critique: prose(record.critique, 320), variants };
  };
}
