"use client";

/** The `lineup` creator (pick an act, say why, print the poster) and the owner's config editor. */
import clsx from "clsx";
import { Plus, X } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Segmented } from "@/components/ui/Bits";
import { FieldLabel, fieldClass } from "@/drops/types/shared/ui";
import type { ConfigEditorProps, CreateProps } from "@/drops/types/types";
import { ActCard, ActDetail, ComparePanel } from "./acts";
import { LETTERINGS, POSTER_STYLES, PRINT_INKS, PRINTS, REASON_MAX, TYPE_FOR_STYLE, findCandidate, printOf, slotFit, slotParts, type Candidate, type LineupConfig, type LineupEntry } from "./model";
import { actSignals, useLineupSignals, type ActSignal } from "./signals";
import { lineupView, useLineupView } from "./view";

const PRINT_LABELS: Record<(typeof PRINTS)[number], string> = { night: "Night", paper: "Paper", dusk: "Dusk" };
const TYPE_LABELS: Record<(typeof LETTERINGS)[number], string> = { serif: "Serif", grotesk: "Grotesk", mono: "Mono" };
const swatch = (p: (typeof PRINTS)[number]) => {
  const k = PRINT_INKS[p];
  return <span aria-hidden className="size-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_var(--line-2)]" style={{ background: `linear-gradient(160deg, ${k.bg1}, ${k.bg2} 60%, ${k.accent})` }} />;
};

