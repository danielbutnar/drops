"use client";

/** The `line` creator (a verse sheet or a screenplay page) and the owner's config editor. */
import clsx from "clsx";
import { useEffect, useMemo } from "react";
import { Segmented } from "@/components/ui/Bits";
import { stopKaraoke } from "@/drops/types/shared/beat";
import { countSyllables, syllabify, words } from "@/drops/types/shared/text";
import { ChoiceChips, FieldLabel, PlayButton, Stepper, fieldClass, toLines } from "@/drops/types/shared/ui";
import type { ConfigEditorProps, CreateProps } from "@/drops/types/types";
import { LINE_MAX_CHARS, bestRhyme, clean, type LineConfig, type LineEntry } from "./model";
import { useLinePlayer } from "./views";

function ContextLine({ text, lang }: { text: string; lang: string }) {
  return (
    <p className="flex items-baseline justify-between gap-3 font-serif text-quote text-ink-2">
      <span>{text}</span>
      <span aria-label={`about ${countSyllables(text, lang)} syllables`} className="nums shrink-0 font-sans text-caption">{countSyllables(text, lang)}</span>
    </p>
  );
}

/** Your syllables landing on the target beats: one box per beat, overflow in amber. */
function SyllableGrid({ line, config, step }: { line: string; config: LineConfig; step: number }) {
  const syllables = useMemo(() => syllabify(line, config.language), [line, config.language]);
  const target = config.target_syllables;
  const slots = Math.max(target, syllables.length);
  const diff = syllables.length - target;
  const onBeat = line.trim() !== "" && Math.abs(diff) <= config.syllable_tolerance;
  return (
    <div className="flex flex-col gap-2" data-testid="line-syllables">
      <div className="flex flex-wrap gap-1" aria-hidden>
        {Array.from({ length: slots }, (_, i) => {
          const s = syllables[i];
          const over = i >= target;
          return (
            <span key={i} className={clsx(
              "flex h-8 min-w-8 items-center justify-center rounded-[10px] px-1.5 font-serif text-[0.875rem] transition-colors duration-[80ms]",
              i === step ? "bg-ink text-surface" : s ? (over ? "bg-warn-soft text-warn" : "bg-surface text-ink shadow-1") : "slot text-ink-2",
            )}>
              {s ? s.text.replace(/[,.;:!?„”"“]+$/g, "") : i + 1}
            </span>
          );
        })}
      </div>
      <p className="nums text-caption text-ink-2" aria-live="polite">
        {line.trim() === "" ? `${target} beats to fill` : `About ${syllables.length} of ${target} syllables${onBeat ? " · on the beat" : diff > 0 ? ` · ${diff} too many` : ` · ${-diff} to go`}`}
      </p>
    </div>
  );
}

function LyricCreate({ drop, value, onChange, parent }: CreateProps<LineConfig, LineEntry>) {
  const config = drop.config;
  const before = clean(config.lines_before);
  const after = clean(config.lines_after);
  const { playing, toggle, snapshot } = useLinePlayer(drop, value.line);
  const rhyme = config.rhyme_target ? bestRhyme(value.line, config) : null;
  const rhymed = rhyme && (rhyme.kind === "perfect" || rhyme.kind === "near");
  useEffect(() => () => stopKaraoke(), []);

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="The verse" className="flex flex-col gap-3 rounded-card bg-paper p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-micro uppercase text-ink-2">{[config.section, config.song].filter(Boolean).join(" · ") || "Your line"}</span>
          {config.rhyme_target ? (
            <span className={clsx("ml-auto rounded-pill px-2.5 py-1 text-chip", rhymed ? "bg-ok-soft text-ok" : "bg-sunken text-ink")}>
              rhymes with „{config.rhyme_target}”
            </span>
          ) : null}
        </div>
        {before.map((l) => <ContextLine key={l} text={l} lang={config.language} />)}
        <label className="flex flex-col gap-1.5">
          <span className="sr-only">Your line</span>
          <textarea value={value.line} rows={2} maxLength={LINE_MAX_CHARS + 30} data-testid="line-input"
            onChange={(e) => onChange({ ...value, line: e.target.value.replace(/\n/g, " ") })}
            placeholder={parent ? "Rewrite it your way" : "Write your line"}
            className={clsx(fieldClass, "resize-none py-3 font-serif text-[1.25rem] leading-7 font-semibold")} />
        </label>
        <SyllableGrid line={value.line} config={config} step={playing && snapshot.phase === "line" ? snapshot.step : -1} />
        {after.map((l) => <ContextLine key={l} text={l} lang={config.language} />)}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <PlayButton playing={playing} onClick={toggle} label={`Hear it on the beat · ${config.bpm} bpm`} testId="line-play" />
        <span className="text-caption text-ink-2">{value.line.trim() === "" ? "Write a line, then play it." : playing ? (snapshot.phase === "count" ? `Count-in… ${snapshot.count}` : "Singing your line") : "Our own beat, made in your browser."}</span>
      </div>

      <FieldLabel label={parent ? "What did you change? (optional)" : "A note for the artist (optional)"} aside={`${value.note.length} / 200`}>
        <textarea value={value.note} maxLength={200} rows={2} data-testid="line-note" onChange={(e) => onChange({ ...value, note: e.target.value })}
          className={clsx(fieldClass, "resize-none py-3 font-serif text-quote")} />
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
      <section aria-label="The scene" className="flex flex-col gap-3 rounded-card bg-paper p-4">
        <span className="text-micro uppercase text-ink-2">{[config.episode, config.production].filter(Boolean).join(" · ") || "The scene"}</span>
        {config.scene ? <p className="font-serif text-body italic text-ink-2">{config.scene}</p> : null}
        {config.cue.line ? (
          <div className="flex flex-col items-center gap-1 px-2 text-center">
            <span className="text-micro uppercase">{config.cue.character}</span>
            <p className="font-serif text-quote">{config.cue.line}</p>
          </div>
        ) : null}
        <div className="flex flex-col items-center gap-1.5 text-center">
          <span className="text-micro uppercase">{character}{value.delivery ? <span className="normal-case text-ink-2"> ({value.delivery})</span> : null}</span>
          <label className="w-full">
            <span className="sr-only">{character}&rsquo;s line</span>
            <textarea value={value.line} rows={3} maxLength={160} data-testid="line-input"
              onChange={(e) => onChange({ ...value, line: e.target.value.replace(/\n/g, " ") })}
              placeholder={parent ? "Rewrite it your way" : `What does ${character} say?`}
              className={clsx(fieldClass, "w-full resize-none py-3 text-center font-serif text-[1.25rem] leading-7 font-semibold")} />
          </label>
          <span className="nums text-caption text-ink-2" aria-live="polite">{n} / {config.max_words} words</span>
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
            <input type="range" min={60} max={180} step={2} value={v.bpm ?? 96} onChange={(e) => set({ bpm: Number(e.target.value) })} aria-label="Tempo in beats per minute" className="h-11 accent-[var(--ink)]" />
          </div>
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
