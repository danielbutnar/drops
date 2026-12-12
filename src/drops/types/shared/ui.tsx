"use client";

/** Small pieces shared by the Drop types (tokens only, DESIGN §8). */
import clsx from "clsx";
import { AlertTriangle, Check, Minus, Pause, Play, Plus, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import type { ChainLink, FeedbackCheck } from "@/drops/types/types";
import { orderChain } from "./credits";

export { creditRoll, orderChain } from "./credits";

/**
 * The MADE REAL stamp's zone. The hosts (entry page, feed, Discover) put the stamp over the top-right
 * corner of a winning entry's render, reaching up to 92 px in from the right and top edges. A
 * stamped render keeps every label out of that corner: rows that reach it pad their right side
 * with this (COMMON.md "Layout integrity").
 */
export const STAMP_ZONE = "pr-[96px]";

/**
 * What a Full render shows under its art (play row, captions, specs, the fan's note), on a solid
 * dark panel. The entry page sets Full on the Drop's own art, which can be bright yellow or orange;
 * on this panel ink-2 reads at about 8:1 and ink at about 18:1, whatever the art behind it.
 */
export function FullPanel({ children, className }: { children: ReactNode; className?: string }) {
  return <div data-testid="full-panel" className={clsx("flex flex-col gap-3 rounded-card bg-surface p-4 text-ink shadow-1", className)}>{children}</div>;
}

export const fieldClass =
  "rounded-field bg-sunken px-4 text-ink shadow-[inset_0_0_0_1px_var(--line)] placeholder:text-ink-3 focus:shadow-ring-volt focus:outline-none";

/** Big Shoulders carries latin-ext, so every poster word can use it (DESIGN §4). */
export function posterFont(): string {
  return "font-poster";
}

/** Credit rows: handle, role and share, the winner last (SPEC §4). */
export function CreditList<P>({ chain, by }: { chain: ChainLink<P>[]; by: string }) {
  const ordered = orderChain(chain);
  if (ordered.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1.5" aria-label="Credits">
      {ordered.slice().reverse().map((link, i) => (
        <li key={link.entry.id} className="flex items-baseline justify-between gap-3 text-body">
          <span className="min-w-0 truncate">
            <span className="text-caption text-ink-2">{i === 0 ? by : i === ordered.length - 1 ? "originally" : "remixed from"} </span>
            <span className="font-semibold">@{link.author.handle}</span>
          </span>
          {link.sharePct !== null ? <span className="nums font-mono text-[0.9375rem] font-bold">{Math.round(link.sharePct)}%</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function PlayButton({ playing, onClick, label, playingLabel = "Stop", testId, onArt = false, className }: {
  playing: boolean; onClick: () => void; label: string; playingLabel?: string; testId?: string; onArt?: boolean; className?: string;
}) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} aria-pressed={playing}
      className={clsx(
        "inline-flex h-11 select-none items-center gap-2 rounded-pill px-4 font-display text-[1.0625rem] leading-none tracking-[0.04em] transition-transform duration-[120ms] ease-drop active:scale-[0.97]",
        onArt ? "glass text-cream" : playing ? "bg-ink text-paper" : "bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--line)]",
        className,
      )}>
      {playing ? <Pause size={16} strokeWidth={2.25} aria-hidden /> : <Play size={16} strokeWidth={2.25} aria-hidden />}
      {playing ? playingLabel : label}
    </button>
  );
}

export function Stepper({ value, min, max, onChange, label, suffix }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string; suffix?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-caption text-ink-2">{label}</span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`Less: ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}
          className="flex h-11 w-11 items-center justify-center rounded-pill bg-sunken text-ink disabled:text-ink-2">
          <Minus size={16} aria-hidden />
        </button>
        <span className="nums w-16 text-center font-mono text-[1.0625rem] font-bold">{value}{suffix ? <span className="text-caption font-sans text-ink-2"> {suffix}</span> : null}</span>
        <button type="button" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}
          className="flex h-11 w-11 items-center justify-center rounded-pill bg-sunken text-ink disabled:text-ink-2">
          <Plus size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function FieldLabel({ label, aside, children }: { label: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex justify-between gap-3 text-caption text-ink-2"><span>{label}</span>{aside ? <span className="nums">{aside}</span> : null}</span>
      {children}
    </label>
  );
}

/** Pick-one chips (moods, deliveries, styles). */
export function ChoiceChips<T extends string>({ options, value, onChange, label, testId }: {
  options: readonly { value: T; label: string }[]; value: T | null; onChange: (v: T) => void; label: string; testId?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} data-testid={testId} onClick={() => onChange(o.value)}
            className={clsx("h-11 rounded-pill px-4 text-chip transition-colors duration-[180ms]", on ? "bg-ink text-surface" : "bg-sunken text-ink")}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Lines of a textarea ⇄ string[] (owner editors). */
export const toLines = (text: string) => text.split("\n").slice(0, 6);

/**
 * The maker's checks, written in words (Studio sheet, VERDICTS "tools"): one row per check, a green
 * tick when it passes, a dashed ring while it is still to do. Every Drop type's sheet uses it.
 */
export function Checklist({ checks }: { checks: FeedbackCheck[] }) {
  return (
    <ul aria-label="Checks" data-testid="checks" className="flex flex-col rounded-card bg-paper shadow-1">
      {checks.map((c) => (
        <li key={c.label} data-testid="feedback-check" data-ok={c.ok}
          className="flex min-h-11 items-center gap-3 border-t border-line px-3.5 py-2 text-[0.875rem] leading-5 first:border-t-0">
          {c.ok
            ? <span aria-hidden className="grid size-[18px] shrink-0 place-items-center rounded-pill bg-ok text-paper"><Check size={12} strokeWidth={3} /></span>
            : <span aria-hidden className="size-[18px] shrink-0 rounded-pill border-[1.5px] border-dashed border-ink-3" />}
          <span className="w-[84px] shrink-0 text-ink-2">{c.label}</span>
          <span className={clsx("min-w-0 break-words", c.ok ? "text-ink" : "text-ink-2")}>{c.hint}</span>
          <span className="sr-only">{c.ok ? "passes" : "not yet"}</span>
        </li>
      ))}
    </ul>
  );
}

/** The lilac AI tag (PALETTE_FINAL §3): lilac means AI and nothing else. */
export function AiTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-tag bg-ai-soft px-1.5 text-[11px] font-semibold leading-5 text-ai shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ai)_40%,transparent)]">
      <Sparkles size={11} aria-hidden />{children}
    </span>
  );
}

