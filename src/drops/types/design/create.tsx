"use client";

/**
 * The `design` studio editor: a name, then one zone at a time (Look, Letters, Shape, Pattern,
 * Light), only for what the owner opened. Every choice is a picture of itself; the 3D stage above
 * shows it on the real object, and the camera moves to the part being worked on.
 */
import clsx from "clsx";
import { AlertTriangle, Dices } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { FieldLabel, Stepper, fieldClass } from "@/drops/types/shared/ui";
import type { ConfigEditorProps, CreateProps } from "@/drops/types/types";
import { paintCanvas } from "./face";
import { ensureStudioFonts, faceOf } from "./fonts";
import { GLOBE_PATTERN } from "./globe";
import {
  ANIMATIONS, DIMENSIONS, LETTERING, MODELS, NIGHT, OBJECT_MODELS, PALETTES, PATTERNS, SHAPES,
  applyLook, brighten, designFor, looksFor, readability, wearsLook, type DesignConfig, type DesignEntry, type Look,
} from "./model";
import { LatticeGlyph } from "./sign";
import { studio } from "./studio";
import { label } from "./views";

const SHORT: Record<string, string> = {
  ellipse_ring: "Ring", wave_line: "Wave", arrow: "Arrow", none: "None", concentric_waves: "Ripples", sound_wave: "Sound",
  retro_script: "Script", wide_geometric: "Wide", neon_tube: "Neon", stencil_custom: "Stencil", starfield: "Stars", bulbs: "Bulbs",
  grotesk: "Grotesk", rounded: "Rounded", pulse: "Pulse", orbit: "Orbit", scan: "Scan", wave: "Wave", bpm_sync: "Beat",
};
const short = (k: string) => SHORT[k] ?? label(k);

const ICON: Record<string, ReactNode> = {
  ellipse_ring: <svg viewBox="0 0 44 30" fill="none" stroke="currentColor" strokeWidth="2"><ellipse cx="22" cy="15" rx="19" ry="8" transform="rotate(-12 22 15)" /><rect x="12" y="11" width="20" height="8" rx="1.5" fill="currentColor" stroke="none" opacity=".35" /></svg>,
  wave_line: <svg viewBox="0 0 44 30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 22c4-5 6-5 9.5 0s6 5 9.5 0 6-5 9.5 0 6 5 9.5 0" /><rect x="12" y="7" width="20" height="8" rx="1.5" fill="currentColor" stroke="none" opacity=".35" /></svg>,
  arrow: <svg viewBox="0 0 44 30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M4 9h28V4l9 11-9 11v-5H4z" /></svg>,
  none: <svg viewBox="0 0 44 30" fill="none" stroke="currentColor" strokeWidth="2"><rect x="12" y="11" width="20" height="8" rx="1.5" fill="currentColor" stroke="none" opacity=".35" /><path d="M6 25L38 5" strokeDasharray="3 3" opacity=".6" /></svg>,
  starfield: <svg viewBox="0 0 30 30" fill="currentColor"><circle cx="6" cy="7" r="1.4" /><circle cx="20" cy="5" r="1" /><circle cx="25" cy="14" r="1.6" /><circle cx="11" cy="16" r="1" /><circle cx="17" cy="24" r="1.4" /><circle cx="5" cy="23" r="1" /></svg>,
  sound_wave: <svg viewBox="0 0 30 30" fill="currentColor"><rect x="3" y="12" width="2.4" height="6" rx="1" /><rect x="7.5" y="8" width="2.4" height="14" rx="1" /><rect x="12" y="4" width="2.4" height="22" rx="1" /><rect x="16.5" y="9" width="2.4" height="12" rx="1" /><rect x="21" y="6" width="2.4" height="18" rx="1" /><rect x="25.5" y="11" width="2.4" height="8" rx="1" /></svg>,
  concentric_waves: <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="1.4"><ellipse cx="15" cy="15" rx="5" ry="2.5" /><ellipse cx="15" cy="15" rx="9.5" ry="5" /><ellipse cx="15" cy="15" rx="14" ry="7.5" opacity=".6" /></svg>,
  bulbs: <svg viewBox="0 0 30 30" fill="currentColor"><circle cx="5" cy="6" r="2" /><circle cx="12" cy="6" r="2" /><circle cx="19" cy="6" r="2" opacity=".4" /><circle cx="26" cy="6" r="2" /><circle cx="5" cy="24" r="2" opacity=".4" /><circle cx="12" cy="24" r="2" /><circle cx="19" cy="24" r="2" /><circle cx="26" cy="24" r="2" opacity=".4" /></svg>,
  pnone: <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="1.6" opacity=".6"><path d="M6 24L24 6" strokeDasharray="3 3" /></svg>,
  anone: <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="15" cy="15" r="6" /></svg>,
  pulse: <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="15" cy="15" r="4" fill="currentColor" /><circle cx="15" cy="15" r="9" opacity=".55" /><circle cx="15" cy="15" r="13" opacity=".25" /></svg>,
  orbit: <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="1.8"><ellipse cx="15" cy="15" rx="12" ry="6" transform="rotate(-15 15 15)" /><circle cx="25.5" cy="11.5" r="2.6" fill="currentColor" stroke="none" /></svg>,
  scan: <svg viewBox="0 0 30 30" fill="currentColor"><rect x="4" y="5" width="22" height="20" rx="3" fill="none" stroke="currentColor" strokeWidth="1.6" /><rect x="13" y="5" width="5" height="20" opacity=".7" /></svg>,
  wave: <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 15c3-5 5-5 8 0s5 5 8 0 5-5 8 0" /></svg>,
  bpm_sync: <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 16h5l3-8 4 14 3-9 2 3h7" /></svg>,
};

