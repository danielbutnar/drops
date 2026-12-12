"use client";

/**
 * The maker's checks as an instrument, not a row of chips: a ready count with one segment per
 * check, then one row per check with its state, its words, and a reading where there is one (a
 * meter against the target band, a rhyme drawn as two words sharing an ending). Before the fan
 * has made anything, an unmet check reads "to do", never as a warning.
 */
import clsx from "clsx";
import { AlertTriangle, Check } from "lucide-react";
import type { FeedbackCheck } from "@/drops/types/types";

type State = "ok" | "todo" | "warn";

export function ChecksPanel({ checks, started }: { checks: FeedbackCheck[]; started: boolean }) {
  const ready = checks.filter((c) => c.ok).length;
  const all = ready === checks.length && checks.length > 0;
  return (
    <section aria-label="Checks" data-testid="checks" data-ready={ready} className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-[inset_0_0_0_1px_var(--line)]">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-micro uppercase text-ink-2">Checks</h3>
        <span className={clsx("nums font-mono text-mono", all ? "text-valid" : "text-ink-2")} aria-live="polite">
          {all ? "READY TO POST" : `${ready} OF ${checks.length} READY`}
        </span>
      </div>
      <div aria-hidden className="flex gap-1">
        {checks.map((c) => <span key={c.label} className={clsx("h-1 flex-1 rounded-pill transition-colors duration-200", c.ok ? "bg-valid" : "bg-sunken")} />)}
      </div>
      <ul className="flex flex-col">
        {checks.map((c) => {
          const state: State = c.ok ? "ok" : started ? "warn" : "todo";
          return (
            <li key={c.label} data-testid="feedback-check" data-ok={c.ok} data-state={state}
              className="flex items-center gap-3 border-t border-line py-2.5 first:border-t-0 first:pt-0 last:pb-0">
              <StateDot state={state} />
              <span className="min-w-0 flex-1">
                <span className="block text-[0.6875rem] font-bold uppercase leading-4 tracking-[0.08em] text-ink-2">{c.label}</span>
                <span className={clsx("block text-body", state === "warn" ? "text-ink" : state === "todo" ? "text-ink-2" : "text-ink")}>{c.hint}</span>
              </span>
              {c.meter ? <Meter {...c.meter} state={state} /> : c.pair ? <RhymePair {...c.pair} ok={c.ok} /> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function StateDot({ state }: { state: State }) {
  return (
    <span aria-hidden className={clsx("flex h-6 w-6 shrink-0 items-center justify-center rounded-pill",
      state === "ok" ? "bg-valid/15 text-valid" : state === "warn" ? "bg-warn-soft text-warn" : "text-ink-3 shadow-[inset_0_0_0_1.5px_var(--line-2)]")}>
      {state === "ok" ? <Check size={14} strokeWidth={3} /> : state === "warn" ? <AlertTriangle size={13} strokeWidth={2.25} /> : null}
    </span>
  );
}

/** value against target ± tolerance: the band is where it lands, the needle where you are. */
function Meter({ value, target, tolerance = 0, state }: { value: number; target: number; tolerance?: number; state: State }) {
  const scale = Math.max(target * 1.5, value + 1, target + tolerance + 1);
  const pct = (n: number) => `${Math.min(100, Math.max(0, (n / scale) * 100))}%`;
  return (
    <span className="flex w-[104px] shrink-0 flex-col items-end gap-1" aria-label={`${value} of ${target}`}>
      <span className="nums font-mono text-mono"><b className={clsx(state === "ok" ? "text-valid" : state === "warn" ? "text-warn" : "text-ink-2")}>{value}</b><span className="text-ink-3">/{target}</span></span>
      <span aria-hidden className="relative block h-2 w-full rounded-pill bg-sunken">
        <span className="absolute inset-y-0 rounded-pill bg-valid/20 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--valid)_45%,transparent)]"
          style={{ left: pct(target - tolerance), width: `calc(${pct(target + tolerance)} - ${pct(target - tolerance)})` }} />
        <span className={clsx("absolute -top-1 h-4 w-1 -translate-x-1/2 rounded-pill transition-[left] duration-150", state === "ok" ? "bg-valid" : state === "warn" ? "bg-warn" : "bg-ink-3")}
          style={{ left: pct(value) }} />
      </span>
    </span>
  );
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** "bright" over "tonight", the shared ending marked. */
function RhymePair({ yours, target, ok }: { yours: string; target: string; ok: boolean }) {
  const a = fold(yours), b = fold(target);
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1;
  const split = (word: string, len: number) => [word.slice(0, word.length - len), word.slice(word.length - len)] as const;
  const row = (word: string) => {
    const [head, tail] = split(word, Math.min(n, word.length));
    return (
      <span className="block truncate text-right font-serif text-[0.9375rem] leading-5">
        <span className="text-ink-2">{head}</span>
        <span className={clsx(n > 0 && (ok ? "rounded-[3px] bg-valid/15 px-0.5 text-valid" : "text-ink"))}>{tail}</span>
      </span>
    );
  };
  return (
    <span className="flex w-[104px] shrink-0 flex-col items-end" aria-hidden>
      {row(yours)}
      {row(target)}
    </span>
  );
}
