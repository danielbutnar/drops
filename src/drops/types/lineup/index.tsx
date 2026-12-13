"use client";

/**
 * `lineup` — "Book the lineup" (P1). Fans pick who plays a slot from the owner's pool (roster or
 * fictional acts only), say why, and print the festival poster.
 */
import { Ticket } from "lucide-react";
import { defineDropType } from "@/drops/types/types";
import { ConfigEditor, Create } from "./create";
import { clip, configSchema, differs, entrySchema, feedback, posterFor, type LineupConfig, type LineupEntry } from "./model";
import { Board } from "./board";
import { Full, Preview, RealView } from "./views";

// Fictional acts with the owner's booking sheet filled in (KOSMA became ZORMAR: a real DJ uses "Kosma").
const POOL = [
  { name: "ZORMAR", fictional: true, tags: ["electronic", "melodic techno", "late-night"], home: "Constanța", set: "DJ set", pitch: "Builds for 90 minutes and lands the last drop at first light." },
  { name: "ZETA 21", fictional: true, tags: ["electronic", "drum & bass", "high-energy"], home: "Bucharest", set: "DJ + MC", pitch: "Fast, loud and made for a crowd that refuses to go home." },
  { name: "Ceață pe Someș", fictional: true, tags: ["indie", "dream pop", "singalong"], home: "Cluj-Napoca", set: "Live band", pitch: "Guitars, fog and a chorus the whole field already knows." },
  { name: "Nora Vânt", fictional: true, tags: ["electronic", "vocal", "sunrise"], home: "Iași", set: "Live A/V", pitch: "A live voice over synths, with visuals for the big screens." },
  { name: "Mareea Lentă", fictional: true, tags: ["house", "sunrise", "warm-up"], home: "Timișoara", set: "DJ set", pitch: "Warm, rolling house that lifts a room without rushing it." },
  { name: "Neon Dacia", fictional: true, tags: ["synth-pop", "singalong", "big finish"], home: "Brașov", set: "Live", pitch: "Retro synths and hooks made for a last chorus." },
];

export default defineDropType<LineupConfig, LineupEntry>({
  key: "lineup",
  label: "Book the lineup",
  verb: "Book it",
  noun: "pick",
  blurb: "Fans pick who plays the slot, say why and print the poster; the winning pick gets booked.",
  icon: Ticket,
  category: "festival",
  tier: 1,

  suggestions: [
    {
      title: "Who closes our Saturday?",
      brief: "Saturday night, the last set on the big stage. Pick who closes it from our pool, say why in one line, and print the poster you'd want on the gates. We book from the fans' top 3.",
      config: configSchema.parse({ festival: "Night Shift Festival", location: "Bucharest", dates: "Saturday", stage: "Main Stage", slot: "Saturday, closing set, 01:00–02:30", wants: ["electronic", "late-night", "big finish"], candidates: POOL, poster_styles: ["sunset-gradient", "riso", "brutalist", "chrome-y2k", "halftone"] }),
      rules: { decision: "artist_pick", votes_per_user: 3, vote_threshold: 100, credit: "Picked by @handle and the fans" },
    },
    {
      title: "Pick the sunrise set",
      brief: "One slot at 05:30 on the beach stage, when the sky turns pink. Who plays the sunrise? Most votes gets booked.",
      config: configSchema.parse({ festival: "Sunrise Sessions", location: "Vama Veche", dates: "August", stage: "Beach Stage", slot: "Sunday, sunrise set, 05:30–07:00", wants: ["sunrise", "electronic"], candidates: POOL.slice(0, 5), poster_styles: ["sunset-gradient", "riso", "halftone"] }),
      rules: { decision: "crowd", votes_per_user: 3, vote_threshold: 50, credit: "Picked by @handle and the fans" },
    },
    {
      title: "Book the opener of our club night",
      brief: "Our monthly night needs an opener. Pick from the residents and guests, say why, print the flyer.",
      config: configSchema.parse({ festival: "Club Nights", location: "Cluj-Napoca", dates: "Friday", stage: "Room 1", slot: "Friday, opening set, 23:00–00:30", wants: ["warm-up", "house"], candidates: POOL.slice(1), open_suggestions: false, poster_styles: ["brutalist", "chrome-y2k", "halftone"] }),
      rules: { decision: "artist_pick", votes_per_user: 3, vote_threshold: 30, credit: "Picked by @handle" },
    },
  ],

  configSchema,
  ConfigEditor,

  entrySchema,
  emptyEntry: (drop) => ({ artist: "", artist_account: null, artist_account_handle: null, reason: "", poster: { ...posterFor(drop.id), style: "night", palette: ["#04201F", "#1F5C58", "#8ED1C6", "#F4F1EA"], type: "grotesk" } }),
  entryText: (payload) => payload.artist,
  termsContext: () => "line-up announcements and posters",

  Create,
  Preview,
  Full,
  RealView,
  Board,
  // The studio sheet: the poster (or the pick on site, in 3D) pinned above the editor; one-row footer.
  studio: true,

  // A remix keeps the pick and the poster; the fan gives their own reason.
  remix: (payload) => ({ ...payload, reason: "", poster: { ...payload.poster, palette: [...payload.poster.palette] } }),
  differs,
  clip,
  feedback,
});
