"use client";

/** The `line` creator (a verse sheet or a screenplay page) and the owner's config editor. */
import clsx from "clsx";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Segmented } from "@/components/ui/Bits";
import { stopKaraoke } from "@/drops/types/shared/beat";
import { countSyllables, syllabify, words } from "@/drops/types/shared/text";
import { BeatStrip, ChoiceChips, FieldLabel, PlayButton, Stepper, fieldClass, toLines, type BeatCell } from "@/drops/types/shared/ui";
import type { ConfigEditorProps, CreateProps } from "@/drops/types/types";
import { LINE_MAX_CHARS, bestRhyme, clean, rhymeSounds, type LineAudio, type LineConfig, type LineEntry } from "./model";
import { useLinePlayer } from "./views";

type GutterState = "plain" | "pending" | "ok";
/** The row's mark: its rhyme letter (or line number). Green once it rhymes, dashed while yours is still to do. */
function Gutter({ mark, state }: { mark: string; state: GutterState }) {
  return (
    <span aria-hidden className={clsx(
      "grid size-[22px] place-items-center rounded-tag font-mono text-[0.6875rem] font-bold leading-none",
      state === "ok" ? "text-ok shadow-[inset_0_0_0_1.5px_var(--ok)]"
        : state === "pending" ? "border-[1.5px] border-dashed border-ink-3 text-ink-2"
          : "text-ink-3 shadow-[inset_0_0_0_1px_var(--line-2)]",
    )}>{mark}</span>
  );
}

const ROW = "grid min-h-10 grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-x-2.5";

/** A real line of the verse: its mark, its words (the rhyming end word underlined), its syllable count. */
function ContextLine({ text, lang, mark, rhymeRow, rhymed }: { text: string; lang: string; mark: string; rhymeRow: boolean; rhymed: boolean }) {
  const syl = countSyllables(text, lang);
  const m = rhymeRow ? text.match(/^(.*?)(\S+?)([^\p{L}\p{N}]*)$/u) : null;
  return (
    <p className={clsx(ROW, "text-body text-ink-2")}>
      <Gutter mark={mark} state={rhymeRow && rhymed ? "ok" : "plain"} />
      <span className="min-w-0 break-words">
        {m ? <>{m[1]}<span className={clsx("underline decoration-2 underline-offset-[5px]", rhymed ? "text-ok decoration-ok" : "decoration-ink-3")}>{m[2]}</span>{m[3]}</> : text}
      </span>
      <span aria-label={`about ${syl} syllables`} className="nums font-mono text-mono text-ink-3">{syl}</span>
    </p>
  );
}

/** The line's syllables, punctuation-only pieces left out; `at` is the index the karaoke steps through. */
function useCells(line: string, lang: string): BeatCell[] {
  return useMemo(() => syllabify(line, lang).map((s, at) => ({ text: s.text, at })).filter((s) => /[\p{L}\p{N}]/u.test(s.text)), [line, lang]);
}

