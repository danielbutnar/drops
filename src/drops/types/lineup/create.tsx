"use client";

/** The `lineup` creator (pick an act, say why, print the poster) and the owner's config editor. */
import clsx from "clsx";
import { Check, Dices, Plus, X } from "lucide-react";
import { useState } from "react";
import { FieldLabel, fieldClass } from "@/drops/types/shared/ui";
import type { ConfigEditorProps, CreateProps } from "@/drops/types/types";
import { POSTER_STYLES, POSTER_TYPES, REASON_MAX, STYLE_PALETTES, TYPE_FOR_STYLE, findCandidate, posterFor, styleKey, type LineupConfig, type LineupEntry } from "./model";
import { inks } from "./poster";

const STYLE_LABELS: Record<(typeof POSTER_STYLES)[number], string> = {
  "sunset-gradient": "Sunset", riso: "Riso", brutalist: "Brutalist", "chrome-y2k": "Chrome Y2K", halftone: "Halftone",
};
const TYPE_LABELS: Record<(typeof POSTER_TYPES)[number], string> = {
  condensed: "Poster", grotesk: "Bold", serif: "Italic", mono: "Mono", chrome: "Chrome", script: "Script",
};

function Chips<T extends string>({ label, options, labels, value, onChange, testId }: {
  label: string; options: readonly T[]; labels: Record<T, string>; value: string; onChange: (v: T) => void; testId?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-micro uppercase text-ink-2">{label}</span>
      <div role="radiogroup" aria-label={label} className="-mx-gutter flex gap-2 overflow-x-auto px-gutter pb-1">
        {options.map((o) => {
          const on = value === o;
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

export function Create({ drop, value, onChange, parent }: CreateProps<LineupConfig, LineupEntry>) {
  const config = drop.config;
  const [shuffles, setShuffles] = useState(0);
  const [custom, setCustom] = useState(() => (value.artist && !findCandidate(config, value.artist) ? value.artist : ""));
  const pick = (name: string) => {
    const c = findCandidate(config, name);
    onChange({ ...value, artist: name, artist_account: c?.account ?? null, artist_account_handle: c?.account_handle ?? null });
  };
  const setPoster = (patch: Partial<LineupEntry["poster"]>) => onChange({ ...value, poster: { ...value.poster, ...patch } });
  const style = styleKey(value.poster.style);
  const palettes = STYLE_PALETTES[style];
  const len = value.reason.trim().length;

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="The slot" className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-tag bg-ink px-2 py-1 font-display text-[0.8125rem] leading-4 tracking-[0.04em] text-paper">{config.stage || "Main Stage"}</span>
          {config.slot ? <span className="font-mono text-mono uppercase text-ink-2">{config.slot}</span> : null}
        </div>
        <span className="text-micro uppercase text-volt">Who plays it?</span>
        <div role="radiogroup" aria-label="Pick an act" className="grid grid-cols-2 gap-2">
          {config.candidates.map((c) => {
            const on = value.artist !== "" && value.artist === c.name;
            return (
              <button key={c.name} type="button" role="radio" aria-checked={on} data-testid="lineup-candidate" onClick={() => { setCustom(""); pick(c.name); }}
                className={clsx("relative flex min-h-16 flex-col items-start justify-between gap-1 rounded-field px-3 py-2.5 text-left transition-[background-color,box-shadow] duration-[180ms]",
                  on ? "bg-raised shadow-ring-volt" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                <span className="pr-6 font-display text-[1.25rem] uppercase leading-5">{c.name}</span>
                <span className="text-caption text-ink-2">{c.fictional ? "Fictional act" : "Roster artist"}</span>
                {on ? <Check aria-hidden size={18} strokeWidth={3} className="absolute right-2.5 top-2.5 text-volt" /> : null}
              </button>
            );
          })}
        </div>
        {config.open_suggestions || config.candidates.length === 0 ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-caption text-ink-2">{config.candidates.length ? "Or someone else" : "Your pick"}</span>
            <input value={custom} maxLength={60} data-testid="lineup-artist-input" onChange={(e) => { setCustom(e.target.value); pick(e.target.value); }}
              className={clsx(fieldClass, "h-12 text-body")} />
          </label>
        ) : config.candidate_rule ? <p className="text-caption text-ink-2">{config.candidate_rule}</p> : null}
        <label className="flex flex-col gap-1.5">
          <span className="flex items-center justify-between">
            <span className="text-micro uppercase text-volt">Why them, why then?</span>
            <span className={clsx("nums font-mono text-mono", len > REASON_MAX ? "text-warn" : "text-ink-2")}>{len}/{REASON_MAX}</span>
          </span>
          <textarea value={value.reason} rows={3} maxLength={REASON_MAX + 40} data-testid="lineup-reason"
            onChange={(e) => onChange({ ...value, reason: e.target.value })}
            placeholder={parent ? "Your own reason for the pick" : "The moment you want on that stage"}
            className={clsx(fieldClass, "resize-none py-3 text-body shadow-ring-volt")} />
        </label>
      </section>

      <section aria-label="The poster" className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-title">Print the poster</h3>
          <button type="button" data-testid="lineup-shuffle"
            onClick={() => { const next = shuffles + 1; setShuffles(next); setPoster({ ...posterFor(value.artist || drop.id, config.poster_styles, next), headline: value.poster.headline }); }}
            className="inline-flex h-11 items-center gap-2 rounded-pill bg-sunken px-4 text-chip shadow-[inset_0_0_0_1px_var(--line-2)] active:scale-[0.97]">
            <Dices size={18} aria-hidden /> Shuffle
          </button>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-micro uppercase text-ink-2">Headline (optional)</span>
          <input value={value.poster.headline} maxLength={48} data-testid="lineup-headline" onChange={(e) => setPoster({ headline: e.target.value })}
            placeholder={value.artist ? `${value.artist.toUpperCase()} CLOSES IT` : "LAST SET. FIRST LIGHT."}
            className={clsx(fieldClass, "h-12 text-body uppercase")} />
        </label>
        <Chips label="Print" options={config.poster_styles as (typeof POSTER_STYLES)[number][]} labels={STYLE_LABELS} value={style} testId="lineup-style"
          onChange={(s) => setPoster({ style: s, palette: [...STYLE_PALETTES[s][0]], type: TYPE_FOR_STYLE[s] })} />
        <div className="flex flex-col gap-2">
          <span className="text-micro uppercase text-ink-2">Inks</span>
          <div role="radiogroup" aria-label="Inks" className="flex gap-2.5">
            {palettes.map((p, i) => {
              const on = p.join().toLowerCase() === value.poster.palette.join().toLowerCase();
              const { bg, ink, accent } = inks({ ...value.poster, style, palette: p });
              return (
                <button key={i} type="button" role="radio" aria-checked={on} aria-label={`Inks ${i + 1}`} onClick={() => setPoster({ palette: [...p] })}
                  className={clsx("h-11 w-11 rounded-pill", on ? "shadow-ring-volt" : "shadow-[inset_0_0_0_1px_var(--line-2)]")}
                  style={{ background: `conic-gradient(from 200deg, ${accent} 0 45%, ${ink} 45% 70%, ${bg} 70% 100%)` }} />
              );
            })}
          </div>
        </div>
        <Chips label="Lettering" options={POSTER_TYPES} labels={TYPE_LABELS} value={value.poster.type} onChange={(type) => setPoster({ type })} />
      </section>
    </div>
  );
}

export function ConfigEditor({ value, onChange }: ConfigEditorProps<LineupConfig>) {
  const v: LineupConfig = { ...value, candidates: value.candidates ?? [], poster_styles: value.poster_styles ?? [...POSTER_STYLES] };
  const set = (patch: Partial<LineupConfig>) => onChange({ ...v, ...patch });
  const [name, setName] = useState("");
  const add = () => {
    const n = name.trim();
    if (n !== "" && v.candidates.length < 24 && !findCandidate(v, n)) set({ candidates: [...v.candidates, { name: n, fictional: true }] });
    setName("");
  };
  const field = (label: string, key: "festival" | "location" | "dates" | "stage" | "slot", max: number) => (
    <FieldLabel label={label}>
      <input value={v[key] ?? ""} maxLength={max} onChange={(e) => set({ [key]: e.target.value })} data-testid={`lineup-config-${key}`} className={clsx(fieldClass, "h-12 text-body")} />
    </FieldLabel>
  );
  return (
    <div className="flex flex-col gap-4" data-testid="lineup-config">
      {field("Festival or night", "festival", 80)}
      <div className="grid grid-cols-2 gap-3">
        {field("Where", "location", 80)}
        {field("When", "dates", 60)}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {field("Stage", "stage", 60)}
        {field("Slot (e.g. Sunday, closing set)", "slot", 100)}
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-ink-2">The pool: fans pick only from these acts (your roster or fictional acts)</span>
        <div className="flex flex-wrap gap-2">
          {v.candidates.map((c) => (
            <button key={c.name} type="button" onClick={() => set({ candidates: v.candidates.filter((x) => x.name !== c.name) })} aria-label={`Remove ${c.name}`}
              className="inline-flex h-11 items-center gap-1.5 rounded-pill bg-sunken px-3 text-chip shadow-[inset_0_0_0_1px_var(--line-2)]">
              {c.name} <X size={14} aria-hidden />
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
            aria-label="Add an act" data-testid="lineup-config-candidate" className={clsx(fieldClass, "h-12 min-w-0 flex-1 text-body")} />
          <button type="button" onClick={add} className="inline-flex h-12 items-center gap-1.5 rounded-pill bg-sunken px-4 text-chip"><Plus size={16} aria-hidden /> Add</button>
        </div>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-body">
        <input type="checkbox" checked={v.open_suggestions} onChange={(e) => set({ open_suggestions: e.target.checked })} className="h-5 w-5 accent-[var(--volt)]" />
        Fans may suggest acts outside the pool
      </label>
    </div>
  );
}