const RING = "shadow-[inset_0_0_0_2px_var(--ink)]";
type Zone = "look" | "letters" | "shape" | "pattern" | "light";

/** An image button with its caption under it; selected = a bone ring, never a fill. */
function Tile({ on, onClick, caption, sub, testId, value, children, className }: {
  on: boolean; onClick: () => void; caption: string; sub?: string; testId: string; value: string; children: ReactNode; className?: string;
}) {
  return (
    <button type="button" role="radio" aria-checked={on} data-testid={testId} data-value={value} onClick={onClick} className="flex min-w-0 flex-col items-stretch gap-1.5 text-left">
      <span className={clsx("grid w-full place-items-center overflow-hidden rounded-field bg-paper text-ink shadow-1 transition-shadow duration-150", on && RING, className ?? "aspect-[16/10]")}>{children}</span>
      <span className={clsx("truncate text-[0.8125rem] leading-4", on ? "font-semibold text-ink" : "text-ink-2")}>{caption}</span>
      {sub ? <span className="-mt-1 truncate text-caption text-ink-3">{sub}</span> : null}
    </button>
  );
}

function Group({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-micro uppercase text-ink-2">{title}</span>
      <div role="radiogroup" aria-label={title} className={clsx("grid gap-2", className)}>{children}</div>
    </div>
  );
}

/** A native range, with the value in words and optional end labels. */
function Slider({ title, value, min, max, step, onChange, words, ends, testId }: {
  title: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void; words: string; ends?: [string, string]; testId?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between gap-3"><span className="text-micro uppercase text-ink-2">{title}</span><span className="nums text-[0.875rem] font-semibold text-ink">{words}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} data-testid={testId} onChange={(e) => onChange(Number(e.target.value))} aria-label={title} aria-valuetext={words} className="h-11 accent-[var(--ink)]" />
      {ends ? <span className="-mt-2 flex justify-between text-caption text-ink-3"><span>{ends[0]}</span><span>{ends[1]}</span></span> : null}
    </label>
  );
}

/** A look as a little painted face (the same renderer as the 3D face). */
function LookTile({ look, text, on, onPick }: { look: Look; text: string; on: boolean; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const d: DesignEntry = applyLook(designFor("look"), look, DIMENSIONS);
    let dead = false;
    paintCanvas(c, d, text);
    ensureStudioFonts().then(() => { if (!dead) paintCanvas(c, d, text); });
    return () => { dead = true; };
  }, [look, text]);
  return (
    <Tile on={on} onClick={onPick} caption={look.name} sub={`${short(look.lettering)} · ${short(look.shape)}`} testId="design-look" value={look.name} className="h-auto p-1">
      <canvas ref={ref} aria-hidden className="h-11 w-full rounded-[10px]" />
    </Tile>
  );
}

