"use client";

/** The `design` creator (a sign studio: only the dimensions the owner opened) and the config editor. */
import clsx from "clsx";
import { Dices, Lock } from "lucide-react";
import { useState, type ReactNode } from "react";
import { FieldLabel, Stepper, fieldClass } from "@/drops/types/shared/ui";
import type { ConfigEditorProps, CreateProps } from "@/drops/types/types";
import { ANIMATIONS, DIMENSIONS, LETTERING, PALETTES, PATTERNS, SHAPES, designFor, type DesignConfig, type DesignEntry } from "./model";
import { label } from "./views";

function Chips({ title, options, value, onChange, testId }: { title: string; options: readonly string[]; value: string; onChange: (v: string) => void; testId?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-micro uppercase text-ink-2">{title}</span>
      <div role="radiogroup" aria-label={title} className="-mx-gutter flex gap-2 overflow-x-auto px-gutter pb-1">
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o} data-testid={testId} onClick={() => onChange(o)}
            className={clsx("h-11 shrink-0 rounded-pill px-4 text-chip transition-colors duration-[180ms]", value === o ? "bg-ink text-paper" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>
            {label(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

function Slider({ title, value, min, max, step, onChange, format }: { title: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void; format: (n: number) => string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between text-micro uppercase text-ink-2"><span>{title}</span><span className="font-mono">{format(value)}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={title} className="h-11 accent-[var(--volt)]" />
    </label>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 border-t border-line pt-4">
      <h3 className="font-display text-[1.25rem] uppercase leading-6">{title}</h3>
      {children}
    </section>
  );
}

type ColorKey = "background" | "primary" | "accent" | "glow";
const COLOR_LABELS: Record<ColorKey, string> = { background: "Sky", primary: "Letters", accent: "Shape", glow: "Glow" };

export function Create({ drop, value, onChange, parent }: CreateProps<DesignConfig, DesignEntry>) {
  const config = drop.config;
  const open = new Set(config.open);
  const [shuffles, setShuffles] = useState(0);
  const set = <K extends keyof DesignEntry>(key: K, patch: Partial<DesignEntry[K]>) => onChange({ ...value, [key]: { ...(value[key] as object), ...patch } });
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Your design" className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-tag bg-ink px-2 py-1 font-display text-[0.8125rem] uppercase leading-4 tracking-[0.04em] text-paper">
            <Lock size={12} aria-hidden /> {config.locked.text} · {config.locked.aspect}
          </span>
          <span className="text-caption text-ink-2">{config.object}</span>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-micro uppercase text-volt">Name your design</span>
          <input value={value.name} maxLength={40} data-testid="design-name" onChange={(e) => onChange({ ...value, name: e.target.value })}
            placeholder={parent ? `Your take on „${parent.name}”` : "Orbit Pulse, Black Sea Line…"}
            className={clsx(fieldClass, "h-14 text-input shadow-ring-volt")} />
        </label>
        <button type="button" data-testid="design-shuffle"
          onClick={() => { const n = shuffles + 1; setShuffles(n); const d = designFor(value.name || drop.id, n); onChange({ ...d, name: value.name, animation: value.animation }); }}
          className="inline-flex h-11 items-center gap-2 self-start rounded-pill bg-sunken px-4 text-chip shadow-[inset_0_0_0_1px_var(--line-2)] active:scale-[0.97]">
          <Dices size={18} aria-hidden /> Shuffle a look
        </button>
      </section>

      {open.has("colors") ? (
        <Panel title="Colours">
          <div role="radiogroup" aria-label="Palettes" className="-mx-gutter flex gap-2.5 overflow-x-auto px-gutter py-1">
            {PALETTES.map((p) => {
              const on = (["background", "primary", "accent", "glow"] as const).every((k) => p.colors[k].toLowerCase() === value.colors[k].toLowerCase());
              return (
                <button key={p.name} type="button" role="radio" aria-checked={on} aria-label={p.name} title={p.name} data-testid="design-palette" onClick={() => onChange({ ...value, colors: { ...p.colors, gradient: null } })}
                  className={clsx("h-11 w-11 shrink-0 rounded-pill", on ? "shadow-ring-volt" : "shadow-[inset_0_0_0_1px_var(--line-2)]")}
                  style={{ background: `conic-gradient(from 200deg, ${p.colors.primary} 0 40%, ${p.colors.accent} 40% 65%, ${p.colors.background} 65% 100%)` }} />
              );
            })}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(COLOR_LABELS) as ColorKey[]).slice(0, config.palette_limit).map((k) => (
              <label key={k} className="flex flex-col items-center gap-1">
                <input type="color" value={value.colors[k]} onChange={(e) => set("colors", { [k]: e.target.value } as Partial<DesignEntry["colors"]>)}
                  aria-label={COLOR_LABELS[k]} className="h-11 w-full cursor-pointer rounded-field bg-sunken p-1" />
                <span className="text-caption text-ink-2">{COLOR_LABELS[k]}</span>
              </label>
            ))}
          </div>
        </Panel>
      ) : null}

      {open.has("shape") ? (
        <Panel title="Shape">
          <Chips title="Shape" options={SHAPES} value={value.shape.kind} onChange={(kind) => set("shape", { kind })} testId="design-shape" />
          {value.shape.kind === "ellipse_ring" ? (
            <Slider title="Ring tilt" value={value.shape.tilt_deg} min={-30} max={30} step={1} onChange={(tilt_deg) => set("shape", { tilt_deg })} format={(n) => `${n}°`} />
          ) : null}
          {value.shape.kind !== "none" ? <Slider title="Line weight" value={value.shape.stroke} min={2} max={12} step={1} onChange={(stroke) => set("shape", { stroke })} format={(n) => `${n}`} /> : null}
        </Panel>
      ) : null}

      {open.has("lettering") ? (
        <Panel title="Lettering">
          <Chips title="Lettering" options={LETTERING} value={value.lettering.style} onChange={(style) => set("lettering", { style })} testId="design-lettering" />
          <Slider title="Spacing" value={Math.round(value.lettering.tracking * 100)} min={-4} max={36} step={1} onChange={(n) => set("lettering", { tracking: n / 100 })} format={(n) => `${n}`} />
          <label className="flex min-h-11 items-center gap-3 text-body">
            <input type="checkbox" checked={value.lettering.outline} onChange={(e) => set("lettering", { outline: e.target.checked })} className="h-5 w-5 accent-[var(--volt)]" />
            Outline letters (neon tube)
          </label>
        </Panel>
      ) : null}

      {open.has("pattern") ? (
        <Panel title="Pattern">
          <Chips title="Pattern" options={PATTERNS} value={value.pattern.kind} onChange={(kind) => set("pattern", { kind })} testId="design-pattern" />
          {value.pattern.kind !== "none" ? <Slider title="Density" value={Math.round(value.pattern.density * 100)} min={5} max={100} step={5} onChange={(n) => set("pattern", { density: n / 100 })} format={(n) => `${n}%`} /> : null}
        </Panel>
      ) : null}

      {open.has("animation") ? (
        <Panel title="Light">
          <Chips title="Animation" options={config.animation_options} value={value.animation.kind} testId="design-animation"
            onChange={(kind) => set("animation", { kind, bpm: kind === "bpm_sync" ? value.animation.bpm ?? 124 : null, audio_reactive: false })} />
          {value.animation.kind === "bpm_sync" ? (
            <Stepper label="Beat" value={value.animation.bpm ?? 124} min={60} max={180} onChange={(bpm) => set("animation", { bpm })} suffix="bpm" />
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}

export function ConfigEditor({ value, onChange }: ConfigEditorProps<DesignConfig>) {
  const v: DesignConfig = { ...value, open: value.open ?? [...DIMENSIONS], animation_options: value.animation_options ?? [...ANIMATIONS] };
  const set = (patch: Partial<DesignConfig>) => onChange({ ...v, ...patch });
  const toggle = <T extends string>(list: readonly T[], item: T): T[] => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  return (
    <div className="flex flex-col gap-4" data-testid="design-config">
      <FieldLabel label="What fans design (e.g. Entrance sign, 14 m wide, LED)">
        <input value={v.object ?? ""} maxLength={120} onChange={(e) => set({ object: e.target.value })} data-testid="design-config-object" className={clsx(fieldClass, "h-12 text-body")} />
      </FieldLabel>
      <div className="grid grid-cols-2 gap-3">
        <FieldLabel label="Locked text">
          <input value={v.locked?.text ?? ""} maxLength={24} onChange={(e) => set({ locked: { ...v.locked, text: e.target.value } })} data-testid="design-config-text" className={clsx(fieldClass, "h-12 text-body")} />
        </FieldLabel>
        <FieldLabel label="Shape of the object">
          <select value={v.locked?.aspect ?? "5:1"} onChange={(e) => set({ locked: { ...v.locked, aspect: e.target.value } })} className={clsx(fieldClass, "h-12 text-body")}>
            {["5:1", "4:1", "3:1", "2:1", "1:1"].map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </FieldLabel>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-ink-2">What fans may change (the rest stays yours)</span>
        <div className="flex flex-wrap gap-2">
          {DIMENSIONS.map((d) => {
            const on = v.open.includes(d);
            return (
              <button key={d} type="button" aria-pressed={on} onClick={() => set({ open: toggle(v.open, d) })}
                className={clsx("h-11 rounded-pill px-4 text-chip capitalize", on ? "bg-ink text-paper" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>{d === "colors" ? "Colours" : d}</button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-ink-2">Light effects allowed</span>
        <div className="flex flex-wrap gap-2">
          {ANIMATIONS.map((a) => {
            const on = v.animation_options.includes(a);
            return (
              <button key={a} type="button" aria-pressed={on} onClick={() => set({ animation_options: toggle(v.animation_options, a) })}
                className={clsx("h-11 rounded-pill px-4 text-chip", on ? "bg-ink text-paper" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>{label(a)}</button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
