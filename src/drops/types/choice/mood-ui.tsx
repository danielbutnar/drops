"use client";

/**
 * Call it by mood: the mood strip at the top of the choice sheet, and the pieces the ranked options
 * use (fit bar, the read, the honest label). Lilac means AI and nothing else (PALETTE_FINAL §2):
 * an AI ranking gets the lilac tag and rule; the rules fallback is neutral and says "not AI".
 */
import clsx from "clsx";
import {
  Activity, ArrowRight, Clapperboard, Cloud, Flame, Ghost, Heart, History, Laugh, Loader2, Moon, Mountain,
  PartyPopper, PenLine, ScrollText, Sunrise, Waves, X, Zap, type LucideIcon,
} from "lucide-react";
import { createElement, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AiTag } from "@/drops/types/shared/ui";
import type { MoodAnswer } from "./ask-mood";

const ICONS: Record<string, LucideIcon> = {
  tense: Activity, eerie: Ghost, euphoric: PartyPopper, nostalgic: History, raw: Flame, cinematic: Clapperboard,
  tender: Heart, wild: Zap, dreamy: Cloud, dark: Moon, playful: Laugh, epic: Mountain, mythic: ScrollText, hopeful: Sunrise,
};
export const moodIcon = (key: string | null | undefined): LucideIcon => (key && ICONS[key]) || Waves;
/** The icon of a mood (a wave for moods outside the library). */
export function MoodIcon({ mood, size = 15, className }: { mood: string | null | undefined; size?: number; className?: string }) {
  return createElement(moodIcon(mood), { size, strokeWidth: 2, className, "aria-hidden": true });
}

export type MoodChip = { key: string; label: string; gloss: string };

/**
 * Who will rank: "ai" when the fan is signed in and the AI answered last time (or has not been asked
 * yet); "join" when signed out (quick match until they join); "resting" when the AI just answered
 * with the quick match. The strip promises AI only in the first case.
 */
export type MoodMode = "ai" | "join" | "resting";

/** The strip: the Drop's moods as chips, plus "Your own" for a mood in the fan's words. */
export function MoodStrip({ moods, active, loading, typed, count, mode, onAsk, onClear }: {
  moods: MoodChip[];
  /** The mood shown now: a chip key or the typed words. */
  active: string | null;
  /** The mood being asked right now. */
  loading: string | null;
  /** The last mood the fan typed (it stays as a chip). */
  typed: string | null;
  count: number;
  mode: MoodMode;
  onAsk: (mood: string) => void;
  onClear: () => void;
}) {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (writing) input.current?.focus(); }, [writing]);
  const submit = () => {
    const mood = text.replace(/\s+/g, " ").trim();
    if (mood === "") return;
    setWriting(false);
    setText("");
    onAsk(mood);
  };
  const chip = (key: string, label: string, Icon: LucideIcon, title?: string) => {
    const on = active === key;
    const busy = loading === key;
    return (
      <button key={key} type="button" role="radio" aria-checked={on} data-testid="mood-chip" data-mood={key} title={title}
        onClick={() => (on ? onClear() : onAsk(key))}
        className={clsx("inline-flex h-11 shrink-0 items-center gap-1.5 rounded-pill pl-3 pr-3.5 text-chip transition-[background-color,box-shadow,color] duration-[180ms]",
          on ? "bg-volt-12 text-ink shadow-[inset_0_0_0_1.5px_var(--volt-30)]" : "bg-sunken text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)] hover:text-ink")}>
        {busy ? <Loader2 size={15} aria-hidden className="animate-spin text-ai" /> : <Icon size={15} strokeWidth={2} aria-hidden className={on ? "text-ink" : "text-ink-3"} />}
        <span className="max-w-[12rem] truncate">{label}</span>
      </button>
    );
  };
  const typedIsChip = typed !== null && moods.some((m) => m.key === typed);
  return (
    <section aria-label="Call it by mood" data-testid="mood-strip" className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-1">
      <div className="flex items-center justify-between gap-3">
        <span className="text-micro uppercase text-ink-2">Call it by mood</span>
        {mode === "ai" ? <AiTag>AI</AiTag> : <QuickTag testId="mood-strip-quick">Quick match</QuickTag>}
      </div>
      {active === null && loading === null ? (
        <p className="text-caption text-ink-2" data-testid="mood-hint" data-mode={mode}>
          {mode === "ai" ? `Pick a mood and AI ranks the ${count} options for it, each with a reason. You still make the call.`
            : mode === "join" ? `Pick a mood for a quick match of the ${count} options on their details (not AI). Join in one tap for AI picks.`
              : `The AI is resting, so a mood gets a quick match of the options on their details, not AI. You still make the call.`}
        </p>
      ) : null}
      <div role="radiogroup" aria-label="Moods" className="flex flex-wrap gap-2">
        {moods.map((m) => chip(m.key, m.label, moodIcon(m.key), m.gloss || undefined))}
        {typed !== null && !typedIsChip ? chip(typed, `“${typed}”`, PenLine) : null}
        {writing ? null : (
          <button type="button" data-testid="mood-own" onClick={() => setWriting(true)}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-pill px-3.5 text-chip text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)] hover:text-ink">
            <PenLine size={15} aria-hidden className="text-ink-3" /> Your own
          </button>
        )}
      </div>
      {writing ? (
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <label className="sr-only" htmlFor="mood-input">A mood in your own words</label>
          <input id="mood-input" ref={input} value={text} maxLength={40} data-testid="mood-input" enterKeyHint="go" autoComplete="off"
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setWriting(false); } }}
            placeholder="e.g. like the forest is watching"
            className="h-11 min-w-0 flex-1 rounded-field bg-sunken px-4 text-body text-ink shadow-[inset_0_0_0_1px_var(--line)] placeholder:text-ink-3 focus:shadow-ring-volt focus:outline-none" />
          <button type="submit" aria-label="Rank for this mood" data-testid="mood-input-go" disabled={text.trim() === ""}
            className="grid size-11 shrink-0 place-items-center rounded-pill bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)] disabled:text-ink-3">
            <ArrowRight size={18} aria-hidden />
          </button>
          <button type="button" aria-label="Cancel" onClick={() => { setWriting(false); setText(""); }}
            className="grid size-11 shrink-0 place-items-center rounded-pill text-ink-2 hover:text-ink">
            <X size={18} aria-hidden />
          </button>
        </form>
      ) : null}
    </section>
  );
}

