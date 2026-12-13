"use client";

/**
 * `song_title` — "Name the song" (P0, the foundation type and the Room Drop fallback). A fan
 * names the song and designs its cover; the preview is a now-playing card.
 */
import { Disc3 } from "lucide-react";
import { defineDropType } from "@/drops/types/types";
import { ConfigEditor, Create } from "./create";
import { clip, configSchema, coverFromDrop, differs, entrySchema, feedback, type SongConfig, type SongEntry } from "./model";
import { Full, Preview, RealView } from "./views";

export default defineDropType<SongConfig, SongEntry>({
  key: "song_title",
  label: "Name the song",
  verb: "Name it",
  noun: "title",
  blurb: "Fans name the new single and design its cover; the best title goes on the release.",
  icon: Disc3,
  category: "music",
  tier: 0,

  suggestions: [
    {
      title: "Name the HACKSTAGE anthem",
      brief: "Twenty-four hours, one room, one song, no name yet. Give it the title it deserves and design its cover. The room votes; the winning title goes on the official lyric clip, credited to everyone in its chain.",
      config: configSchema.parse({ artist: "The room", working_title: "anthem_v1", mood_tags: ["night", "dance", "friends"], title_max_words: 5, bpm: 120 }),
      rules: { decision: "live_final", votes_per_user: 3, final_min_votes: 5, vote_threshold: 5, credit: "Title by @handle and the room" },
    },
    {
      title: "Name our new single",
      brief: "A slow song about the last night of summer, when everyone pretends they're not leaving tomorrow. It needs a name. Most votes wins and goes on the release.",
      config: configSchema.parse({ artist: "", working_title: "Demo 4", mood_tags: ["summer", "nostalgic", "sea"], title_max_words: 5, bpm: 84 }),
      rules: { decision: "crowd", votes_per_user: 3, vote_threshold: 50, credit: "Title by @handle in the release credits" },
    },
    {
      title: "Name my sunrise track",
      brief: "Seven minutes of melodic house for the moment the sun comes up over the sea. Name it before it comes out. I pick from the top 3.",
      config: configSchema.parse({ artist: "", working_title: "sunrise_v9_FINAL", mood_tags: ["sunrise", "dance", "slow build"], title_max_words: 4, bpm: 124 }),
      rules: { decision: "artist_pick", votes_per_user: 3, vote_threshold: 50, credit: "Title by @handle" },
    },
    {
      title: "Name the album",
      brief: "Eleven songs, one road trip, no name. Fans propose the album title and its cover; we pick from the top 3.",
      config: configSchema.parse({ artist: "", working_title: "LP2", mood_tags: ["city", "night", "love"], title_max_words: 4, bpm: 96 }),
      rules: { decision: "artist_pick", votes_per_user: 3, vote_threshold: 100, credit: "Album title by @handle" },
    },
  ],

  configSchema,
  ConfigEditor,

  entrySchema,
  // A new title starts on the single's own art: the Drop's palette, motif and finish.
  emptyEntry: (drop) => ({ title: "", lang: "", cover: coverFromDrop(drop) }),
  entryText: (payload) => payload.title,
  termsContext: (drop) => `the ${drop.config.artist ? `${drop.config.artist} ` : ""}single's title, artwork and promotion`,

  Create,
  // Title ideas in the artist's style live inside Create (ideas.tsx), so the sheet's Spark row is off.
  ownAi: true,
  // The single's sleeve stays pinned above the editor (wide from 1024 px, cover on the left), so
  // a tried idea shows on the cover without scrolling away from the ideas.
  studio: true,
  Preview,
  Full,
  RealView,

  // A remix keeps the cover and the idea; the fan renames it.
  remix: (payload) => ({ ...payload, cover: { ...payload.cover, palette: [...payload.cover.palette] } }),
  differs,
  clip,
  feedback,
});
