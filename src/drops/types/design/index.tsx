"use client";

/**
 * `design` — "Design it" (P2, the visual remix showcase): fans redesign a physical thing (the
 * NIBIRU entrance sign) inside the dimensions the owner opened; the preview is the sign at dusk.
 */
import { Shapes } from "lucide-react";
import { defineDropType } from "@/drops/types/types";
import { ConfigEditor, Create } from "./create";
import { clip, configSchema, designFor, differs, entrySchema, feedback, type DesignConfig, type DesignEntry } from "./model";
import { Full, Preview, RealView } from "./views";

export default defineDropType<DesignConfig, DesignEntry>({
  key: "design",
  label: "Design it",
  verb: "Design it",
  noun: "design",
  blurb: "Fans redesign something real (a sign, a stage, a wristband) inside your rules; the winner gets built.",
  icon: Shapes,
  category: "design",
  tier: 2,

  suggestions: [
    {
      title: "Redesign our entrance sign",
      brief: "The sign at the gate is 14 m of LED and everyone photographs it. The name stays; the shape, colours, lettering, pattern and light are yours. Most votes gets built for the season.",
      config: configSchema.parse({ object: "Entrance sign, 14 m wide, LED", locked: { text: "SUNSET", aspect: "5:1" } }),
      rules: { votes_per_user: 3, vote_threshold: 50, credit: "Sign designed by @handle and the fans" },
    },
    {
      title: "Design the stage banner",
      brief: "One banner over the main stage, all summer. Keep our name, make the rest yours. We build the top pick.",
      config: configSchema.parse({ object: "Main stage banner, 20 m", locked: { text: "MAIN STAGE", aspect: "4:1" }, open: ["colors", "lettering", "pattern"] }),
      rules: { decision: "artist_pick", votes_per_user: 3, vote_threshold: 30, credit: "Banner by @handle and the fans" },
    },
    {
      title: "Light up the club sign",
      brief: "The neon over our door needs a new look and a light show that moves with the music. Make it pulse.",
      config: configSchema.parse({ object: "Neon sign over the door", locked: { text: "OPEN LATE", aspect: "3:1" }, animation_options: ["none", "pulse", "scan", "bpm_sync"] }),
      rules: { votes_per_user: 3, vote_threshold: 25, credit: "Neon by @handle" },
    },
  ],

  configSchema,
  ConfigEditor,

  entrySchema,
  emptyEntry: (drop) => designFor(drop.id),
  entryText: (payload) => payload.name,
  termsContext: (drop) => `the ${drop.config.object.split(",")[0].toLowerCase()} and its promotion`,

  Create,
  Preview,
  Full,
  RealView,

  // A remix keeps the look and asks for a new name and at least one changed dimension.
  remix: (payload) => ({ ...payload, name: "", colors: { ...payload.colors } }),
  differs,
  clip,
  feedback,
});
