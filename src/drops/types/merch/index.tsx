"use client";

/**
 * `merch` — "Wear it" (P2, last in the list): fans design the festival tee on a real-time 3D
 * garment; the winner goes on sale. Kept because it demos well; it is the least impactful type
 * and says so in its blurb and suggestions (SPEC §5.6).
 */
import { Shirt } from "lucide-react";
import { defineDropType } from "@/drops/types/types";
import { ConfigEditor, Create, inksFor } from "./create";
import { clip, configSchema, differs, entrySchema, feedback, printLabel, type MerchConfig, type MerchEntry } from "./model";
import { Full, Preview, RealView } from "./views";

const LIGHTEST = "Merch is the lightest kind of Drop: fun to make and to wear, but a song or a lineup changes more.";

export default defineDropType<MerchConfig, MerchEntry>({
  key: "merch",
  label: "Design the merch",
  verb: "Wear it",
  noun: "design",
  blurb: "Fans design the tee in 3D and you sell the winner. The least impactful type: a shirt changes less than a song.",
  icon: Shirt,
  category: "merch",
  tier: 2,
  createPreviewClass: "h-[clamp(240px,42dvh,400px)]",
  // The garment is the hero: pinned above the controls on phones, the left of a wide sheet from lg.
  studio: true,

  suggestions: [
    {
      title: "Make the festival tee",
      brief: `This year's tee is the fans' design: colour, print and where it sits. The most-voted one goes on sale at the gate. ${LIGHTEST}`,
      config: configSchema.parse({ garments: ["tee", "oversized tee", "tank top"], print_kinds: ["text", "pattern"], collection: "Festival 2027" }),
      rules: { votes_per_user: 3, vote_threshold: 50, credit: "Designed by @handle", commission_pct: 10 },
    },
    {
      title: "Design the tour hoodie",
      brief: `One hoodie for the whole tour, designed by the people who'll wear it. Front, back or sleeve: your call. ${LIGHTEST}`,
      config: configSchema.parse({ garments: ["hoodie"], print_kinds: ["text", "pattern"], collection: "Tour hoodie" }),
      rules: { decision: "artist_pick", votes_per_user: 3, vote_threshold: 30, credit: "Hoodie by @handle and the fans", commission_pct: 10 },
    },
    {
      title: "The crew tee for the club",
      brief: `Our bar staff and regulars wear it on Fridays. Keep it simple, make it ours. ${LIGHTEST}`,
      config: configSchema.parse({ garments: ["tee"], colors_allowed: [{ name: "Black", hex: "#111111" }, { name: "White", hex: "#F7F5F0" }], print_kinds: ["text"], collection: "Crew tee" }),
      rules: { votes_per_user: 3, vote_threshold: 20, credit: "Crew tee by @handle" },
    },
  ],

  configSchema,
  ConfigEditor,

  entrySchema,
  emptyEntry: (drop) => {
    const color = drop.config.colors_allowed[0];
    const kinds = drop.config.print_kinds;
    return {
      // The garment the Drop is about ("Design our winter hoodie" opens on the hoodie), else the first.
      garment: drop.config.garments.find((g) => drop.title.toLowerCase().includes(g)) ?? drop.config.garments[0],
      color,
      print: {
        kind: kinds.includes("pattern") ? "pattern" : "text", lines: [], font: drop.config.fonts[0] ?? "Grotesk Black",
        colors: inksFor(color.hex).slice(1, 3).reverse(), pattern: "Sunrise gull", design_entry_ref: null, glow_in_dark: false, personalised: false, example: null,
      },
      placement: [drop.config.print_areas.includes("front_center") ? "front_center" : drop.config.print_areas[0]],
      scale: 0.85,
    };
  },
  entryText: (payload) => printLabel(payload),
  termsContext: () => "the merch and its promotion",

  Create,
  // The create tool hosts Spark itself, inside its suggestions panel (RecommendPanel).
  ownAi: true,
  Preview,
  Full,
  RealView,

  remix: (payload) => ({ ...payload, print: { ...payload.print } }),
  differs,
  clip,
  feedback,
});
