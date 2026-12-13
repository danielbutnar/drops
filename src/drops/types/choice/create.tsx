"use client";

/** The `choice` creator (call it by mood, make the call, say why) and the owner's config editor. */
import clsx from "clsx";
import { Check, Plus, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ensureAccount } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import { AiTag, FieldLabel, fieldClass } from "@/drops/types/shared/ui";
import type { ConfigEditorProps, CreateProps } from "@/drops/types/types";
import { askMood, type MoodAnswer } from "./ask-mood";
import { WHY_MAX, allOptions, findOption, optionFacts, splitOption, type ChoiceConfig, type ChoiceEntry } from "./model";
import { fittedMoods, plain } from "./mood";
import { FitBar, MoodHeader, MoodStrip, fitBand, useReorderMotion, type MoodMode } from "./mood-ui";

/**
 * Mood answers for this sheet, one per mood asked (a chip key or the fan's words): switching back
 * is instant. A late answer for a mood the fan already left is kept but not shown.
 */
function useMoods(dropId: string, config: ChoiceConfig, signedIn: boolean) {
  const facts = useMemo(() => optionFacts(config), [config]);
  const moods = useMemo(() => fittedMoods(facts, config.moods), [facts, config.moods]);
  const [active, setActive] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, MoodAnswer>>({});
  // The answer on screen: while the next mood loads, the last one stays (the list does not jump back).
  const [shown, setShown] = useState<string | null>(null);
  const latest = useRef<string | null>(null);
  /** `again`: ask even if answered; `joined`: the fan just joined (the session prop has not caught up yet). */
  const ask = useCallback(async (asked: string, again = false, joined = false) => {
    // Typing a chip's own name ("Tense") is that chip, not a second one.
    const mood = moods.find((m) => m.key === plain(asked) || plain(m.label) === plain(asked))?.key ?? asked;
    const key = plain(mood);
    if (!moods.some((m) => m.key === mood)) setTyped(mood);
    setActive(mood);
    latest.current = mood;
    // An AI answer (or one from AI being off) is kept; a quick match given because the fan was
    // signed out, too fast or offline is asked again, so AI answers once it can.
    const kept = answers[key];
    if (!again && kept && (kept.source === "ai" || !["signin", "busy", "offline"].includes(kept.reason ?? ""))) {
      setLoading(null);
      setShown(key);
      return;
    }
    setLoading(mood);
    const answer = await askMood({ dropId, mood, options: facts, signedIn: signedIn || joined });
    setAnswers((all) => ({ ...all, [key]: answer }));
    if (latest.current === mood) {
      setLoading(null);
      setShown(key);
    }
  }, [answers, dropId, facts, moods, signedIn]);
  const clear = useCallback(() => {
    latest.current = null;
    setActive(null);
    setLoading(null);
    setShown(null);
  }, []);
  const answer = shown !== null ? answers[shown] ?? null : null;
  return { facts, moods, active, typed, loading, answer, shown, ask, clear };
}

/** Is the AI switched on at all (GET /api/ai/mood)? null until known; the sheet then never promises AI it can't give. */
function useAiOn(): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/ai/mood", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { ai?: unknown } | null) => { if (live) setOn(body ? body.ai === true : null); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  return on;
}