/** One beat of a BeatStrip: its text, and the index the karaoke player steps through. */
export type BeatCell = { text: string; at: number };

/**
 * A beat strip: one cell per beat of the target, a status in words, and a transport row (children).
 * Playing lights the cell under `step` with the focus ring; the next empty beat is ringed; beats past
 * target + tolerance turn amber; the last target beat can show a ghost ending (a rhyme's "-ol") that
 * turns green holding the last word once `landed`. A row holds the target's bar (half of it past 10
 * beats); extra beats wrap below, so it never squeezes or overflows at 360 px.
 */
export function BeatStrip({ cells, target, tolerance = 0, step = -1, ghost = "", landed = false, label = "Syllables on the beat", unit = "BEATS", children, testId }: {
  cells: BeatCell[]; target: number; tolerance?: number; step?: number;
  ghost?: string; landed?: boolean; label?: string; unit?: string; children?: ReactNode; testId?: string;
}) {
  const slots = Math.max(target, cells.length);
  const diff = cells.length - target;
  const empty = cells.length === 0;
  const onBeat = !empty && Math.abs(diff) <= tolerance;
  // One row is the bar: up to 10 beats fit a 360 px phone; longer targets split into two half-bars.
  // Beats past the target wrap below it, so a long line reads as spilling over, never as squeezed.
  const cols = target <= 10 ? target : Math.ceil(target / 2);
  return (
    <div data-testid={testId} className="mt-2 flex flex-col gap-2.5 border-t border-line pt-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-micro uppercase text-ink-2">{label}</span>
        <span aria-live="polite" data-testid="beat-status" className={clsx("nums inline-flex items-center gap-1 font-mono text-mono", empty ? "text-ink-2" : onBeat ? "text-ok" : diff > 0 ? "text-warn" : "text-ink-2")}>
          {empty ? `${target} ${unit} TO FILL`
            : onBeat ? <><Check size={12} strokeWidth={3} aria-hidden /> ON THE BEAT</>
              : diff > 0 ? <><AlertTriangle size={12} aria-hidden /> {diff} TOO MANY</>
                : `${-diff} TO GO`}
        </span>
      </div>
      <div aria-hidden className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: slots }, (_, i) => {
          const c = cells[i];
          const last = c !== undefined && i === cells.length - 1;
          const ghostHere = !c && i === target - 1 && ghost !== "";
          return (
            <span key={i} data-cell={i} data-state={c && c.at === step ? "now" : c && landed && last ? "landed" : c && i >= target + tolerance ? "over" : c ? "filled" : i === cells.length ? "next" : "empty"}
              className={clsx(
                "flex h-9 min-w-0 items-center justify-center overflow-hidden rounded-tag px-0.5 text-[0.75rem] font-bold transition-colors duration-[80ms]",
                c && c.at === step ? "bg-raised text-ink shadow-[inset_0_0_0_2px_var(--focus)]"
                  : c && landed && last ? "bg-ok-soft text-ok shadow-[inset_0_0_0_1.5px_var(--ok)]"
                    : c && i >= target + tolerance ? "bg-warn-soft text-warn"
                      : c ? "bg-raised text-ink"
                        : clsx("font-mono font-medium text-ink-3", i === cells.length ? "shadow-[inset_0_0_0_1.5px_var(--focus)]" : "slot", ghostHere && "italic"),
              )}>
              <span className="truncate">{c ? c.text.replace(/[,.;:!?„”"“]+$/g, "") : ghostHere ? ghost : i + 1}</span>
            </span>
          );
        })}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-x-3 gap-y-1">{children}</div> : null}
    </div>
  );
}
