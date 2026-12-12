"use client";

/**
 * `line` — "Write the line" (P0, the hero). Lyric mode: one missing line of a song or chant,
 * checked live for syllables, rhyme and length, and sung back on the app's own beat. Script
 * mode: one line of dialogue for a film, series or stand-up set.
 */
import { PenLine } from "lucide-react";
import { defineDropType } from "@/drops/types/types";
import { Create, ConfigEditor } from "./create";
import { clip, configSchema, differs, entrySchema, feedback, type LineConfig, type LineEntry } from "./model";
import { Full, Preview, RealView } from "./views";

export default defineDropType<LineConfig, LineEntry>({
  key: "line",
  label: "Write the line",
  verb: "Write it",
  noun: "line",
  blurb: "The missing line of a song, a chant or a scene, sung back on the beat as you type.",
  icon: PenLine,
  category: "music",
  tier: 0,

  suggestions: [
    {
      title: "Write the hook of the HACKSTAGE anthem",
      brief: "Twenty-four hours, one room, one song. Write the line that becomes the hook: about 9 syllables, rhyming with „tonight”. The winning hook gets its official lyric clip on Drops, credited to everyone in its chain. If we reach the final, the room decides it on stage.",
      config: configSchema.parse({
        mode: "lyric", language: "mixed", song: "The 24h anthem", section: "Hook, line 2",
        lines_before: ["One room, one song, nobody sleeps tonight,"],
        lines_after: ["twenty-four hours and the song is ours."],
        target_syllables: 9, syllable_tolerance: 1, rhyme_target: "tonight", rhyme_sound: "-ight|-ite", bpm: 120,
      }),
      rules: { decision: "live_final", votes_per_user: 3, final_min_votes: 5, vote_threshold: 5, credit: "Hook by @handle and the room" },
    },
    {
      title: "Write the missing line of my ballad",
      brief: "Verse 2 has one empty line. Write line 3: about 9 syllables, rhyming with „trecut”. I pick from the top 3 and sing it on the record.",
      config: configSchema.parse({
        mode: "lyric", language: "ro", song: "Cheia (working title)", section: "Verse 2, line 3",
        lines_before: ["Am lăsat cheia sub preș, ca-n trecut,", "și-o lumină aprinsă pe raft,"],
        lines_after: ["dar tu nu mai știi drumul spre noi."],
        target_syllables: 9, syllable_tolerance: 1, rhyme_target: "trecut", rhyme_sound: "-ut", bpm: 72,
      }),
      rules: { decision: "artist_pick", votes_per_user: 3, vote_threshold: 50, credit: "Additional lyric by @handle" },
    },
    {
      title: "Write the new stadium chant",
      brief: "One line is missing from the chant for Saturday. About 8 syllables, rhyming with „glas”, loud enough for the whole stand. Most votes wins.",
      config: configSchema.parse({
        mode: "lyric", language: "ro", song: "The derby chant", section: "Line 2",
        lines_before: ["Sus pe gradene, toți într-un glas,"],
        lines_after: ["Hai, hai, hai, până la ultimul pas!"],
        target_syllables: 8, syllable_tolerance: 1, rhyme_target: "glas", rhyme_sound: "-as", bpm: 120,
      }),
      rules: { decision: "crowd", votes_per_user: 3, vote_threshold: 100, credit: "Line by @handle, on the banner" },
    },
    {
      title: "Write the last line of the scene",
      brief: "Episode 4, the last scene before the credits. Write what she answers. The showrunner picks from the top 3 and it gets filmed.",
      config: configSchema.parse({
        mode: "script", language: "en", production: "Low Tide (series)", episode: "Episode 4",
        scene: "EXT. HARBOUR — DAWN. Mara has packed the van. Teo stands by the open door with two coffees he never drinks.",
        character: "Mara", character_note: "Says the true thing only as a joke.",
        cue: { character: "Teo", line: "So that's it? You just drive until the road ends?" },
        max_words: 12,
      }),
      rules: { decision: "artist_pick", votes_per_user: 3, vote_threshold: 50, credit: "Additional dialogue by @handle" },
    },
    {
      title: "Finish my closer",
      brief: "The last joke of my new set needs its punchline. The setup is below; you write the payoff. Most votes wins and I perform it on tour.",
      config: configSchema.parse({
        mode: "script", language: "en", production: "Stand-up set „Fine, Thanks”", scene: "The closer. Mic in hand, lights on the front rows.",
        character: "Dad", cue: { character: "Comedian", line: "I told my dad I'm moving to another country for work. He thought about it for a long time, then he said:" },
        max_words: 14,
      }),
      rules: { decision: "crowd", votes_per_user: 3, vote_threshold: 50, credit: "Punchline by @handle" },
    },
  ],

  configSchema,
  ConfigEditor,

  entrySchema,
  emptyEntry: () => ({ line: "", note: "", delivery: "" }),
  entryText: (payload) => payload.line,
  termsContext: (drop) =>
    drop.config.mode === "script"
      ? `${drop.config.production || "the production"}, its trailers and promotion`
      : `${drop.config.song ? `the song „${drop.config.song}”` : "the song"}, its recordings, performances and promotion (a credit, not a publishing share)`,

  Create,
  Preview,
  Full,
  RealView,

  // A remix keeps the words to rework and drops the note.
  remix: (payload) => ({ line: payload.line, note: "", delivery: payload.delivery }),
  differs,
  clip,
  feedback,
});