/** Pressed chips (the design studio's shot style): never a second bone fill next to Post. */
function Chips<T extends string>({ label, options, labels, value, onChange, testId, lead }: {
  label: string; options: readonly T[]; labels: Record<T, string>; value: string; onChange: (v: T) => void; testId?: string; lead?: (o: T) => ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-micro uppercase text-ink-2">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value === o;
          return (
            <button key={o} type="button" role="radio" aria-checked={on} data-testid={testId} data-value={o} onClick={() => onChange(o)}
              className={clsx("inline-flex h-11 shrink-0 items-center gap-2 rounded-pill px-4 text-chip transition-colors duration-[180ms]",
                on ? "bg-raised text-ink shadow-[inset_0_0_0_1.5px_var(--ink)]" : "bg-sunken text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)] hover:text-ink")}>
              {lead?.(o)}{labels[o]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Sort = "votes" | "fit" | "pool";

/** Minutes after noon for "HH:MM" (a night runs 12:00 → 12:00 the next day). */
const sinceNoon = (hhmm: string) => { const [h, m] = hhmm.split(/[:.]/).map(Number); return (((h + 12) % 24) * 60) + (m || 0); };

/** The night as a Clashfinder-style ruler, with the slot as its block: when it plays, at a glance. */
function NightRuler({ time, stage, pick }: { time: string; stage: string; pick: string }) {
  const [a, b] = time.split(/[–-]/);
  if (!a || !b) return null;
  const start = sinceNoon(a);
  const end = Math.max(start + 15, sinceNoon(b) < start ? sinceNoon(b) + 1440 : sinceNoon(b));
  // From 18:00 to 08:00, widened to hold the slot.
  const from = Math.min(360, Math.floor(start / 120) * 120);
  const to = Math.max(1200, Math.ceil(end / 120) * 120);
  const hours = Array.from({ length: (to - from) / 120 + 1 }, (_, i) => from + i * 120);
  const x = (min: number) => `${((min - from) / (to - from)) * 100}%`;
  return (
    <div data-testid="lineup-ruler" aria-label={`${stage}: the slot runs ${time}`} role="img" className="flex flex-col gap-1 pt-1">
      <div className="relative h-7 rounded-tag bg-sunken shadow-[inset_0_0_0_1px_var(--line)]">
        {hours.slice(1, -1).map((m) => <span key={m} aria-hidden className="absolute inset-y-0 w-px bg-line" style={{ left: x(m) }} />)}
        {/* Dashed until there is a pick (a to-do); then the block carries the act. */}
        <span data-testid="lineup-ruler-block" data-picked={pick ? "" : undefined}
          className={clsx("absolute inset-y-0.5 flex min-w-0 items-center overflow-hidden rounded-[4px] px-1.5",
            pick ? "bg-volt-30 shadow-[inset_0_0_0_1.5px_var(--focus)]" : "border-[1.5px] border-dashed border-ink-3 bg-transparent")}
          style={{ left: x(start), width: `calc(${x(end)} - ${x(start)})` }}>
          <span className="truncate text-[0.625rem] font-bold uppercase leading-none tracking-[0.04em] text-ink">{pick || "Your pick"}</span>
        </span>
      </div>
      <div aria-hidden className="relative h-3">
        {hours.map((m, i) => (
          <span key={m} className={clsx("nums absolute top-0 font-mono text-[0.625rem] leading-3 text-ink-3", i === 0 ? "" : i === hours.length - 1 ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: x(m) }}>
            {String(((m / 60) + 12) % 24).padStart(2, "0")}:00
          </span>
        ))}
      </div>
    </div>
  );
}

/** The slot as a timetable line (Primavera / Clashfinder): day, stage and time in mono caps, the set in display. */
function SlotBlock({ config, pick }: { config: LineupConfig; pick: string }) {
  const { day, date, time, label } = slotParts(config.slot);
  return (
    <section aria-label="The slot" data-testid="lineup-slot" className="flex flex-col gap-2.5 rounded-card bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-mono uppercase text-ink-2">
        {day ? <span className="rounded-tag px-1.5 font-bold text-ink shadow-[inset_0_0_0_1px_var(--line-2)]">{day}</span> : null}
        {[date, config.stage, time].filter(Boolean).map((part, i) => (
          <span key={part} className="flex items-center gap-2">{i > 0 ? <span aria-hidden className="h-3 w-px bg-line-2" /> : null}<span className="nums">{part}</span></span>
        ))}
      </p>
      <h3 className="font-display text-[1.75rem] uppercase leading-[1.05]">{label || config.slot || "The slot"}</h3>
      {config.festival ? <p className="text-caption text-ink-2">{[config.festival, config.location].filter(Boolean).join(" · ")}</p> : null}
      {time ? <NightRuler time={time} stage={config.stage || "The stage"} pick={pick} /> : null}
      {config.wants.length ? (
        <p className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-micro uppercase text-ink-2">The slot wants</span>
          {config.wants.map((w) => <span key={w} className="inline-flex h-6 items-center rounded-pill px-2 text-[0.75rem] font-semibold text-ink shadow-[inset_0_0_0_1px_var(--line-2)]">{w}</span>)}
        </p>
      ) : null}
    </section>
  );
}

export function Create({ drop, value, onChange, parent }: CreateProps<LineupConfig, LineupEntry>) {
  const config = drop.config;
  const [custom, setCustom] = useState(() => (value.artist && !findCandidate(config, value.artist) ? value.artist : ""));
  const [sort, setSort] = useState<Sort>("votes");
  const [compare, setCompare] = useState<string[]>([]);
  const compareRef = useRef<HTMLDivElement>(null);
  const signals = useLineupSignals(drop.id);
  const loading = signals.isLoading;
  const festival = signals.data?.festival?.display_name ?? (config.festival || "The festival");
  const all = actSignals(config, signals.data);
  const pool = all.filter((a) => a.candidate);
  const order = new Map(pool.map((a, i) => [a.name, i]));
  const sorted = [...pool].sort((a, b) => {
    if (sort === "votes") return b.votes - a.votes || (order.get(a.name) ?? 0) - (order.get(b.name) ?? 0);
    if (sort === "fit") return slotFit(config, b.candidate).met.length - slotFit(config, a.candidate).met.length || b.votes - a.votes;
    return (order.get(a.name) ?? 0) - (order.get(b.name) ?? 0);
  });
  const pair = compare.map((n) => all.find((a) => a.name === n)).filter((a): a is ActSignal => a !== undefined);
  // Long pools open on the first five (plus your pick and the acts you compare); the rest is one tap away.
  const [showAll, setShowAll] = useState(false);
  const FIRST = 5;
  const visible = showAll || sorted.length <= FIRST + 1 ? sorted
    : sorted.filter((a, i) => i < FIRST || a.name === value.artist || compare.includes(a.name));

  const view = useLineupView();
  useEffect(() => { lineupView.reset(); }, []);
  const pick = (name: string) => {
    const c = findCandidate(config, name);
    onChange({ ...value, artist: name, artist_account: c?.account ?? null, artist_account_handle: c?.account_handle ?? null });
    if (name.trim() !== "") lineupView.firstPick();
  };
  const toggleCompare = (name: string) => {
    const adding = !compare.includes(name);
    const next = adding ? [...compare, name].slice(-2) : compare.filter((n) => n !== name);
    setCompare(next);
    if (adding && next.length === 2) requestAnimationFrame(() => compareRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };
  // Touching the print, lettering or headline brings the poster back to the hero: it shows what you edit.
  const setPoster = (patch: Partial<LineupEntry["poster"]>) => { onChange({ ...value, poster: { ...value.poster, ...patch } }); lineupView.auto("poster"); };
  const print = printOf(value.poster.style);
  const lettering = (LETTERINGS as readonly string[]).includes(value.poster.type) ? value.poster.type : value.poster.type.startsWith("mono") ? "mono" : value.poster.type.startsWith("serif") || value.poster.type.startsWith("script") ? "serif" : "grotesk";
  const len = value.reason.trim().length;
  const picked = all.find((a) => value.artist !== "" && a.name === value.artist);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Segmented label="See it" value={view.view} onChange={(v) => lineupView.choose(v)}
          options={[
            { value: "poster", label: "Poster", testId: "lineup-view-poster" },
            { value: "globe", label: "On the globe", testId: "lineup-view-globe", disabled: value.artist.trim() === "" },
            { value: "sign", label: "On the sign", testId: "lineup-view-sign", disabled: value.artist.trim() === "" },
          ]} />
        {value.artist.trim() === "" ? <p className="text-caption text-ink-2">Pick an act to see it on site.</p> : null}
      </div>
      <SlotBlock config={config} pick={value.artist.trim()} />

      <section aria-label="Who closes it?" className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <h3 className="font-display text-title">Who closes it?</h3>
          <span className="nums font-mono text-mono text-ink-2">{pool.length} IN THE POOL</span>
        </div>
        <Segmented label="Sort the pool" value={sort} onChange={setSort}
          options={[{ value: "votes", label: "Fan votes", testId: "lineup-sort-votes" }, ...(config.wants.length ? [{ value: "fit" as const, label: "Slot fit", testId: "lineup-sort-fit" }] : []), { value: "pool", label: "Pool order", testId: "lineup-sort-pool" }]} />
        <p className="text-caption text-ink-2">
          {signals.isError ? "Fan numbers are unavailable right now; the owner's facts still show. " : ""}
          Tap an act to pick it. Tap <span className="font-semibold text-ink">Vs</span> on two acts to see them side by side.
        </p>
        {signals.data?.demo ? (
          <p data-testid="lineup-demo-note" className="rounded-field bg-sunken px-3.5 py-2.5 text-caption text-ink-2">
            <b className="font-semibold text-ink">Demo concept, demo data.</b> {festival} has not promised this slot to anyone. The numbers are fans&rsquo; activity on Drops, seeded for the demo; no streaming or chart data.
          </p>
        ) : null}
        <div ref={compareRef} className="scroll-mt-4">
          {pair.length === 2 ? (
            <ComparePanel acts={[pair[0], pair[1]]} config={config} festival={festival} picked={value.artist}
              onPick={(n) => { setCustom(""); pick(n); }} onClose={() => setCompare([])} />
          ) : pair.length === 1 ? (
            <p data-testid="lineup-compare-hint" className="flex min-h-11 items-center rounded-field bg-sunken px-3.5 text-caption text-ink-2">
              {pair[0].name} is ready to compare. Tap Vs on one more act.
            </p>
          ) : null}
        </div>
        <div role="radiogroup" aria-label="Pick an act" className="flex flex-col gap-2">
          {visible.map((act) => {
            const on = value.artist !== "" && value.artist === act.name;
            return (
              <Fragment key={act.name}>
                <ActCard act={act} config={config} picked={on} comparing={compare.includes(act.name)} loading={loading}
                  onPick={() => { setCustom(""); pick(act.name); }} onCompare={() => toggleCompare(act.name)} />
                {on && picked ? <ActDetail act={picked} config={config} festival={festival} demo={signals.data?.demo ?? false} /> : null}
              </Fragment>
            );
          })}
        </div>
        {visible.length < sorted.length ? (
          <button type="button" data-testid="lineup-show-all" onClick={() => setShowAll(true)}
            className="flex h-12 items-center justify-center rounded-pill text-chip text-ink shadow-[inset_0_0_0_1px_var(--line-2)] hover:bg-raised">
            Show all {sorted.length} acts
          </button>
        ) : null}
        {config.open_suggestions || config.candidates.length === 0 ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-caption text-ink-2">{config.candidates.length ? "Or someone else" : "Your pick"}</span>
            <input value={custom} maxLength={60} data-testid="lineup-artist-input" onChange={(e) => { setCustom(e.target.value); pick(e.target.value); }}
              className={clsx(fieldClass, "h-12 text-body")} />
          </label>
        ) : config.candidate_rule ? <p className="text-caption text-ink-2">{config.candidate_rule}</p> : null}
      </section>

      <section aria-label="Why them, why then?" className="flex flex-col gap-2">
        <label className="flex flex-col gap-1.5">
          <span className="flex items-center justify-between gap-3">
            <span className="font-display text-title">Why them, why then?</span>
            <span data-testid="lineup-reason-count" className={clsx("nums font-mono text-mono", len > REASON_MAX ? "text-warn" : len >= 20 ? "text-ok" : "text-ink-2")}>{len}/{REASON_MAX}</span>
          </span>
          <textarea value={value.reason} rows={3} maxLength={REASON_MAX + 40} data-testid="lineup-reason"
            onChange={(e) => onChange({ ...value, reason: e.target.value })}
            placeholder={parent ? "Your own reason for the pick" : value.artist ? `What ${value.artist} does at ${slotParts(config.slot).time || "that hour"} that nobody else does` : "Pick an act, then say what they'd do with that hour"}
            className={clsx(fieldClass, "resize-none py-3 text-body")} />
        </label>
        <p className="text-caption text-ink-2">The checks right below read it as you type: one line, about this act and this slot, in your own words.</p>
      </section>

      <section aria-label="The poster (optional)" className="flex flex-col gap-4">
        <h3 className="font-display text-title">The poster <span className="text-ink-2">(optional)</span></h3>
        <Chips label="Print" options={PRINTS} labels={PRINT_LABELS} value={print} testId="lineup-style" lead={swatch}
          onChange={(p) => { const k = PRINT_INKS[p]; setPoster({ style: p, palette: [k.bg1, k.bg2, k.accent, k.ink], type: TYPE_FOR_STYLE[p] }); }} />
        <Chips label="Lettering" options={LETTERINGS} labels={TYPE_LABELS} value={lettering} testId="lineup-lettering" onChange={(type) => setPoster({ type })} />
        <label className="flex flex-col gap-1.5">
          <span className="text-micro uppercase text-ink-2">Headline (optional)</span>
          <input value={value.poster.headline} maxLength={48} data-testid="lineup-headline" onChange={(e) => setPoster({ headline: e.target.value })}
            placeholder={value.artist ? `${value.artist} closes it` : "Last set, first light"}
            className={clsx(fieldClass, "h-12 text-body")} />
        </label>
      </section>
    </div>
  );
}

const SET_TYPES = ["DJ set", "Live", "Live band", "Live A/V", "DJ + MC", "Live show"] as const;
const splitTags = (text: string) => text.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5);

/** One act's booking sheet in the owner's editor: tags, home, set type and the pitch. */
function ActSheet({ c, wants, onChange, onRemove }: { c: Candidate; wants: string[]; onChange: (next: Candidate) => void; onRemove: () => void }) {
  const [tags, setTags] = useState(c.tags.join(", "));
  const fit = slotFit({ wants } as LineupConfig, c);
  return (
    <details data-testid="lineup-config-act" className="group rounded-field bg-sunken shadow-[inset_0_0_0_1px_var(--line)]">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-3.5 py-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-[1.125rem] uppercase leading-6">{c.name}</span>
          <span className="block truncate font-mono text-mono uppercase text-ink-2">{[c.set, c.home, wants.length ? `fit ${fit.met.length}/${fit.of}` : null].filter(Boolean).join(" · ") || "Add tags, home, set and a pitch"}</span>
        </span>
        <span className="text-caption text-ink-2 group-open:hidden">Edit</span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-line px-3.5 pb-3.5 pt-3">
        <FieldLabel label="Genre and mood tags, comma separated (up to 4)">
          <input value={tags} maxLength={110} onChange={(e) => { setTags(e.target.value); onChange({ ...c, tags: splitTags(e.target.value).slice(0, 4) }); }}
            className={clsx(fieldClass, "h-11 text-body")} />
        </FieldLabel>
        <div className="grid grid-cols-2 gap-3">
          <FieldLabel label="Home city">
            <input value={c.home ?? ""} maxLength={40} onChange={(e) => onChange({ ...c, home: e.target.value || null })} className={clsx(fieldClass, "h-11 min-w-0 text-body")} />
          </FieldLabel>
          <FieldLabel label="Set type">
            <select value={c.set ?? ""} onChange={(e) => onChange({ ...c, set: e.target.value || null })} className={clsx(fieldClass, "h-11 min-w-0 text-body")}>
              <option value="">Not set</option>
              {[...new Set([...SET_TYPES, ...(c.set ? [c.set] : [])])].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </FieldLabel>
        </div>
        <FieldLabel label="The pitch: one line, in your words" aside={`${(c.pitch ?? "").length}/140`}>
          <input value={c.pitch ?? ""} maxLength={140} onChange={(e) => onChange({ ...c, pitch: e.target.value || null })} className={clsx(fieldClass, "h-11 text-body")} />
        </FieldLabel>
        <button type="button" onClick={onRemove} className="inline-flex h-11 items-center gap-1.5 self-start rounded-pill px-1 text-chip text-ink-2 hover:text-ink"><X size={14} aria-hidden /> Remove {c.name}</button>
      </div>
    </details>
  );
}

export function ConfigEditor({ value, onChange }: ConfigEditorProps<LineupConfig>) {
  const v: LineupConfig = { ...value, candidates: value.candidates ?? [], wants: value.wants ?? [], poster_styles: value.poster_styles ?? [...POSTER_STYLES] };
  const set = (patch: Partial<LineupConfig>) => onChange({ ...v, ...patch });
  const [name, setName] = useState("");
  const [wants, setWants] = useState(v.wants.join(", "));
  const add = () => {
    const n = name.trim();
    if (n !== "" && v.candidates.length < 24 && !findCandidate(v, n)) set({ candidates: [...v.candidates, { name: n, fictional: null, tags: [] }] });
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
        {field("Slot (e.g. Sunday, closing set, 01:30–03:00)", "slot", 100)}
      </div>
      <FieldLabel label="What the slot wants: tags, comma separated (acts with these tags show as a fit)">
        <input value={wants} maxLength={130} data-testid="lineup-config-wants" onChange={(e) => { setWants(e.target.value); set({ wants: splitTags(e.target.value) }); }}
          placeholder="electronic, late-night, big finish" className={clsx(fieldClass, "h-12 text-body")} />
      </FieldLabel>
      <div className="flex flex-col gap-2">
        <span className="text-caption text-ink-2">The pool: fans pick only from these acts (your roster or fictional acts). Open one to add its tags, home city, set type and pitch; fans see them on its card.</span>
        <div className="flex flex-col gap-2">
          {v.candidates.map((c, i) => (
            <ActSheet key={c.name} c={c} wants={v.wants}
              onChange={(next) => set({ candidates: v.candidates.map((x, j) => (j === i ? next : x)) })}
              onRemove={() => set({ candidates: v.candidates.filter((x) => x.name !== c.name) })} />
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