/** The neutral tag for anything that is not AI (lilac stays AI-only). */
function QuickTag({ children, testId }: { children: string; testId: string }) {
  return (
    <span data-testid={testId} className="inline-flex items-center rounded-tag px-1.5 font-mono text-[11px] font-semibold uppercase leading-5 tracking-[0.04em] text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]">
      {children}
    </span>
  );
}

const REASON_COPY: Record<string, string> = {
  signin: "AI picks come with an account.",
  busy: "The AI needs a breather; try again in a minute.",
  offline: "The AI can't be reached right now.",
};

/**
 * What sits above the ranked options: who ranked them (AI, or a quick match that is not AI), the
 * read of the mood, and anything the fan should know (not a mood, join for AI picks).
 */
export function MoodHeader({ answer, loading, mode, closest, onJoin, onClear, onAddOwn }: {
  answer: MoodAnswer | null;
  loading: string | null;
  mode: MoodMode;
  /** The label of the best-ranked option (for "none of these is really …"). */
  closest: string | null;
  onJoin: () => void;
  onClear: () => void;
  /** Set when the Drop lets fans add an option: the "none fits" line offers it. */
  onAddOwn?: () => void;
}) {
  if (loading !== null) {
    return (
      <div data-testid="mood-loading" aria-live="polite"
        className={clsx("flex min-h-11 items-center gap-2 rounded-field px-3", mode === "ai" ? "shadow-[inset_2px_0_0_var(--ai)]" : "shadow-[inset_2px_0_0_var(--line-2)]")}>
        <Loader2 size={15} aria-hidden className={clsx("shrink-0 animate-spin", mode === "ai" ? "text-ai" : "text-ink-2")} />
        <span className="text-caption text-ink-2">
          {mode === "ai" ? "AI is reading the options for " : "Matching the options to "}<span className="text-ink">{labelOf(loading)}</span>…
        </span>
      </div>
    );
  }
  if (!answer) return null;
  const ai = answer.source === "ai";
  // A chip reads as its name (Ranked for Euphoric); the fan's own words stay in quotes.
  const named = answer.mood.key !== null && plainLabel(answer.mood.label) === answer.mood.key;
  const label = named ? answer.mood.label : `“${answer.mood.label}”`;
  return (
    <div data-testid="mood-result" data-source={answer.source} aria-live="polite"
      className={clsx("flex flex-col gap-1.5 rounded-field py-2 pl-3 pr-1", ai ? "shadow-[inset_2px_0_0_var(--ai)]" : "shadow-[inset_2px_0_0_var(--line-2)]")}>
      <div className="flex items-start gap-2">
        <MoodIcon mood={answer.mood.key} className="mt-0.5 shrink-0 text-ink-2" />
        <span className="min-w-0 flex-1 break-words text-[0.9375rem] font-semibold leading-5 text-ink">
          {answer.understood ? <>Ranked for {label}</> : label}
        </span>
        <button type="button" data-testid="mood-clear" onClick={onClear} className="-mt-2.5 inline-flex min-h-11 shrink-0 items-center gap-1 px-2 text-caption text-ink-2 hover:text-ink">
          <X size={14} aria-hidden /> Clear
        </button>
      </div>
      <p data-testid="mood-read" className="pr-2 text-caption text-ink-2">
        {ai ? <AiTag>AI</AiTag> : <QuickTag testId="mood-not-ai">Quick match · not AI</QuickTag>}
        {answer.understood && answer.read ? <span className="ml-2">{readWithoutLabel(answer.read, answer.mood.label)}</span> : null}
      </p>
      {answer.understood && answer.none_fits && closest ? (
        <div data-testid="mood-none-fits" className="flex flex-col gap-1.5 rounded-field bg-sunken px-3 py-2.5">
          <p className="text-caption text-ink">
            None of these is really {answer.mood.label.toLowerCase()}. Closest: <span className="font-semibold">{closest}</span>.
          </p>
          {ai && answer.alternative ? (
            <p data-testid="mood-alternative" className="text-caption text-ink-2">What would be: {answer.alternative.charAt(0).toLowerCase() + answer.alternative.slice(1)}.</p>
          ) : null}
          {onAddOwn ? (
            <button type="button" data-testid="mood-add-own" onClick={onAddOwn}
              className="inline-flex min-h-11 w-fit items-center gap-1.5 text-chip text-ink underline decoration-line-2 underline-offset-4 hover:decoration-ink">
              <PenLine size={15} aria-hidden className="text-ink-2" /> Add your own option
            </button>
          ) : null}
        </div>
      ) : null}
      {!answer.understood ? (
        <p className="text-caption text-ink-2" data-testid="mood-not-understood">
          {ai ? "That doesn't read as a mood. Try a feeling, like restless or hopeful."
            : `Only the AI reads moods in your own words. ${REASON_COPY[answer.reason ?? ""] ?? "It's resting right now."} Pick one of the moods above.`}
        </p>
      ) : !ai ? (
        <p className="text-caption text-ink-3" data-testid="mood-fallback-note">
          Matched on each option&rsquo;s details by simple rules, not AI. {REASON_COPY[answer.reason ?? ""] ?? "The AI is resting."}
        </p>
      ) : null}
      {!ai && answer.reason === "signin" ? (
        <button type="button" data-testid="mood-join" onClick={onJoin}
          className="mt-1 inline-flex h-11 w-fit items-center gap-1.5 rounded-pill bg-raised px-4 text-chip text-ink shadow-[inset_0_0_0_1px_var(--line-2)]">
          Join in one tap for AI picks
        </button>
      ) : null}
    </div>
  );
}