export function Create({ drop, value, onChange, parent, onAiAssist }: CreateProps<ChoiceConfig, ChoiceEntry>) {
  const config = drop.config;
  const options = allOptions(config);
  const [custom, setCustom] = useState(() => (value.option_label && !findOption(config, value.option_label) ? value.option_label : ""));
  const len = value.why.trim().length;
  const session = useSession();
  const mood = useMoods(drop.id, config, session.status === "signed_in");
  const ownInput = useRef<HTMLInputElement>(null);
  // Ranked: the AI (or the labelled quick match) orders the options; otherwise the owner's order.
  const ranking = mood.answer?.understood ? mood.answer.ranking : [];
  const fitOf = new Map(ranking.map((r, i) => [r.id, { ...r, rank: i + 1 }]));
  const ordered = ranking.length > 0
    ? [...options].sort((a, b) => (fitOf.get(a.id)?.rank ?? 99) - (fitOf.get(b.id)?.rank ?? 99))
    : options;
  const list = useRef<HTMLDivElement>(null);
  useReorderMotion(ordered.map((o) => o.id).join(","), list);
  const join = async () => {
    try {
      await ensureAccount("spark");
      if (mood.active) await mood.ask(mood.active, true, true);
    } catch {
      // Join dismissed: the quick match stays.
    }
  };
  const ai = mood.answer?.source === "ai";
  const aiOn = useAiOn();
  // The strip promises AI only when AI will answer: signed in, switched on, and not resting on the last answer.
  const mode: MoodMode = session.status !== "signed_in" ? "join"
    : aiOn === false || (mood.answer?.source === "rules" && mood.answer.reason !== "signin") ? "resting" : "ai";
  // On a short phone the ranking lands below the fold: bring its header up when a new answer arrives.
  const head = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = head.current;
    if (!mood.shown || !el) return;
    if (el.getBoundingClientRect().top > window.innerHeight * 0.45) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    }
  }, [mood.shown]);
  const closest = ranking.length > 0 ? options.find((o) => o.id === ranking[0].id)?.label ?? null : null;
  return (
    <div className="flex flex-col gap-5">
      <MoodStrip moods={mood.moods} active={mood.active} loading={mood.loading} typed={mood.typed} count={mood.facts.length}
        mode={mode} onAsk={(m) => void mood.ask(m)} onClear={mood.clear} />
      <section aria-label="The call" className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-1">
        <div className="flex flex-wrap items-center gap-2">
          {config.event ? <span className="rounded-tag bg-ink px-2 py-1 font-display text-[0.8125rem] uppercase leading-4 tracking-[0.04em] text-paper">{config.event}</span> : null}
          <span className="font-mono text-mono uppercase text-ink-2">{config.moment}</span>
        </div>
        <span className="text-micro uppercase text-ink-2">Make the call</span>
        <div ref={head} className="scroll-mt-3 empty:hidden">
          <MoodHeader answer={mood.answer} loading={mood.loading} mode={mode} closest={closest} onJoin={() => void join()} onClear={mood.clear}
            onAddOwn={config.fans_may_add > 0 ? () => { ownInput.current?.scrollIntoView({ block: "center", behavior: "smooth" }); ownInput.current?.focus({ preventScroll: true }); } : undefined} />
        </div>
        <div ref={list} role="radiogroup" aria-label="Options" data-testid="choice-options" data-ranked={ranking.length > 0 || undefined}
          aria-busy={mood.loading !== null} className={clsx("flex flex-col gap-2 transition-opacity duration-200", mood.loading !== null && ranking.length > 0 && "opacity-60")}>
          {ordered.map((o) => {
            const on = value.option_label !== "" && value.option_label === o.label;
            const { act, song } = splitOption(o.label);
            const fit = fitOf.get(o.id);
            const lead = fit?.rank === 1;
            return (
              <button key={o.id} type="button" role="radio" aria-checked={on} data-testid="choice-option" data-flip={o.id} data-rank={fit?.rank}
                aria-label={fit ? `${o.label}. For ${mood.answer?.mood.label}: ${fitBand(fit.fit).toLowerCase()}, ${ai ? "AI fit" : "quick match, not AI,"} ${fit.fit} of 100. ${fit.why}` : undefined}
                onClick={() => {
                  setCustom("");
                  // Picked with an AI ranking on screen: the entry is honestly AI-assisted (the why stays the fan's).
                  if (ai && ranking.length > 0) onAiAssist?.();
                  onChange({ ...value, option_id: o.id, option_label: o.label, fan_added: false });
                }}
                className={clsx("relative flex min-h-14 flex-col items-stretch justify-center gap-2 rounded-field px-4 py-3 pr-11 text-left transition-[background-color,box-shadow] duration-[180ms]",
                  on ? "bg-raised shadow-ring-volt" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                <span className="flex items-start gap-3">
                  {fit ? <span aria-hidden className={clsx("nums w-4 shrink-0 pt-[3px] font-mono text-[0.9375rem] font-bold leading-5", lead ? "text-ink" : "text-ink-3")}>{fit.rank}</span> : null}
                  <span className="flex min-w-0 flex-1 flex-col items-start">
                    {act ? <span className="font-mono text-[0.75rem] uppercase leading-4 tracking-[0.08em] text-ink-2">{act}</span> : null}
                    <span className="break-words font-display text-[1.25rem] uppercase leading-6">{song}</span>
                    {o.added_by ? <span className="text-caption text-ink-2">Added by a fan</span> : null}
                    {!fit && o.note ? <span data-testid="choice-option-note" className="mt-1 text-caption text-ink-2">{o.note}</span> : null}
                  </span>
                </span>
                {fit ? (
                  <span className="flex flex-col gap-1.5 pl-7">
                    <FitBar fit={fit.fit} lead={lead} source={mood.answer?.source ?? "rules"}>
                      {lead && ai && fit.fit >= 60 ? <AiTag>AI suggests</AiTag> : null}
                    </FitBar>
                    <span data-testid="mood-why" className="text-caption text-ink-2">{fit.why}</span>
                  </span>
                ) : null}
                {on ? <Check aria-hidden size={20} strokeWidth={3} className="absolute right-3 top-4 text-ink" /> : null}
              </button>
            );
          })}
        </div>
        {config.fans_may_add > 0 ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-caption text-ink-2">Or add your own{config.options_rule ? ` (${config.options_rule})` : ""}</span>
            <input ref={ownInput} value={custom} maxLength={80} data-testid="choice-custom"
              onChange={(e) => { setCustom(e.target.value); onChange({ ...value, option_id: "", option_label: e.target.value, fan_added: e.target.value.trim() !== "" }); }}
              className={clsx(fieldClass, "h-12 text-body")} />
          </label>
        ) : null}
        <label className="flex flex-col gap-1.5">
          <span className="flex items-center justify-between">
            <span className="text-micro uppercase text-ink-2">Why this one? In your words</span>
            <span className={clsx("nums font-mono text-mono", len > WHY_MAX ? "text-warn" : "text-ink-2")}>{len}/{WHY_MAX}</span>
          </span>
          <textarea value={value.why} rows={2} maxLength={WHY_MAX + 20} data-testid="choice-why"
            onChange={(e) => onChange({ ...value, why: e.target.value })}
            placeholder={parent ? "Your own reason for the call" : "The moment you want, in one line"}
            className={clsx(fieldClass, "resize-none py-3 text-body shadow-ring-volt")} />
        </label>
      </section>
    </div>
  );
}