function LyricCreate({ drop, value, onChange, parent }: CreateProps<LineConfig, LineEntry>) {
  const config = drop.config;
  const before = clean(config.lines_before);
  const after = clean(config.lines_after);
  const { playing, toggle, snapshot } = useLinePlayer(drop, value.line);
  const rhyme = config.rhyme_target ? bestRhyme(value.line, config) : null;
  const rhymed = rhyme !== null && (rhyme.kind === "perfect" || rhyme.kind === "near");
  useEffect(() => () => stopKaraoke(), []);
  // The editor grows with the line (up to 90 characters), so the whole line is always in view.
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value.line]);

  // The verse is the editor: the real lines with your row in place, a rhyme letter (or number) and a count each.
  const rows = before.length + 1 + after.length;
  const scheme = (config.rhyme_scheme ?? "").toUpperCase().replace(/[^A-Z]/g, "");
  const letters = scheme.length === rows ? [...scheme] : null;
  const mine = letters?.[before.length] ?? null;
  const markOf = (i: number) => letters?.[i] ?? String(i + 1);
  const cells = useCells(value.line, config.language);
  const n = cells.length;
  const target = config.target_syllables;
  const onBeat = value.line.trim() !== "" && Math.abs(n - target) <= config.syllable_tolerance;
  const bpm = config.audio ? Math.round(config.audio.bpm) : config.bpm;
  const ending = (rhymeSounds(config)[0] ?? "").trim();
  const ghost = config.rhyme_target === "" || ending === "" ? "" : ending.startsWith("-") ? ending : `-${ending}`;
  const status = value.line.trim() === "" ? "WRITE, THEN PLAY" : playing ? (snapshot.phase === "count" ? `COUNT-IN ${snapshot.count}` : "SINGING YOUR LINE") : `${bpm} BPM`;
  const context = (text: string, i: number) => (
    <ContextLine key={`${i}${text}`} text={text} lang={config.language} mark={markOf(i)}
      rhymeRow={config.rhyme_target !== "" && letters !== null && mine !== null && letters[i] === mine} rhymed={rhymed} />
  );

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="The verse" data-testid="line-verse" className="flex flex-col gap-1 rounded-card bg-paper p-4 shadow-1">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="rounded-tag bg-ink px-2 py-1 font-display text-[0.8125rem] leading-4 tracking-[0.04em] text-paper">{config.section || "Your line"}</span>
          {config.song ? <span className="min-w-0 truncate text-caption text-ink-2">{config.song}</span> : null}
          {letters ? <span className="ml-auto font-mono text-mono text-ink-3">{scheme} · {bpm} BPM</span> : null}
        </div>
        {before.map((l, i) => context(l, i))}
        <label className={ROW}>
          <span className="sr-only">Your line</span>
          <Gutter mark={mine ?? String(before.length + 1)} state={!config.rhyme_target ? "plain" : rhymed ? "ok" : "pending"} />
          <textarea ref={field} value={value.line} rows={2} maxLength={LINE_MAX_CHARS} data-testid="line-input" enterKeyHint="send"
            onChange={(e) => onChange({ ...value, line: e.target.value.replace(/[\r\n]+/g, " ") })}
            onKeyDown={(e) => {
              // One line: Enter never breaks it. Enter or Ctrl/⌘+Enter posts (DESKTOP_AUDIT row 28).
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              const submit = e.currentTarget.closest('[data-testid="create-sheet"]')?.querySelector<HTMLButtonElement>('[data-testid="create-submit"]');
              if (submit && !submit.disabled) submit.click();
            }}
            placeholder={parent ? "Rewrite it your way" : "Write your line"}
            className={clsx(fieldClass, "min-w-0 resize-none overflow-hidden px-3 py-2.5 text-[1.1875rem] font-bold leading-6 shadow-ring-focus")} />
          <span aria-live="polite" data-testid="line-count" className={clsx("nums font-mono text-mono", onBeat ? "text-ok" : "text-ink-2")}>{n}/{target}</span>
        </label>
        {after.map((l, j) => context(l, before.length + 1 + j))}
        {/* The beat strip: the line's syllables on the target's beats; the last beat holds the rhyme. */}
        <BeatStrip testId="line-syllables" cells={cells} target={target} tolerance={config.syllable_tolerance} landed={rhymed}
          step={playing && snapshot.phase === "line" ? snapshot.step : -1} ghost={ghost}>
          <PlayButton playing={playing} onClick={toggle} label={config.audio ? "Hear it on the track" : "Hear it on the beat"} testId="line-play" />
          <span className="font-mono text-mono text-ink-2">{status}</span>
          <span className="nums ml-auto font-mono text-mono text-ink-3">{value.line.length}/{LINE_MAX_CHARS}</span>
          <span className="w-full text-caption text-ink-3">
            {config.audio ? `Over the official track „${config.audio.title}”.` : "Our own beat, made in your browser: no samples, no AI music."}
          </span>
          {config.concept_note ? <span className="w-full text-caption text-ink-3">{config.concept_note}</span> : null}
        </BeatStrip>
      </section>

      <FieldLabel label={parent ? "What did you change? (optional)" : "A note for the artist (optional)"} aside={`${value.note.length} / 200`}>
        <textarea value={value.note} maxLength={200} rows={2} data-testid="line-note" onChange={(e) => onChange({ ...value, note: e.target.value })}
          className={clsx(fieldClass, "resize-none py-3 text-body")} />
      </FieldLabel>
    </div>
  );
}