const labelOf = (mood: string) => mood.charAt(0).toUpperCase() + mood.slice(1);
const plainLabel = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
/** The read starts with the mood word ("Euphoric: a shared peak…"); under "Ranked for Euphoric" that word is said once. */
function readWithoutLabel(read: string, label: string): string {
  const head = read.slice(0, label.length);
  if (plainLabel(head) !== plainLabel(label)) return read;
  const sep = read.slice(label.length).match(/^\s*[:\u2014\u2013]\s*/);
  if (!sep) return read;
  const rest = read.slice(label.length + sep[0].length).trim();
  return rest === "" ? read : rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** The fit in words, by the same bands the AI is told to use (mood-prompt.ts). */
export const fitBand = (fit: number) => (fit >= 85 ? "Strong fit" : fit >= 60 ? "Fits, with a twist" : fit >= 35 ? "Partly fits" : "Works against it");

/**
 * A fit from 0 to 100: a hairline track with a bar that grows from its last value, then the fit in
 * words with the number small and named for what made it ("AI fit 87" or "Quick match 72").
 * `children` (the "AI suggests" tag) sits at the end of that line.
 */
export function FitBar({ fit, lead, source, children }: { fit: number; lead: boolean; source: "ai" | "rules"; children?: ReactNode }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(fit));
    return () => cancelAnimationFrame(frame);
  }, [fit]);
  return (
    <div className="flex flex-col gap-1.5" data-testid="mood-fit" data-fit={fit} data-source={source}>
      <div aria-hidden className="h-1.5 overflow-hidden rounded-pill bg-line">
        <div className={clsx("h-full origin-left rounded-pill transition-transform duration-[600ms] ease-drop motion-reduce:transition-none", lead ? "bg-ink" : "bg-ink-3")}
          style={{ transform: `scaleX(${shown / 100})` }} />
      </div>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={clsx("text-caption font-semibold", lead ? "text-ink" : "text-ink-2")}>{fitBand(fit)}</span>
        <span className="nums font-mono text-[11px] uppercase leading-5 tracking-[0.04em] text-ink-3">
          {source === "ai" ? "AI fit" : "Quick match"} {fit}<span className="sr-only"> out of 100</span>
        </span>
        {children}
      </span>
    </div>
  );
}

/**
 * Slides each row from where it was to where it is when the order changes (FLIP), measured inside
 * the list, so scrolling never skews it. Off for prefers-reduced-motion.
 */
export function useReorderMotion(order: string, list: RefObject<HTMLElement | null>) {
  const prev = useRef<Map<string, number>>(new Map());
  const lastOrder = useRef(order);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const rows = [...el.querySelectorAll<HTMLElement>("[data-flip]")];
    const next = new Map(rows.map((row) => [row.dataset.flip ?? "", row.offsetTop]));
    const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (order !== lastOrder.current && !reduce) {
      for (const row of rows) {
        const before = prev.current.get(row.dataset.flip ?? "");
        const after = next.get(row.dataset.flip ?? "");
        if (before === undefined || after === undefined || Math.abs(before - after) < 1) continue;
        row.animate([{ transform: `translateY(${before - after}px)` }, { transform: "translateY(0)" }], { duration: 460, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
      }
    }
    prev.current = next;
    lastOrder.current = order;
  });
}
