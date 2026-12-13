"use client";

/**
 * The `merch` creator: garment, colour, print, where it sits, how big. Everything is one tap and
 * the 3D garment above follows each change, so a first-timer has a design in seconds.
 */
import clsx from "clsx";
import { Dices } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FieldLabel, fieldClass } from "@/drops/types/shared/ui";
import type { ConfigEditorProps, CreateProps } from "@/drops/types/types";
import { drawPrintThumb, ensureFonts } from "./garment";
import { useDesignSource, useSourceDesigns, type DesignSource } from "./source";
import { paintCanvas } from "@/drops/types/design/face";
import { ensureStudioFonts } from "@/drops/types/design/fonts";
import { AREAS, AREA_LABEL, DEFAULT_COLORS, GARMENTS, PATTERNS, isDark, type Area, type Garment, type MerchConfig, type MerchEntry, type MerchPrint } from "./model";
import { garmentLabel } from "./views";

/** Print inks (no green or lime, DESIGN §10.2). */
export const INKS = ["#111111", "#F7F5F0", "#FF6B3D", "#1F6F8B", "#FFD166", "#FF2E7E", "#E8D8B8", "#3B1C4A"] as const;
const SIGN_COLORS = ["#1F6F8B", "#FF6B3D", "#FFD166"];
const KIND_LABEL: Record<MerchPrint["kind"], string> = { text: "Lettering", pattern: "Poster art", design_entry: "A fan design" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A real design, painted with the design tool's own face renderer. */
function DesignThumb({ src, on, onClick }: { src: DesignSource; on: boolean; onClick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const paint = () => paintCanvas(c, src.design, src.text);
    paint();
    void ensureStudioFonts().then(paint);
  }, [src]);
  return (
    <button type="button" role="radio" aria-checked={on} data-testid="merch-design" data-value={src.id} onClick={onClick}
      className="flex w-40 shrink-0 flex-col gap-1.5 text-left">
      <canvas ref={ref} aria-hidden className={clsx("block w-full rounded-field", on ? "shadow-[inset_0_0_0_2px_var(--ink)] ring-2 ring-[var(--ink)]" : "")} style={{ aspectRatio: String(src.aspect) }} />
      <span className={clsx("line-clamp-2 text-caption", on ? "font-semibold text-ink" : "text-ink-2")}>{src.label}</span>
    </button>
  );
}

/** One source Drop's top designs; picks the first when the print has none yet. */
function SourceDesigns({ dropId, first, value, onPick }: { dropId: string; first: boolean; value: MerchPrint; onPick: (src: DesignSource) => void }) {
  const { designs } = useSourceDesigns(dropId);
  const want = first && !value.design_entry_ref ? designs[0] : undefined;
  useEffect(() => { if (want) onPick(want); }, [want, onPick]);
  return (
    <>
      {designs.map((src) => <DesignThumb key={src.id} src={src} on={value.design_entry_ref === src.id} onClick={() => onPick(src)} />)}
    </>
  );
}

/** Inks that read on this cloth: light on dark, dark on light. */
export const inksFor = (cloth: string) => (isDark(cloth) ? ["#F7F5F0", "#FFD166", "#FF6B3D"] : ["#111111", "#FF6B3D", "#1F6F8B"]);

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-micro uppercase text-ink-2">{title}</h3>
      {children}
    </section>
  );
}

function Chip({ on, onClick, children, testId, value }: { on: boolean; onClick: () => void; children: ReactNode; testId: string; value?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} data-testid={testId} data-value={value} onClick={onClick}
      className={clsx("h-11 shrink-0 rounded-pill px-4 text-chip transition-colors duration-[180ms]", on ? "bg-ink text-paper" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>
      {children}
    </button>
  );
}

function Swatch({ hex, on, onClick, label, testId }: { hex: string; on: boolean; onClick: () => void; label: string; testId: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} aria-label={label} title={label} data-testid={testId} onClick={onClick}
      className={clsx("h-11 w-11 shrink-0 rounded-pill transition-shadow duration-[180ms]", on ? "shadow-ring-volt" : "shadow-[inset_0_0_0_1.5px_var(--line-2)]")}
      style={{ background: hex }} />
  );
}

function PatternThumb({ entry, name, on, onClick }: { entry: MerchEntry; name: string; on: boolean; onClick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sig = `${name}|${entry.color.hex}|${entry.print.colors.join()}`;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const draw = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      drawPrintThumb(ctx, { ...entry, print: { ...entry.print, kind: "pattern", pattern: name } }, c.width);
    };
    draw();
    void ensureFonts().then(draw);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return (
    <button type="button" role="radio" aria-checked={on} aria-label={name} data-testid="merch-pattern" onClick={onClick}
      className={clsx("flex w-[76px] shrink-0 flex-col items-center gap-1 rounded-field p-1", on ? "shadow-ring-volt" : "")}>
      <canvas ref={ref} width={136} height={136} aria-hidden className="h-[68px] w-[68px] rounded-[12px]" />
      <span className="line-clamp-1 text-[0.6875rem] leading-4 text-ink-2">{name}</span>
    </button>
  );
}