const DELIVERIES = [
  { value: "quietly", label: "quietly" },
  { value: "half-smiling", label: "half-smiling" },
  { value: "deadpan", label: "deadpan" },
  { value: "teasing", label: "teasing" },
  { value: "almost in tears", label: "almost in tears" },
  { value: "shouting", label: "shouting" },
] as const;

function ScriptCreate({ drop, value, onChange, parent }: CreateProps<LineConfig, LineEntry>) {
  const config = drop.config;
  const n = words(value.line).length;
  const character = config.character || "Your character";
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="The scene" className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="rounded-tag bg-ink px-2 py-1 font-display text-[0.8125rem] leading-4 tracking-[0.04em] text-paper">{config.episode || "The scene"}</span>
          {config.production ? <span className="text-caption text-ink-2">{config.production}</span> : null}
        </span>
        {config.scene ? <p className="font-mono text-mono text-ink-2">{config.scene}</p> : null}
        {config.cue.line ? (
          <div className="flex flex-col items-center gap-1 px-2 text-center">
            <span className="text-micro uppercase">{config.cue.character}</span>
            <p className="text-quote">{config.cue.line}</p>
          </div>
        ) : null}
        <div className="flex flex-col items-center gap-1.5 text-center">
          <span className="text-micro uppercase text-volt">{character}{value.delivery ? <span className="normal-case text-ink-2"> ({value.delivery})</span> : null}</span>
          <label className="w-full">
            <span className="sr-only">{character}&rsquo;s line</span>
            <textarea value={value.line} rows={3} maxLength={160} data-testid="line-input"
              onChange={(e) => onChange({ ...value, line: e.target.value.replace(/\n/g, " ") })}
              placeholder={parent ? "Rewrite it your way" : `What does ${character} say?`}
              className={clsx(fieldClass, "w-full resize-none py-3 text-center text-input shadow-ring-volt")} />
          </label>
          <span className={clsx("nums font-mono text-mono", n > 0 && n <= config.max_words ? "text-volt" : "text-ink-2")} aria-live="polite">{n}/{config.max_words} WORDS</span>
        </div>
        {config.character_note ? <p className="text-caption text-ink-2"><span className="font-semibold text-ink">{config.character}:</span> {config.character_note}</p> : null}
      </section>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-ink-2">How does {character} say it? (optional)</span>
        <ChoiceChips label="Delivery" options={DELIVERIES} value={DELIVERIES.some((d) => d.value === value.delivery) ? (value.delivery as (typeof DELIVERIES)[number]["value"]) : null}
          onChange={(v) => onChange({ ...value, delivery: value.delivery === v ? "" : v })} />
      </div>
    </div>
  );
}

export function Create(props: CreateProps<LineConfig, LineEntry>) {
  return props.drop.config.mode === "script" ? <ScriptCreate {...props} /> : <LyricCreate {...props} />;
}

type Track = { path: string; title: string; artist: string; bpm?: number };

/**
 * The artist's official track excerpt under the karaoke (SPEC §10). Tracks are listed by
 * GET /api/media (clip slice: { tracks: [{ path, title, artist, bpm? }] }); without that list
 * the owner can still type the storage path.
 */
