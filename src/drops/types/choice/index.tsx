"use client";

/** `choice` — "Call it" (P2): one decision made by the fans, on the club's big screen. */
import { ListChecks } from "lucide-react";
import { defineDropType } from "@/drops/types/types";
import { ConfigEditor, Create } from "./create";
import { clip, configSchema, differs, entrySchema, feedback, type ChoiceConfig, type ChoiceEntry } from "./model";
import { Full, Preview, RealView } from "./views";

const opts = (...labels: string[]) => labels.map((label, i) => ({ id: `o${i + 1}`, label }));

export default defineDropType<ChoiceConfig, ChoiceEntry>({
  key: "choice",
  label: "Call the shot",
  verb: "Call it",
  noun: "call",
  blurb: "One decision, made by the fans: the encore, the last song of the night, the next city.",
  icon: ListChecks,
  category: "music",
  tier: 2,

  suggestions: [
    {
      title: "Call the encore",
      brief: "One song closes the night. Make the call and say why it has to be that one. Most votes plays.",
      config: configSchema.parse({ event: "Saturday show", moment: "23:40, the encore", options: opts("The first single", "The slow one", "The newest track"), fans_may_add: 1 }),
      rules: { votes_per_user: 3, vote_threshold: 10, credit: "Encore called by @handle and the fans" },
    },
    {
      title: "Call the last song of the year",
      brief: "31 December, 23:56: one song before the countdown. Pick it from our list, or add yours.",
      config: configSchema.parse({ event: "New Year's Eve party", moment: "31 Dec, 23:56, the song before the countdown", options: opts("KOSMA — Sare pe piele (NYE edit)", "ZETA 21 — Patru noaptea", "Ten seconds of silence, then the countdown"), fans_may_add: 1 }),
      rules: { votes_per_user: 3, vote_threshold: 25, credit: "Called by @handle and the fans" },
    },
    {
      title: "Choose the next tour city",
      brief: "One extra date, one city. Tell us where, and what makes that crowd the one.",
      config: configSchema.parse({ event: "The tour", moment: "One extra date this autumn", options: opts("Cluj-Napoca", "Iași", "Timișoara", "Chișinău"), fans_may_add: 1 }),
      rules: { votes_per_user: 3, vote_threshold: 25, credit: "Extra date picked by @handle and the fans" },
    },
  ],

  configSchema,
  ConfigEditor,

  entrySchema,
  emptyEntry: () => ({ option_id: "", option_label: "", why: "", fan_added: false }),
  // No generic Spark row: it would write the fan's "why", which stays in their own words; the
  // mood helper is this type's one AI (QUALITY_BAR Q26).
  ownAi: true,
  entryText: (payload) => payload.option_label,
  termsContext: (drop) => `the announcement of ${drop.config.moment || "the call"}`,

  Create,
  // Its AI is the mood matcher at the top of the sheet; the why stays the fan's own words.
  spark: false,
  // The mood picker opens the sheet; the call card (the live preview) closes it, above Post.
  previewAfter: true,
  Preview,
  Full,
  RealView,

  // A remix keeps the call and asks for a new reason.
  remix: (payload) => ({ ...payload, why: "" }),
  differs,
  clip,
  feedback,
});
