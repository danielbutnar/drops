"use client";

/**
 * The `song_title` creator and the owner's config editor. The fan names the song (title ideas in
 * the artist's style sit right under the field, ideas.tsx) and designs its cover; the sheet's
 * preview shows the title live on the single's sleeve, which starts as the Drop's own art.
 */
import clsx from "clsx";
import { Dices, ExternalLink, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { stopKaraoke } from "@/drops/types/shared/beat";
import { words } from "@/drops/types/shared/text";
import { FieldLabel, PlayButton, Stepper, fieldClass, toLines } from "@/drops/types/shared/ui";
import type { ConfigEditorProps, CreateProps } from "@/drops/types/types";
import { roles } from "./cover";
import { TitleIdeas } from "./ideas";
import { PALETTES, SHAPES, STYLES, TITLE_MAX_CHARS, TYPE_STYLES, coverFor, detectLang, snippetLines, type Cover, type SongConfig, type SongEntry } from "./model";

const LANG_NAMES: Record<string, string> = { ro: "Romanian", en: "English", es: "Spanish", tr: "Turkish" };
import { useSongPlayer } from "./views";

const SHAPE_LABELS: Record<(typeof SHAPES)[number], string> = {
  circle: "Sun", arch: "Arches", wave: "Waves", ring: "Vinyl", grid: "Board", line: "Line", burst: "Burst", none: "None",
};
const TYPE_LABELS: Record<(typeof TYPE_STYLES)[number], string> = {
  condensed: "Poster", "grotesk-bold": "Bold", "serif-italic": "Italic", mono: "Mono",
};
const STYLE_LABELS: Record<(typeof STYLES)[number], string> = {
  gradient: "Clean", chrome: "Chrome", fog: "Fog", confetti: "Confetti", split: "Split", minimal: "Type only",
};

function Picker<T extends string>({ label, options, labels, value, onChange, testId }: {
  label: string; options: readonly T[]; labels: Record<T, string>; value: string; onChange: (v: T) => void; testId?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-micro uppercase text-ink-2">{label}</span>
      <div role="radiogroup" aria-label={label} className="-mx-gutter flex gap-2 overflow-x-auto px-gutter pb-1">
        {options.map((o) => {
          const on = value.split("+")[0].trim() === o;
          return (
            <button key={o} type="button" role="radio" aria-checked={on} data-testid={testId} onClick={() => onChange(o)}
              className={clsx("h-11 shrink-0 rounded-pill px-4 text-chip transition-colors duration-[180ms]", on ? "bg-ink text-paper" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>
              {labels[o]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Swatch({ colors, on, label, onClick }: { colors: string[]; on: boolean; label: string; onClick: () => void }) {
  const { base, hue, pop } = roles(colors);
  return (
    <button type="button" role="radio" aria-checked={on} aria-label={label} title={label} onClick={onClick} data-testid="song-palette"
      className={clsx("h-11 w-11 shrink-0 rounded-pill transition-transform duration-[120ms] active:scale-[0.94]", on ? "shadow-ring-volt" : "shadow-[inset_0_0_0_1px_var(--line-2)]")}
      style={{ background: `conic-gradient(from 210deg, ${hue} 0 50%, ${pop} 50% 75%, ${base} 75% 100%)` }} />
  );
}

export function Create({ drop, value, onChange, parent, assist }: CreateProps<SongConfig, SongEntry>) {
  const config = drop.config;
  const [shuffles, setShuffles] = useState(0);
  const { playing, toggle } = useSongPlayer(drop, value.title);
  useEffect(() => () => stopKaraoke(), []);
  const setCover = (patch: Partial<Cover>) => onChange({ ...value, cover: { ...value.cover, ...patch } });
  const n = words(value.title).length;
  const dropPalette = Array.isArray(drop.cover?.palette) && (drop.cover.palette as unknown[]).every((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)) ? (drop.cover.palette as string[]).slice(0, 3) : null;
  const palettes = dropPalette ? [{ name: "The Drop's colours", colors: dropPalette }, ...PALETTES] : PALETTES;
  const same = (a: string[], b: string[]) => a.join() .toLowerCase() === b.join().toLowerCase();
  const snippet = snippetLines(config);

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="The song" className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-tag bg-ink px-2 py-1 font-display text-[0.8125rem] leading-4 tracking-[0.04em] text-paper">{config.artist || "The song"}</span>
          {config.working_title ? <span className="font-mono text-mono text-ink-2">WORKING TITLE: {config.working_title.toUpperCase()}</span> : null}
        </div>
        {config.mood_tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {config.mood_tags.map((t) => <span key={t} className="rounded-pill bg-sunken px-2.5 py-1 text-chip text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]">{t}</span>)}
          </div>
        ) : null}
        {snippet.length > 0 ? <div className="border-l-2 border-line pl-3 text-body italic text-ink-2">{snippet.map((l) => <p key={l}>{l}</p>)}</div> : null}
        <label className="flex flex-col gap-1.5">
          <span className="flex items-center justify-between">
            <span className="text-micro uppercase text-volt">Your title</span>
            <span className="nums font-mono text-mono text-ink-2">{n}/{config.title_max_words} WORDS</span>
          </span>
          <input value={value.title} maxLength={TITLE_MAX_CHARS + 20} data-testid="song-title-input" enterKeyHint="done"
            onChange={(e) => onChange({ ...value, title: e.target.value, lang: detectLang(e.target.value) })}
            placeholder={parent ? "Rename it your way" : "Name the song"}
            className={clsx(fieldClass, "h-14 text-input shadow-ring-volt")} />
          <span className="nums flex justify-between font-mono text-mono text-ink-3">
            <span>{value.title.trim() ? LANG_NAMES[detectLang(value.title)] ?? "Title" : "As it will read on the release"}</span>
            <span className={clsx(value.title.trim().length > TITLE_MAX_CHARS && "text-warn")}>{value.title.trim().length}/{TITLE_MAX_CHARS}</span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <PlayButton playing={playing} onClick={toggle} label={config.audio ? "Hear the track" : "Play it on a beat"} testId="song-play" />
          {config.official_link ? (
            <a href={config.official_link} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-11 items-center gap-1.5 text-chip text-ink-2 underline">
              Listen to {config.artist || "the artist"} <ExternalLink size={14} aria-hidden />
            </a>
          ) : null}
        </div>
      </section>

      <TitleIdeas drop={drop} value={value} onChange={onChange} assist={assist} />

      <section aria-label="The cover" className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-title">Design the cover</h3>
          <button type="button" data-testid="song-shuffle"
            onClick={() => { const next = shuffles + 1; setShuffles(next); onChange({ ...value, cover: coverFor(value.title || drop.id, next) }); }}
            className="inline-flex h-11 items-center gap-2 rounded-pill bg-sunken px-4 text-chip shadow-[inset_0_0_0_1px_var(--line-2)] active:scale-[0.97]">
            <Dices size={18} aria-hidden /> Shuffle
          </button>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-micro uppercase text-ink-2">Colours</span>
          <div role="radiogroup" aria-label="Colours" className="-mx-gutter flex gap-2.5 overflow-x-auto px-gutter py-1">
            {palettes.map((p) => <Swatch key={p.name} label={p.name} colors={p.colors} on={same(p.colors, value.cover.palette)} onClick={() => setCover({ palette: [...p.colors] })} />)}
          </div>
        </div>
        <Picker label="Shape" options={SHAPES} labels={SHAPE_LABELS} value={value.cover.shape} onChange={(shape) => setCover({ shape })} testId="song-shape" />
        <Picker label="Lettering" options={TYPE_STYLES} labels={TYPE_LABELS} value={value.cover.type_style} onChange={(type_style) => setCover({ type_style })} />
        <Picker label="Finish" options={STYLES} labels={STYLE_LABELS} value={value.cover.style} onChange={(style) => setCover({ style })} />
        <label className="flex flex-col gap-1">
          <span className="flex justify-between text-micro uppercase text-ink-2"><span>Grain</span><span className="font-mono">{Math.round(value.cover.grain * 100)}%</span></span>
          <input type="range" min={0} max={100} step={5} value={Math.round(value.cover.grain * 100)} onChange={(e) => setCover({ grain: Number(e.target.value) / 100 })}
            aria-label="Grain" className="h-11 accent-[var(--volt)]" />
        </label>
      </section>
    </div>
  );
}

export function ConfigEditor({ value, onChange }: ConfigEditorProps<SongConfig>) {
  const v: SongConfig = { ...value, mood_tags: value.mood_tags ?? [] };
  const set = (patch: Partial<SongConfig>) => onChange({ ...v, ...patch });
  const [tag, setTag] = useState("");
  const addTag = () => {
    const t = tag.trim();
    if (t !== "" && v.mood_tags.length < 8 && !v.mood_tags.includes(t)) set({ mood_tags: [...v.mood_tags, t] });
    setTag("");
  };
  const snippet = Array.isArray(v.lyric_snippet) ? v.lyric_snippet.join("\n") : v.lyric_snippet ?? "";
  return (
    <div className="flex flex-col gap-4" data-testid="song-config">
      <div className="grid grid-cols-2 gap-3">
        <FieldLabel label="Artist">
          <input value={v.artist ?? ""} maxLength={80} onChange={(e) => set({ artist: e.target.value })} data-testid="song-config-artist" className={clsx(fieldClass, "h-12 text-body")} />
        </FieldLabel>
        <FieldLabel label="Working title">
          <input value={v.working_title ?? ""} maxLength={80} onChange={(e) => set({ working_title: e.target.value })} className={clsx(fieldClass, "h-12 text-body")} />
        </FieldLabel>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-ink-2">Mood tags (fans see them; the mood check uses them)</span>
        <div className="flex flex-wrap gap-2">
          {v.mood_tags.map((t) => (
            <button key={t} type="button" onClick={() => set({ mood_tags: v.mood_tags.filter((x) => x !== t) })} aria-label={`Remove ${t}`}
              className="inline-flex h-11 items-center gap-1.5 rounded-pill bg-sunken px-3 text-chip shadow-[inset_0_0_0_1px_var(--line-2)]">
              {t} <X size={14} aria-hidden />
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input value={tag} maxLength={30} onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }}
            aria-label="New mood tag" data-testid="song-config-tag" className={clsx(fieldClass, "h-12 min-w-0 flex-1 text-body")} />
          <button type="button" onClick={addTag} className="inline-flex h-12 items-center gap-1.5 rounded-pill bg-sunken px-4 text-chip"><Plus size={16} aria-hidden /> Add</button>
        </div>
      </div>
      <FieldLabel label="A few words about the song fans can see (optional, your own)">
        <textarea value={snippet} rows={2} onChange={(e) => set({ lyric_snippet: toLines(e.target.value) })} className={clsx(fieldClass, "resize-none py-3 text-body")} />
      </FieldLabel>
      <FieldLabel label="Official link (optional)">
        <input type="url" inputMode="url" value={v.official_link ?? ""} maxLength={300} onChange={(e) => set({ official_link: e.target.value })} className={clsx(fieldClass, "h-12 text-body")} />
      </FieldLabel>
      <Stepper label="Most words in a title" value={v.title_max_words ?? 6} min={1} max={12} onChange={(title_max_words) => set({ title_max_words })} />
      <Stepper label="Tempo for the preview beat" value={v.bpm ?? 96} min={60} max={180} onChange={(bpm) => set({ bpm })} suffix="bpm" />
    </div>
  );
}