function TrackPicker({ value, onChange }: { value: LineAudio | null; onChange: (next: LineAudio | null) => void }) {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [open, setOpen] = useState(value !== null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    fetch("/api/media")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { tracks?: Track[] } | null) => { if (live) setTracks(Array.isArray(data?.tracks) ? data.tracks : []); })
      .catch(() => { if (live) setTracks([]); });
    return () => { live = false; };
  }, [open]);
  const set = (patch: Partial<LineAudio>) =>
    onChange({ title: "", artist: "", path: "", start_s: 0, bpm: 96, ...(value ?? {}), ...patch });
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} data-testid="line-config-audio-open"
        className="flex min-h-11 items-center justify-between gap-3 rounded-field bg-paper px-3 py-2 text-left text-body shadow-1">
        <span>Use the artist&rsquo;s official track</span>
        <span className="font-mono text-mono text-ink-2">OPTIONAL</span>
      </button>
    );
  }
  return (
    <fieldset className="flex flex-col gap-3 rounded-field bg-paper p-3 shadow-1" data-testid="line-config-audio">
      <legend className="sr-only">Official track</legend>
      <span className="text-caption text-ink-2">Official track (optional): a 30-second excerpt of the artist&rsquo;s song instead of our beat</span>
      {tracks && tracks.length > 0 ? (
        <select value={value?.path ?? ""} aria-label="Track"
          onChange={(e) => {
            const t = tracks.find((x) => x.path === e.target.value);
            onChange(t ? { title: t.title, artist: t.artist, path: t.path, start_s: value?.start_s ?? 0, bpm: t.bpm ?? value?.bpm ?? 96 } : null);
          }}
          className={clsx(fieldClass, "h-12 text-body")}>
          <option value="">Our procedural beat</option>
          {tracks.map((t) => <option key={t.path} value={t.path}>{t.artist ? `${t.artist} · ` : ""}{t.title}</option>)}
        </select>
      ) : (
        <FieldLabel label="Track path in event-media (leave empty for our beat)">
          <input value={value?.path ?? ""} maxLength={300} onChange={(e) => (e.target.value.trim() === "" ? onChange(null) : set({ path: e.target.value }))} className={clsx(fieldClass, "h-12 font-mono text-mono")} />
        </FieldLabel>
      )}
      {value ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <FieldLabel label="Track title">
              <input value={value.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} className={clsx(fieldClass, "h-12 text-body")} />
            </FieldLabel>
            <FieldLabel label="Artist">
              <input value={value.artist} maxLength={80} onChange={(e) => set({ artist: e.target.value })} className={clsx(fieldClass, "h-12 text-body")} />
            </FieldLabel>
          </div>
          <Stepper label="Start at (second)" value={Math.round(value.start_s)} min={0} max={600} onChange={(start_s) => set({ start_s })} suffix="s" />
          <Stepper label="Track BPM" value={Math.round(value.bpm)} min={50} max={200} onChange={(bpm) => set({ bpm })} />
        </>
      ) : null}
    </fieldset>
  );
}

const LANGS = [
  { value: "ro", label: "Romanian" },
  { value: "en", label: "English" },
  { value: "mixed", label: "Both" },
] as const;