export function shuffleDesign(config: MerchConfig, n: number, current: MerchEntry): MerchEntry {
  const pick = <T,>(list: readonly T[], k: number) => list[Math.abs(k) % list.length];
  const garment = pick(config.garments, n * 7 + 1) as Garment;
  const color = pick(config.colors_allowed, n * 5 + 2);
  const inks = inksFor(color.hex);
  const areas = config.print_areas.filter((a) => garment !== "tank top" || !a.startsWith("sleeve"));
  const kinds = (["pattern", "text", "pattern", "design_entry"] as const).filter((k) => config.print_kinds.includes(k));
  const kind: MerchPrint["kind"] = kinds.length ? pick(kinds, n) : "pattern";
  const LINES = [["ÎNCĂ O VARĂ,", "PLEASE!"], ["COSTINEȘTI", "2027"], ["SUNSET", "CREW"], ["AM FOST", "ACOLO."]];
  const print: MerchPrint = {
    ...current.print,
    kind,
    lines: kind === "text" ? pick(LINES, n) : current.print.lines,
    font: pick(config.fonts, n * 3),
    pattern: kind === "pattern" ? pick(PATTERNS, n * 2 + 1) : current.print.pattern,
    colors: kind === "design_entry" ? SIGN_COLORS : [pick(inks, n), pick(inks, n + 1)],
    personalised: false,
    example: null,
  };
  const area = pick(areas.filter((a) => a === "front_center" || a === "back_full"), n) ?? "front_center";
  return { garment, color, print, placement: [area as Area], scale: 0.75 };
}