export function Create({ drop, value, onChange, parent }: CreateProps<DesignConfig, DesignEntry>) {
  const config = drop.config;
  const model = config.model;
  const M = MODELS[model];
  const globe = model === "globe";
  const open = new Set(config.open);
  const zones: [Zone, string][] = [];
  if (open.has("colors") || open.has("shape") || open.has("lettering") || open.has("pattern")) zones.push(["look", "Look"]);
  if (open.has("lettering")) zones.push(["letters", "Letters"]);
  if (open.has("shape")) zones.push(["shape", globe ? "Ring" : "Shape"]);
  if (open.has("pattern")) zones.push(["pattern", globe ? "Lattice" : "Pattern"]);
  if (open.has("animation")) zones.push(["light", "Light"]);
  const [zone, setZone] = useState<Zone>(zones[0]?.[0] ?? "look");
  const [shuffles, setShuffles] = useState(0);
  const [well, setWell] = useState<keyof DesignEntry["colors"] | null>(null);
  const set = <K extends keyof DesignEntry>(key: K, patch: Partial<DesignEntry[K]>) => onChange({ ...value, [key]: { ...(value[key] as object), ...patch } });
  const text = config.locked.text;
  const looks = looksFor(model);
  const look = looks.find((l) => wearsLook(value, l));
  const palette = PALETTES.find((p) => (["background", "primary", "accent", "glow"] as const).every((k) => p.colors[k].toLowerCase() === value.colors[k].toLowerCase()));
  const readable = readability(value) >= 3;

  const pickZone = (z: Zone) => {
    setZone(z);
    // The camera follows the job: one move per tab change.
    if (z === "letters") studio.set({ shot: "close" });
    else if (z === "light") studio.set({ time: "night", note: "Night, to show the light" });
    else studio.set({ shot: "hero" });
  };
  const val: Record<Zone, string> = {
    look: look?.name ?? palette?.name ?? "Custom",
    letters: short(value.lettering.style),
    shape: short(value.shape.kind),
    pattern: globe ? GLOBE_PATTERN[value.pattern.kind] ?? short(value.pattern.kind) : short(value.pattern.kind),
    light: value.animation.kind === "bpm_sync" ? `${value.animation.bpm ?? 124} BPM` : value.animation.kind === "none" ? "Steady" : short(value.animation.kind),
  };
  const wells: [keyof DesignEntry["colors"], string][] = (["background", "primary", "accent", "glow"] as const).map((k, i) => [k, M.wells[i]]);
  const spacing = Math.round(value.lettering.tracking * 100);

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-micro uppercase text-ink-2">Name your design</span>
        <span className="flex gap-2">
          <input value={value.name} maxLength={40} data-testid="design-name" onChange={(e) => onChange({ ...value, name: e.target.value })}
            placeholder={parent ? `Your take on „${parent.name}”` : globe ? "Pink Planet, Night Lattice…" : "Orbit Pulse, Black Sea Line…"}
            className={clsx(fieldClass, "h-14 min-w-0 flex-1 text-input")} />
          <button type="button" data-testid="design-shuffle" aria-label="Shuffle a look"
            onClick={() => { const n = shuffles + 1; setShuffles(n); const d = designFor(value.name || drop.id, n); onChange({ ...d, name: value.name, animation: value.animation }); }}
            className="grid size-14 shrink-0 place-items-center rounded-field bg-paper text-ink shadow-1 active:scale-[0.97]">
            <Dices size={22} aria-hidden />
          </button>
        </span>
      </label>

      {zones.length > 0 ? (
        <div className="sticky top-0 z-10 -mx-gutter bg-surface px-gutter py-2 lg:-mx-6 lg:px-6">
          <div role="tablist" aria-label="What to design" className="grid gap-1 rounded-card bg-paper p-1 shadow-1" style={{ gridTemplateColumns: `repeat(${zones.length}, minmax(0, 1fr))` }}>
            {zones.map(([k, l]) => {
              const on = zone === k;
              return (
                <button key={k} type="button" role="tab" aria-selected={on} data-testid="design-zone" data-zone={k} onClick={() => pickZone(k)}
                  className={clsx("flex min-h-[52px] min-w-0 flex-col items-center justify-center rounded-field px-1", on && "bg-raised shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                  <span className={clsx("text-[0.875rem] font-semibold leading-5", on ? "text-ink" : "text-ink-2")}>{l}</span>
                  <span className={clsx("max-w-full truncate text-[0.75rem] leading-4", on ? "text-ink-2" : "text-ink-3")}>{val[k]}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div role="tabpanel" aria-label={zones.find(([k]) => k === zone)?.[1]} className="flex flex-col gap-5">
        {zone === "look" ? (
          <>
            <Group title="Start from a look" className="grid-cols-2">
              {looks.map((l) => <LookTile key={l.name} look={l} text={text} on={look === l} onPick={() => onChange({ ...applyLook(value, l, config.open), name: value.name })} />)}
            </Group>
            {open.has("colors") ? (
              <>
                <Group title="Colours" className="grid-cols-6">
                  {PALETTES.map((p) => {
                    const on = palette === p;
                    return (
                      <button key={p.name} type="button" role="radio" aria-checked={on} aria-label={p.name} data-testid="design-palette" onClick={() => onChange({ ...value, colors: { ...p.colors, gradient: null } })}
                        className="flex min-w-0 flex-col items-center gap-1">
                        <span className={clsx("size-12 rounded-pill sm:size-14", on ? "shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--ink)]" : "shadow-[inset_0_0_0_1px_var(--line-2)]")}
                          style={{ background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,.35), transparent 45%), conic-gradient(from 200deg, ${p.colors.primary} 0 40%, ${p.colors.accent} 40% 65%, ${p.colors.background} 65% 100%)` }} />
                        <span className={clsx("max-w-full truncate text-[0.8125rem]", on ? "font-semibold text-ink" : "text-ink-2")}>{p.name}</span>
                      </button>
                    );
                  })}
                </Group>
                <div className="flex flex-col gap-2">
                  <span className="text-micro uppercase text-ink-2">Fine-tune one colour</span>
                  <div className="grid grid-cols-4 gap-2">
                    {wells.slice(0, Math.max(2, config.palette_limit)).map(([k, l]) => (
                      <button key={k} type="button" aria-expanded={well === k} data-testid="design-well" data-well={k} onClick={() => setWell(well === k ? null : k)}
                        className={clsx("flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-field bg-paper px-1.5 text-[0.8125rem] text-ink shadow-1", well === k && RING)}>
                        <i aria-hidden className="size-[18px] shrink-0 rounded-pill shadow-[inset_0_0_0_1px_var(--line-2)]" style={{ background: value.colors[k] as string }} />
                        <span className="truncate">{l}</span>
                      </button>
                    ))}
                  </div>
                  {well ? (
                    <div role="radiogroup" aria-label={`${wells.find(([k]) => k === well)?.[1]} colour`} className="grid grid-cols-6 justify-items-center gap-2 pt-1">
                      {NIGHT.map((c) => {
                        const on = String(value.colors[well]).toLowerCase() === c.toLowerCase();
                        return (
                          <button key={c} type="button" role="radio" aria-checked={on} aria-label={c} data-testid="design-swatch" onClick={() => set("colors", { [well]: c } as Partial<DesignEntry["colors"]>)}
                            className={clsx("size-8 rounded-pill", on ? "shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--ink)]" : "shadow-[inset_0_0_0_1px_var(--line-2)]")} style={{ background: c }} />
                        );
                      })}
                    </div>
                  ) : null}
                </div>
                {!readable ? (
                  <div className="flex items-center gap-2 rounded-field bg-paper p-3 shadow-1">
                    <AlertTriangle size={18} className="shrink-0 text-warn" aria-hidden />
                    <span className="min-w-0 flex-1 text-[0.875rem] text-ink">Hard to read {M.from}</span>
                    <Button size="sm" variant="secondary" data-testid="design-fix-readable" onClick={() => onChange({ ...value, colors: brighten(value.colors) })}>Brighten the letters</Button>
                  </div>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}

        {zone === "letters" ? (
          <>
            <Group title="Lettering" className="grid-cols-3">
              {LETTERING.map((k) => {
                const f = faceOf(k);
                return (
                  <Tile key={k} on={value.lettering.style === k} onClick={() => set("lettering", { style: k })} caption={label(k)} testId="design-lettering" value={k}>
                    <span className="max-w-full truncate px-1 text-[1.0625rem]" style={{ fontFamily: f.family, fontWeight: f.weight }}>{f.script ? text.charAt(0) + text.slice(1).toLowerCase() : text}</span>
                  </Tile>
                );
              })}
            </Group>
            <Slider title="Spacing" value={spacing} min={-4} max={36} step={1} onChange={(n) => set("lettering", { tracking: n / 100 })}
              words={spacing < 6 ? "Tight" : spacing < 20 ? "Even" : "Airy"} ends={["Tight", "Airy"]} testId="design-spacing" />
            <button type="button" role="switch" aria-checked={value.lettering.outline} data-testid="design-outline" onClick={() => set("lettering", { outline: !value.lettering.outline })}
              className="flex min-h-11 items-center gap-3 text-left">
              <span aria-hidden className={clsx("relative h-7 w-12 shrink-0 rounded-pill transition-colors", value.lettering.outline ? "bg-ink" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                <span className={clsx("absolute top-1 size-5 rounded-pill transition-[left]", value.lettering.outline ? "left-6 bg-paper" : "left-1 bg-ink-3")} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-[0.9375rem] font-semibold text-ink">Tube outline</span>
                <span className="text-caption text-ink-2">Only the edges light up, like glass neon</span>
              </span>
            </button>
          </>
        ) : null}

        {zone === "shape" ? (
          <>
            <Group title={globe ? "The ring through the globe" : "Shape"} className="grid-cols-4">
              {SHAPES.map((k) => (
                <Tile key={k} on={value.shape.kind === k} onClick={() => set("shape", { kind: k })} caption={globe && k === "ellipse_ring" ? "Tilted" : globe && k !== "none" ? short(k) : short(k)} testId="design-shape" value={k}>
                  <span className="block w-3/4">{ICON[k]}</span>
                </Tile>
              ))}
            </Group>
            {value.shape.kind === "ellipse_ring" ? (
              <Slider title="Tilt" value={value.shape.tilt_deg} min={-30} max={30} step={1} onChange={(tilt_deg) => set("shape", { tilt_deg })} words={`${value.shape.tilt_deg}°`} ends={["−30°", "30°"]} testId="design-tilt" />
            ) : null}
            <Slider title={globe ? "Strut" : "Line"} value={value.shape.stroke} min={2} max={12} step={1} onChange={(stroke) => set("shape", { stroke })}
              words={globe ? `${((0.05 + value.shape.stroke * 0.005) * 200).toFixed(0)} cm` : `${(value.shape.stroke * 0.07).toFixed(2)} m`} ends={["Hairline", "Bold"]} testId="design-stroke" />
          </>
        ) : null}

        {zone === "pattern" ? (
          <>
            <Group title={globe ? "Lattice" : "Pattern"} className="grid-cols-5">
              {PATTERNS.map((k) => (
                <Tile key={k} on={value.pattern.kind === k} onClick={() => set("pattern", { kind: k })} caption={globe ? GLOBE_PATTERN[k] : short(k)} testId="design-pattern" value={k} className="aspect-square">
                  {globe ? <LatticeGlyph pattern={k} density={value.pattern.density} className="w-4/5" /> : <span className="block w-3/5">{ICON[k === "none" ? "pnone" : k]}</span>}
                </Tile>
              ))}
            </Group>
            {value.pattern.kind !== "none" || globe ? (
              <Slider title="Density" value={Math.round(value.pattern.density * 100)} min={5} max={100} step={5} onChange={(n) => set("pattern", { density: n / 100 })}
                words={value.pattern.density < 0.35 ? "Sparse" : value.pattern.density < 0.7 ? "Medium" : "Dense"} ends={["Sparse", "Dense"]} testId="design-density" />
            ) : null}
            {globe ? <p className="text-caption text-ink-2">{value.pattern.kind === "none" ? "Bare struts: the lattice lit from below." : "A bulb at every joint, in your glow colour."}</p> : null}
          </>
        ) : null}

        {zone === "light" ? (
          <>
            <Group title="Light" className="grid-cols-3">
              {config.animation_options.map((k) => (
                <Tile key={k} on={value.animation.kind === k} testId="design-animation" value={k} caption={k === "none" ? "Steady" : label(k)}
                  onClick={() => {
                    set("animation", { kind: k, bpm: k === "bpm_sync" ? value.animation.bpm ?? 124 : null, audio_reactive: false });
                    if (k !== "none") studio.set({ time: "night", note: "Night, to show the light" });
                  }}>
                  <span className="block w-2/5">{ICON[k === "none" ? "anone" : k]}</span>
                </Tile>
              ))}
            </Group>
            {value.animation.kind === "bpm_sync" ? (
              <div className="flex flex-col gap-1">
                <Stepper label="Beat" value={value.animation.bpm ?? 124} min={60} max={180} onChange={(bpm) => set("animation", { bpm })} suffix="BPM" />
                <span className="text-caption text-ink-2">Flashes on every beat of the opening set</span>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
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
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <FieldLabel label="3D object">
          <select value={v.model ?? "sign"} data-testid="design-config-model"
            onChange={(e) => {
              const model = e.target.value as DesignConfig["model"];
              set({ model, ...(model === "globe" && !v.object?.trim() ? { object: "Lattice globe, 18 m, the festival centrepiece" } : {}) });
            }}
            className={clsx(fieldClass, "h-12 text-body")}>
            {OBJECT_MODELS.filter((m) => m !== "stage").map((m) => <option key={m} value={m}>{MODELS[m].label}</option>)}
          </select>
        </FieldLabel>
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