export function ConfigEditor({ value, onChange }: ConfigEditorProps<LineConfig>) {
  const v: LineConfig = {
    ...value,
    lines_before: value.lines_before ?? [],
    lines_after: value.lines_after ?? [],
    cue: value.cue ?? { character: "", line: "" },
  };
  const set = (patch: Partial<LineConfig>) => onChange({ ...v, ...patch });
  const lang = LANGS.some((l) => l.value === v.language) ? (v.language as "ro" | "en" | "mixed") : "mixed";
  return (
    <div className="flex flex-col gap-4" data-testid="line-config">
      <Segmented label="Kind of line" value={v.mode ?? "lyric"} onChange={(mode) => set({ mode })}
        options={[{ value: "lyric", label: "Song or chant" }, { value: "script", label: "Film or stage" }]} />
      <Segmented label="Language" value={lang} onChange={(language) => set({ language })} options={[...LANGS]} />
      {v.mode !== "script" ? (
        <>
          <FieldLabel label="Song">
            <input value={v.song ?? ""} maxLength={80} onChange={(e) => set({ song: e.target.value })} className={clsx(fieldClass, "h-12 text-body")} />
          </FieldLabel>
          <FieldLabel label="Where the line goes (e.g. Verse 2, line 3)">
            <input value={v.section ?? ""} maxLength={60} onChange={(e) => set({ section: e.target.value })} className={clsx(fieldClass, "h-12 text-body")} />
          </FieldLabel>
          <FieldLabel label="Lines before (one per row, your own words)">
            <textarea value={v.lines_before.join("\n")} rows={2} onChange={(e) => set({ lines_before: toLines(e.target.value) })} data-testid="line-config-before"
              className={clsx(fieldClass, "resize-none py-3 font-serif text-quote")} />
          </FieldLabel>
          <FieldLabel label="Lines after">
            <textarea value={v.lines_after.join("\n")} rows={2} onChange={(e) => set({ lines_after: toLines(e.target.value) })} data-testid="line-config-after"
              className={clsx(fieldClass, "resize-none py-3 font-serif text-quote")} />
          </FieldLabel>
          <Stepper label="Target syllables" value={v.target_syllables ?? 8} min={2} max={30} onChange={(target_syllables) => set({ target_syllables })} />
          <FieldLabel label="Rhymes with (one word)">
            <input value={v.rhyme_target ?? ""} maxLength={40} onChange={(e) => set({ rhyme_target: e.target.value })} data-testid="line-config-rhyme" className={clsx(fieldClass, "h-12 font-serif text-quote")} />
          </FieldLabel>
          <FieldLabel label="Endings that also count (optional, e.g. -ight|-ite)">
            <input value={v.rhyme_sound ?? ""} maxLength={40} onChange={(e) => set({ rhyme_sound: e.target.value })} className={clsx(fieldClass, "h-12 text-body")} />
          </FieldLabel>
          <div className="flex flex-col gap-1.5">
            <span className="flex justify-between text-caption text-ink-2"><span>Tempo</span><span className="nums">{v.bpm ?? 96} bpm</span></span>
            <input type="range" min={60} max={180} step={2} value={v.bpm ?? 96} onChange={(e) => set({ bpm: Number(e.target.value) })} aria-label="Tempo in beats per minute" className="h-11 accent-[var(--volt)]" />
          </div>
          <TrackPicker value={v.audio ?? null} onChange={(audio) => set({ audio })} />
        </>
      ) : (
        <>
          <FieldLabel label="Production">
            <input value={v.production ?? ""} maxLength={80} onChange={(e) => set({ production: e.target.value })} className={clsx(fieldClass, "h-12 text-body")} />
          </FieldLabel>
          <FieldLabel label="Episode or part (optional)">
            <input value={v.episode ?? ""} maxLength={30} onChange={(e) => set({ episode: e.target.value })} className={clsx(fieldClass, "h-12 text-body")} />
          </FieldLabel>
          <FieldLabel label="The scene">
            <textarea value={v.scene ?? ""} maxLength={500} rows={3} onChange={(e) => set({ scene: e.target.value })} className={clsx(fieldClass, "resize-none py-3 text-body")} />
          </FieldLabel>
          <div className="grid grid-cols-2 gap-3">
            <FieldLabel label="Cue: who speaks">
              <input value={v.cue.character} maxLength={40} onChange={(e) => set({ cue: { ...v.cue, character: e.target.value } })} className={clsx(fieldClass, "h-12 text-body")} />
            </FieldLabel>
            <FieldLabel label="Fans write for">
              <input value={v.character ?? ""} maxLength={40} onChange={(e) => set({ character: e.target.value })} data-testid="line-config-character" className={clsx(fieldClass, "h-12 text-body")} />
            </FieldLabel>
          </div>
          <FieldLabel label="The cue line">
            <textarea value={v.cue.line} maxLength={400} rows={2} onChange={(e) => set({ cue: { ...v.cue, line: e.target.value } })} data-testid="line-config-cue" className={clsx(fieldClass, "resize-none py-3 font-serif text-quote")} />
          </FieldLabel>
          <FieldLabel label="About the character (optional)">
            <input value={v.character_note ?? ""} maxLength={200} onChange={(e) => set({ character_note: e.target.value })} className={clsx(fieldClass, "h-12 text-body")} />
          </FieldLabel>
          <Stepper label="Most words" value={v.max_words ?? 12} min={3} max={40} onChange={(max_words) => set({ max_words })} />
        </>
      )}
    </div>
  );
}