export function ConfigEditor({ value, onChange }: ConfigEditorProps<ChoiceConfig>) {
  const v: ChoiceConfig = { ...value, options: value.options ?? [], fan_added_options: value.fan_added_options ?? [] };
  const set = (patch: Partial<ChoiceConfig>) => onChange({ ...v, ...patch });
  const [label, setLabel] = useState("");
  const add = () => {
    const l = label.trim();
    if (l !== "" && v.options.length < 10 && !v.options.some((o) => o.label === l)) set({ options: [...v.options, { id: `o${Date.now().toString(36)}`, label: l }] });
    setLabel("");
  };
  return (
    <div className="flex flex-col gap-4" data-testid="choice-config">
      <FieldLabel label="Event (e.g. NYE party, Saturday show)">
        <input value={v.event ?? ""} maxLength={100} onChange={(e) => set({ event: e.target.value })} data-testid="choice-config-event" className={clsx(fieldClass, "h-12 text-body")} />
      </FieldLabel>
      <FieldLabel label="The moment (e.g. 23:56, the song before the countdown)">
        <input value={v.moment ?? ""} maxLength={120} onChange={(e) => set({ moment: e.target.value })} data-testid="choice-config-subject" className={clsx(fieldClass, "h-12 text-body")} />
      </FieldLabel>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-ink-2">Options (2 to 10)</span>
        {v.options.map((o) => (
          <div key={o.id} className="flex items-center gap-2">
            <input value={o.label} maxLength={80} aria-label="Option" data-testid="choice-config-option"
              onChange={(e) => set({ options: v.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })}
              className={clsx(fieldClass, "h-12 min-w-0 flex-1 text-body")} />
            {v.options.length > 2 ? (
              <button type="button" aria-label={`Remove ${o.label}`} onClick={() => set({ options: v.options.filter((x) => x.id !== o.id) })}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-sunken"><X size={18} aria-hidden /></button>
            ) : null}
          </div>
        ))}
        <div className="flex gap-2">
          <input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
            aria-label="New option" className={clsx(fieldClass, "h-12 min-w-0 flex-1 text-body")} />
          <button type="button" onClick={add} className="inline-flex h-12 items-center gap-1.5 rounded-pill bg-sunken px-4 text-chip"><Plus size={16} aria-hidden /> Add</button>
        </div>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-body">
        <input type="checkbox" checked={v.fans_may_add > 0} onChange={(e) => set({ fans_may_add: e.target.checked ? 1 : 0 })} className="h-5 w-5 accent-[var(--volt)]" />
        Fans may add one option of their own
      </label>
    </div>
  );
}