export function Create({ drop, value, onChange }: CreateProps<MerchConfig, MerchEntry>) {
  const config = drop.config;
  const [shuffles, setShuffles] = useState(0);
  const set = (patch: Partial<MerchEntry>) => onChange({ ...value, ...patch });
  const setPrint = (patch: Partial<MerchPrint>) => onChange({ ...value, print: { ...value.print, ...patch } });
  // Picking a real design (also done once by the first source when the print has none yet).
  const latest = useRef({ value, onChange });
  useEffect(() => { latest.current = { value, onChange }; });
  const pickDesign = useCallback((src: DesignSource) => {
    const { value: v, onChange: change } = latest.current;
    change({ ...v, print: { ...v.print, design_entry_ref: src.id, design_entry_label: src.label } });
  }, []);
  const sources = config.design_entry_sources.filter((id) => UUID.test(id)).slice(0, 2);
  // "Wear it" from a design entry (?design=<entry id>): that design goes on the garment, once.
  const [wear] = useState(() => {
    if (typeof window === "undefined" || !config.print_kinds.includes("design_entry")) return null;
    const id = new URLSearchParams(window.location.search).get("design");
    return id && UUID.test(id) ? id : null;
  });
  const worn = useDesignSource(wear);
  const wore = useRef(false);
  useEffect(() => {
    if (!worn || wore.current) return;
    wore.current = true;
    const { value: v, onChange: change } = latest.current;
    change({ ...v, print: { ...v.print, kind: "design_entry", design_entry_ref: worn.id, design_entry_label: worn.label, colors: SIGN_COLORS } });
  }, [worn]);
  const kinds = (["text", "pattern", "design_entry"] as const).filter((k) => config.print_kinds.includes(k));
  const areas = config.print_areas.filter((a) => value.garment !== "tank top" || !a.startsWith("sleeve"));
  const lines = value.print.lines.length ? value.print.lines : [""];
  const setLine = (i: number, text: string) => {
    const next = [...lines];
    next[i] = text;
    setPrint({ lines: next.slice(0, 3), personalised: false, example: null });
  };
  const inks = INKS.filter((c) => c.toLowerCase() !== value.color.hex.toLowerCase());

  return (
    <div className="flex flex-col gap-5">
      <button type="button" data-testid="merch-shuffle"
        onClick={() => { const n = shuffles + 1; setShuffles(n); onChange(shuffleDesign(config, n, value)); }}
        className="inline-flex h-11 items-center gap-2 self-start rounded-pill bg-sunken px-4 text-chip shadow-[inset_0_0_0_1px_var(--line-2)] active:scale-[0.97]">
        <Dices size={18} aria-hidden /> Shuffle a design
      </button>

      <Row title="Garment">
        <div role="radiogroup" aria-label="Garment" className="-mx-gutter flex gap-2 overflow-x-auto px-gutter pb-1">
          {config.garments.map((g) => (
            <Chip key={g} on={value.garment === g} testId="merch-garment" value={g}
              onClick={() => set({ garment: g, placement: g === "tank top" ? value.placement.filter((a) => !a.startsWith("sleeve")).concat(value.placement.every((a) => a.startsWith("sleeve")) ? ["front_center"] : []) as Area[] : value.placement })}>
              {garmentLabel(g)}
            </Chip>
          ))}
        </div>
      </Row>

      <Row title={`Colour · ${value.color.name}`}>
        <div role="radiogroup" aria-label="Colour" className="-mx-gutter flex gap-2.5 overflow-x-auto px-gutter py-1">
          {config.colors_allowed.map((c) => (
            <Swatch key={c.hex} hex={c.hex} label={c.name} testId="merch-color" on={c.hex.toLowerCase() === value.color.hex.toLowerCase()}
              onClick={() => {
                // Keep the print readable: if the ink would vanish on the new cloth, swap to one that reads.
                const ink = value.print.colors[0] ?? "#111111";
                const clash = isDark(ink) === isDark(c.hex) && value.print.kind !== "design_entry";
                onChange({ ...value, color: c, print: clash ? { ...value.print, colors: inksFor(c.hex).slice(0, 2) } : value.print });
              }} />
          ))}
        </div>
      </Row>

      <Row title="Print">
        {kinds.length > 1 ? (
          <div role="radiogroup" aria-label="Kind of print" className="-mx-gutter flex gap-2 overflow-x-auto px-gutter pb-1">
            {kinds.map((k) => (
              <Chip key={k} on={value.print.kind === k} testId="merch-print-kind" value={k}
                onClick={() => setPrint({ kind: k, colors: k === "design_entry" ? SIGN_COLORS : inksFor(value.color.hex).slice(0, 2), pattern: k === "pattern" ? value.print.pattern ?? PATTERNS[0] : value.print.pattern })}>
                {KIND_LABEL[k]}
              </Chip>
            ))}
          </div>
        ) : null}

        {value.print.kind === "text" ? (
          <div className="flex flex-col gap-2">
            {[0, 1].map((i) => (
              <input key={i} value={lines[i] ?? ""} maxLength={28} data-testid="merch-line" aria-label={`Line ${i + 1}`}
                placeholder={i === 0 ? "Your words, line 1" : "Line 2 (optional)"}
                onChange={(e) => setLine(i, e.target.value)}
                className={clsx(fieldClass, "h-12 text-input", i === 0 && "shadow-ring-volt")} />
            ))}
            <div role="radiogroup" aria-label="Lettering" className="-mx-gutter flex gap-2 overflow-x-auto px-gutter pb-1">
              {config.fonts.map((f) => <Chip key={f} on={value.print.font === f} testId="merch-font" value={f} onClick={() => setPrint({ font: f })}>{f}</Chip>)}
            </div>
          </div>
        ) : value.print.kind === "pattern" ? (
          <div role="radiogroup" aria-label="Poster art" className="-mx-gutter flex gap-1 overflow-x-auto px-gutter pb-1">
            {PATTERNS.map((p) => <PatternThumb key={p} entry={value} name={p} on={value.print.pattern === p} onClick={() => setPrint({ pattern: p })} />)}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div role="radiogroup" aria-label="Fan design" className="-mx-gutter flex gap-3 overflow-x-auto px-gutter pb-1">
              {sources.map((id, i) => <SourceDesigns key={id} dropId={id} first={i === 0} value={value.print} onPick={pickDesign} />)}
            </div>
            {sources.length === 0 ? <p className="text-caption text-ink-2">No design Drop is linked to this merch yet.</p> : null}
            <label className="flex min-h-11 items-center gap-3 text-body">
              <input type="checkbox" checked={value.print.glow_in_dark} data-testid="merch-glow" onChange={(e) => setPrint({ glow_in_dark: e.target.checked })} className="h-5 w-5 accent-[var(--ink)]" />
              Glow-in-the-dark ink
            </label>
          </div>
        )}

        {value.print.kind !== "design_entry" ? (
          <div className="flex flex-col gap-2">
            <span className="text-caption text-ink-2">Ink{value.print.kind === "pattern" ? "s (tap twice for the second)" : ""}</span>
            <div role="radiogroup" aria-label="Ink" className="-mx-gutter flex gap-2.5 overflow-x-auto px-gutter py-1">
              {inks.map((c) => {
                const first = value.print.colors[0]?.toLowerCase() === c.toLowerCase();
                const second = value.print.kind === "pattern" && value.print.colors[1]?.toLowerCase() === c.toLowerCase();
                return (
                  <Swatch key={c} hex={c} label={first ? "First ink" : second ? "Second ink" : "Ink"} testId="merch-ink" on={first || second}
                    onClick={() => setPrint({ colors: value.print.kind === "pattern" && first ? [value.print.colors[1] ?? c, c] : [c, value.print.colors[1] ?? c] })} />
                );
              })}
            </div>
          </div>
        ) : null}
      </Row>

      <Row title="Where it sits">
        <div role="radiogroup" aria-label="Placement" className="-mx-gutter flex gap-2 overflow-x-auto px-gutter pb-1">
          {areas.map((a) => (
            <Chip key={a} on={value.placement[0] === a} testId="merch-placement" value={a}
              onClick={() => set({ placement: [a], scale: a === "left_chest" ? Math.min(value.scale, 0.4) : a.startsWith("sleeve") ? 0.6 : Math.max(value.scale, 0.6) })}>
              {AREA_LABEL[a]}
            </Chip>
          ))}
        </div>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between text-caption text-ink-2"><span>Print size</span><span className="font-mono">{Math.round(value.scale * 100)}%</span></span>
          <input type="range" min={20} max={100} step={5} value={Math.round(value.scale * 100)} data-testid="merch-scale" aria-label="Print size"
            onChange={(e) => set({ scale: Number(e.target.value) / 100 })} className="h-11 accent-[var(--volt)]" />
        </label>
      </Row>
    </div>
  );
}

