"use client";

/** Small pieces shared by the Drop types (tokens only, DESIGN §8). */
import clsx from "clsx";
import { Minus, Pause, Play, Plus } from "lucide-react";
import type { ReactNode } from "react";
import type { ChainLink } from "@/drops/types/types";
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
