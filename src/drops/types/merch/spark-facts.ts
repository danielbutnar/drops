/**
 * The facts merch Spark sends to the model (pure, so the eval script builds exactly what the
 * route builds): the owner's lists, inks with the 3:1 margin per colour, the fan's design in
 * words, its checks and its measured ink contrast, and the room's vote shares.
 */
import type { MerchFacts } from "@/ai/merch-prompt";
import type { Drop } from "@/lib/types";
import { INKS, INK_NAMES, inkName } from "./inks";
import { AREA_LABEL, contrast, feedback, type MerchConfig, type MerchEntry } from "./model";
import { KEEP, describeDesign, readableInks } from "./recommend";

export function merchFacts({ config, design, palette, others, parent, shares }: {
  config: MerchConfig; design: MerchEntry; palette: readonly string[]; others: MerchEntry[]; parent: MerchEntry | null; shares: string[];
}): MerchFacts {
  const checks = feedback(design, { config } as Drop<MerchConfig>, { others, parent }).checks;
  const named = (hex: string) => config.colors_allowed.find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.name ?? inkName(hex);
  const inksUsed = [...new Set(design.print.colors.map((c) => c.toLowerCase()))];
  return {
    garments: [...config.garments],
    colours: config.colors_allowed.map((c) => c.name),
    areas: config.print_areas.map((a) => [a, AREA_LABEL[a] ?? a]),
    inks: INKS.map((i) => INK_NAMES[i]),
    // Only inks with the 3:1 margin are offered; a variant below it is dropped, never fixed.
    readable: config.colors_allowed.map((c) => `${c.name}: ${readableInks(c.hex, palette).filter((i) => i.ratio >= KEEP).map((i) => `${inkName(i.hex)} ${i.ratio.toFixed(1)}`).join(", ")}`),
    palette: palette.map(named).join(", "),
    design: describeDesign(design),
    checks: [
      ...checks.map((c) => `${c.label}: ${c.ok ? "passes" : "fails"} (${c.hint})`),
      // Every ink of the print, measured (the Readable check reads only lettering's first ink).
      ...(design.print.kind === "design_entry" ? [] : [`Measured ink contrast on ${named(design.color.hex)} cloth: ${inksUsed.map((c) => `${inkName(c)} ${contrast(c, design.color.hex).toFixed(1)}:1`).join(", ")} (under 3:1 is weak, under 2.2:1 fails)`]),
    ],
    crowd: shares,
    signPrint: design.print.kind === "design_entry",
    notes: config.garments.includes("tank top") ? ["A tank top has no sleeves: never put a sleeve placement on it."] : [],
  };
}