export function ConfigEditor({ value, onChange }: ConfigEditorProps<MerchConfig>) {
  const v: MerchConfig = {
    ...value,
    garments: value.garments ?? ["tee", "oversized tee", "hoodie"],
    colors_allowed: value.colors_allowed ?? DEFAULT_COLORS,
    print_areas: value.print_areas ?? [...AREAS],
    print_kinds: value.print_kinds ?? ["text", "pattern"],
    fonts: value.fonts ?? ["Grotesk Black", "Condensed Bold", "Mono", "Script", "Serif Italic"],
  };
  const set = (patch: Partial<MerchConfig>) => onChange({ ...v, ...patch });
  const toggle = <T,>(list: readonly T[], item: T, keepOne = true): T[] => {
    const next = list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
    return keepOne && next.length === 0 ? [...list] : next;
  };
  return (
    <div className="flex flex-col gap-4" data-testid="merch-config">
      <FieldLabel label="Collection name on the shop page (e.g. Beach, Please! 2027)">
        <input value={v.collection ?? ""} maxLength={60} onChange={(e) => set({ collection: e.target.value })} data-testid="merch-config-collection" className={clsx(fieldClass, "h-12 text-body")} />
      </FieldLabel>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-ink-2">Garments fans can use</span>
        <div className="flex flex-wrap gap-2">
          {GARMENTS.map((g) => (
            <button key={g} type="button" aria-pressed={v.garments.includes(g)} data-testid="merch-config-garment" onClick={() => set({ garments: toggle(v.garments, g) })}
              className={clsx("h-11 rounded-pill px-4 text-chip", v.garments.includes(g) ? "bg-ink text-paper" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>{garmentLabel(g)}</button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-ink-2">Colours (your range)</span>
        <div className="flex flex-wrap gap-2.5">
          {DEFAULT_COLORS.map((c) => {
            const on = v.colors_allowed.some((x) => x.hex.toLowerCase() === c.hex.toLowerCase());
            return (
              <button key={c.hex} type="button" aria-pressed={on} aria-label={c.name} title={c.name}
                onClick={() => set({ colors_allowed: on ? (v.colors_allowed.length > 1 ? v.colors_allowed.filter((x) => x.hex.toLowerCase() !== c.hex.toLowerCase()) : v.colors_allowed) : [...v.colors_allowed, c] })}
                className={clsx("h-11 w-11 rounded-pill", on ? "shadow-ring-volt" : "opacity-50 shadow-[inset_0_0_0_1.5px_var(--line-2)]")} style={{ background: c.hex }} />
            );
          })}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-ink-2">Print areas</span>
        <div className="flex flex-wrap gap-2">
          {AREAS.map((a) => (
            <button key={a} type="button" aria-pressed={v.print_areas.includes(a)} onClick={() => set({ print_areas: toggle(v.print_areas, a) })}
              className={clsx("h-11 rounded-pill px-4 text-chip", v.print_areas.includes(a) ? "bg-ink text-paper" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>{AREA_LABEL[a]}</button>
          ))}
        </div>
      </div>
      <FieldLabel label="Shop price in euros (leave empty for the usual price)">
        <input type="number" inputMode="numeric" min={5} max={500} value={v.price_eur ?? ""} data-testid="merch-config-price"
          onChange={(e) => set({ price_eur: e.target.value === "" ? null : Math.max(5, Math.min(500, Number(e.target.value))) })} className={clsx(fieldClass, "h-12 text-body")} />
      </FieldLabel>
    </div>
  );
}
