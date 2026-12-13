"use client";

/**
 * Suggestions for a `merch` design: one self-contained panel that any merch tool can mount.
 *
 *   <RecommendPanel drop={drop} design={value} onApply={(patch) => onChange({ ...value, ...patch })} />
 *
 * Two parts, kept visibly apart:
 *   1. Rules (neutral, no AI): colourways, placement, inks and what real fans picked, ranked by the
 *      pure recommender (recommend.ts) and scored with the Drop's own checks.
 *   2. Spark (lilac = AI): a critique of the design against the brief and 3 variants from Claude,
 *      through the same /api/ai/spark route as every other type. When the AI is off, the same
 *      slot shows the rules' critique and variants, labelled as rules.
 * "Try" applies one suggestion; "Back to my design" undoes every try. Nothing is ever posted.
 */
import clsx from "clsx";
import { ArrowUp, Coffee, Loader2, MapPin, Sparkles, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { askSpark, type SparkResult } from "@/drops/spark";
import { AiTag } from "@/drops/types/shared/ui";
import { ensureAccount } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import type { Drop } from "@/lib/types";
import { FlatLay } from "./flat";
import { primarySide } from "./garment";
import { entrySchema, type MerchConfig, type MerchEntry } from "./model";
import { readability, recommend, rulesFallback, sameDesign, scoreOf, type Crowd, type Suggestion } from "./recommend";

export type RecoSection = "colourways" | "placement" | "ink" | "crowd" | "spark";
type Tab = Exclude<RecoSection, "spark">;

export type RecommendPanelProps = {
  drop: Drop<MerchConfig>;
  /** The design as it is now. */
  design: MerchEntry;
  /** Applies a change to the design (a patch of the fields a suggestion changes, or the whole saved design on undo). */
  onApply: (patch: Partial<MerchEntry>) => void;
  /** The entry being remixed, if any (the Remix check). */
  parent?: MerchEntry | null;
  /** The sheet's AI-assisted flag: set when an AI variant is tried, restored on undo. */
  ai?: { assisted: boolean; set: (on: boolean) => void };
  /** Who owns the palette, for the copy ("in Beach, Please!'s palette"). */
  brand?: string | null;
  /** Which parts to show (a stepped tool can mount one part per step). Default: all. */
  sections?: RecoSection[];
};

const TABS: { key: Tab; label: string }[] = [
  { key: "colourways", label: "Colour" }, { key: "placement", label: "Place" }, { key: "ink", label: "Ink" }, { key: "crowd", label: "Fans" },
];

// ---------- real picks from the Drop ----------

type PicksData = {
  room: { votes: number; entries: { id: string; votes: number; payload: unknown }[] };
  city: { name: string; country: string; mine: boolean; votes: number; voters: number; top: { id: string; votes: number }[] } | null;
  cities: { city: string; country: string; voters: number; mine: boolean }[];
  note: "no_city" | "too_few" | "private" | "no_votes" | null;
  yours: string | null;
  k: number;
};

function usePicks(dropId: string, choice: { city: string; country: string } | null, signedIn: boolean) {
  const [state, setState] = useState<{ key: string; data: PicksData | null; failed: boolean } | null>(null);
  const key = `${dropId}|${choice?.city ?? ""}|${choice?.country ?? ""}|${signedIn}`;
  useEffect(() => {
    const ctrl = new AbortController();
    const qs = new URLSearchParams({ drop: dropId });
    if (choice) { qs.set("city", choice.city); qs.set("country", choice.country); }
    fetch(`/api/merch/picks?${qs}`, { signal: ctrl.signal })
      .then(async (r) => (r.ok ? ((await r.json()) as PicksData) : null))
      .then((data) => setState({ key, data, failed: data === null }))
      .catch(() => { if (!ctrl.signal.aborted) setState({ key, data: null, failed: true }); });
    return () => ctrl.abort();
  }, [key, dropId, choice]);
  return state?.key === key ? state : null;
}

/** Turns the route's real numbers into the recommender's crowd: the chosen city, else the whole room. */
function crowdFrom(data: PicksData | null, scope: "city" | "room"): Crowd | null {
  if (!data || data.room.votes === 0) return null;
  const parsed = new Map<string, MerchEntry>();
  for (const e of data.room.entries) {
    const p = entrySchema.safeParse(e.payload);
    if (p.success) parsed.set(e.id, p.data);
  }
  if (scope === "city" && data.city) {
    const picks = data.city.top.flatMap((t) => { const payload = parsed.get(t.id); return payload ? [{ payload, votes: t.votes }] : []; });
    return { scope: "city", city: data.city.name, mine: data.city.mine, votes: data.city.votes, voters: data.city.voters, picks };
  }
  const picks = data.room.entries.flatMap((e) => { const payload = parsed.get(e.id); return payload && e.votes > 0 ? [{ payload, votes: e.votes }] : []; });
  return { scope: "room", city: null, mine: false, votes: data.room.votes, voters: null, picks };
}

// ---------- pieces ----------

function Thumb({ entry }: { entry: MerchEntry }) {
  return (
    <span aria-hidden className="block h-[60px] w-[54px] shrink-0 overflow-hidden rounded-thumb bg-sunken">
      <FlatLay entry={entry} sides={[primarySide(entry)]} />
    </span>
  );
}

function Checks({ passing, total, extra }: { passing: number; total: number; extra?: string }) {
  return (
    <p data-testid="merch-reco-checks" className={clsx("nums mt-1 font-mono text-mono", passing === total ? "text-ok" : "text-ink-3")}>
      {passing}/{total} CHECKS{extra ? <span className="text-ink-3"> · {extra}</span> : null}
    </p>
  );
}

function Row({ s, ai, onTry, onUndo, testId }: { s: Suggestion; ai?: boolean; onTry: () => void; onUndo?: () => void; testId: string }) {
  const extra = s.meta.ratio !== undefined && s.kind !== "placement" ? `READS ${s.meta.ratio.toFixed(1)}:1` : s.meta.votes !== undefined ? `${s.meta.votes} VOTES` : undefined;
  return (
    <li data-testid={testId} data-kind={s.kind} data-current={s.current || undefined}
      className={clsx("flex items-center gap-3 border-t border-line px-3.5 py-2.5", ai && "shadow-[inset_2px_0_0_var(--ai)]")}>
      <Thumb entry={s.entry} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-[0.9375rem] font-semibold leading-5 text-ink">{s.title}</p>
        {s.why ? <p className="mt-0.5 break-words text-caption text-ink-2">{s.why}</p> : null}
        <Checks passing={s.checks.passing} total={s.checks.total} extra={extra} />
      </div>
      {s.current && onUndo
        // The row you just tried carries its own undo, so Back is never off screen.
        ? <Button size="sm" variant="secondary" className="shrink-0" data-testid="merch-reco-undo" onClick={onUndo} aria-label={`Undo: ${s.title}`}>Undo</Button>
        : s.current
        ? <span className="w-12 shrink-0 text-center font-mono text-mono leading-4 text-ink-3">ON IT</span>
        : <Button size="sm" variant="secondary" className="shrink-0" data-testid="merch-reco-try" onClick={onTry} aria-label={`Try: ${s.title}`}>Try</Button>}
    </li>
  );
}

function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <ul aria-hidden className="flex flex-col">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-center gap-3 border-t border-line px-3.5 py-2.5">
          <span className="h-[60px] w-[54px] shrink-0 animate-pulse rounded-thumb bg-sunken" />
          <span className="flex flex-1 flex-col gap-1.5">
            <span className="h-3.5 w-2/3 animate-pulse rounded-tag bg-sunken" />
            <span className="h-3 w-5/6 animate-pulse rounded-tag bg-sunken" />
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---------- the panel ----------

export function RecommendPanel({ drop, design, onApply, parent = null, ai, brand = null, sections }: RecommendPanelProps) {
  const show = (s: RecoSection) => !sections || sections.includes(s);
  const tabs = TABS.filter((t) => show(t.key));
  const { status } = useSession();
  const [tab, setTab] = useState<Tab>(tabs[0]?.key ?? "colourways");
  const [cityChoice, setCityChoice] = useState<{ city: string; country: string } | null>(null);
  const picks = usePicks(drop.id, cityChoice, status === "signed_in");
  const palette = useMemo(() => {
    const raw = (drop.cover as { palette?: unknown } | null)?.palette;
    return Array.isArray(raw) ? raw.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)) : [];
  }, [drop.cover]);
  const others = useMemo(() => (picks?.data?.room.entries ?? []).flatMap((e) => { const p = entrySchema.safeParse(e.payload); return p.success ? [p.data] : []; }), [picks?.data]);
  const cityCrowd = useMemo(() => crowdFrom(picks?.data ?? null, "city"), [picks?.data]);
  const roomCrowd = useMemo(() => crowdFrom(picks?.data ?? null, "room"), [picks?.data]);
  const input = useMemo(() => ({ config: drop.config, design, palette, brand, others, parent, crowd: cityCrowd ?? roomCrowd }), [drop.config, design, palette, brand, others, parent, cityCrowd, roomCrowd]);
  const recs = useMemo(() => recommend(input), [input]);
  const live = (drop as { is_live_real?: boolean }).is_live_real === true;
  const roomRecs = useMemo(() => (cityCrowd && roomCrowd ? recommend({ ...input, crowd: roomCrowd }).crowd : null), [input, cityCrowd, roomCrowd]);

  // Undo: the design as it was before the first Try, and the AI flag with it.
  const [saved, setSaved] = useState<{ design: MerchEntry; ai: boolean } | null>(null);
  const [tried, setTried] = useState<{ title: string; ai: boolean } | null>(null);
  const tryIt = (s: Suggestion, viaAi: boolean) => {
    if (!saved) setSaved({ design, ai: ai?.assisted ?? false });
    // Only the fields a suggestion is about: the fan's own print (words, art, lettering) stays theirs.
    onApply({ garment: s.entry.garment, color: s.entry.color, placement: s.entry.placement, scale: s.entry.scale, print: { ...design.print, colors: s.entry.print.colors } });
    if (viaAi) ai?.set(true);
    setTried({ title: s.title, ai: viaAi });
  };
  // The live garment sits at the top of the sheet: one tap brings it into view.
  const seeIt = () => document.querySelector('[data-testid="create-preview"]')?.scrollIntoView({ block: "start", behavior: "smooth" });
  const backToMine = () => {
    if (!saved) return;
    // Back undoes what the suggestions changed; words the fan typed since stay theirs.
    onApply({ garment: saved.design.garment, color: saved.design.color, placement: saved.design.placement, scale: saved.design.scale, print: { ...design.print, colors: saved.design.print.colors } });
    ai?.set(saved.ai);
    setSaved(null);
    setTried(null);
  };

  // Spark: the same route and model setup as every type's Spark.
  const [spark, setSpark] = useState<{ loading: boolean; result: SparkResult | null; at: MerchEntry | null }>({ loading: false, result: null, at: null });
  const asking = useRef(false);
  const onSpark = async () => {
    if (asking.current) return;
    asking.current = true;
    setSpark({ loading: true, result: null, at: design });
    let result: SparkResult;
    try {
      if (status !== "signed_in") await ensureAccount("spark");
      result = await askSpark({ dropId: drop.id, type: "merch", draft: design as unknown as Record<string, unknown>, parent: parent as unknown as Record<string, unknown> | null });
    } catch {
      result = { ok: false, reason: "signin", message: null };
    }
    asking.current = false;
    setSpark({ loading: false, result, at: design });
  };
  const variants = useMemo(() => {
    if (!spark.result?.ok) return [];
    return spark.result.ideas.flatMap((idea, i): Suggestion[] => {
      const p = entrySchema.safeParse(idea.payload);
      if (!p.success) return [];
      // Scored live against the design as it is now (Fresh and Remix can change as the fan edits).
      const entry: MerchEntry = { ...design, garment: p.data.garment, color: p.data.color, placement: p.data.placement, scale: p.data.scale, print: { ...design.print, colors: p.data.print.colors } };
      const read = readability(entry.print, entry.color.hex);
      return [{ id: `spark:${i}`, kind: "colourway", title: idea.text, why: idea.note ?? "", patch: {}, entry, checks: scoreOf(entry, input), current: sameDesign(entry, design), meta: Number.isFinite(read) ? { ratio: read } : {}, rank: 3 - i }];
    });
  }, [spark.result, design, input]);
  const fallback = useMemo(() => (spark.result && !spark.result.ok ? rulesFallback(input) : null), [spark.result, input]);

  const list: Suggestion[] = tab === "colourways" ? recs.colourways : tab === "placement" ? recs.placements : tab === "ink" ? recs.inks : recs.crowd?.picks ?? [];
  const data = picks?.data ?? null;

  return (
    <div data-testid="merch-reco" className="flex flex-col gap-3">
      {tabs.length > 0 ? (
        <section aria-labelledby="merch-reco-title" className="overflow-clip rounded-card bg-paper shadow-1">
          <header className="flex items-center gap-2 px-3.5 pb-2 pt-3">
            <h3 id="merch-reco-title" className="text-micro uppercase text-ink-2">Make it land</h3>
            <span className="ml-auto text-caption text-ink-3">Your design</span>
            <Checks passing={recs.current.passing} total={recs.current.total} />
          </header>

          {saved ? (
            <div data-testid="merch-reco-trying" className="sticky top-0 z-10 flex flex-wrap items-center gap-x-2 border-y border-line bg-sunken px-3.5 py-1.5">
              <p className="min-w-0 basis-full truncate pt-1.5 text-caption text-ink-2 sm:basis-0 sm:flex-1 sm:pt-0" title={tried?.title}>
                {tried ? <>Trying: <span className="font-semibold text-ink">{tried.title}</span></> : "Edited from a suggestion"}
              </p>
              <button type="button" data-testid="merch-reco-see" onClick={seeIt}
                className="-ml-2 inline-flex h-11 shrink-0 items-center gap-1 rounded-pill px-2 text-chip text-ink-2 hover:text-ink sm:ml-0">
                <ArrowUp size={14} aria-hidden /> See it
              </button>
              <button type="button" data-testid="merch-reco-back" onClick={backToMine}
                className="-mr-1.5 ml-auto inline-flex h-11 shrink-0 items-center gap-1.5 rounded-pill px-2.5 text-chip text-ink hover:bg-raised sm:ml-0">
                <Undo2 size={15} aria-hidden /> Back to my design
              </button>
            </div>
          ) : null}

          {tabs.length > 1 ? (
            <div role="tablist" aria-label="Suggestions" className="flex gap-1 border-t border-line px-2 py-1.5">
              {tabs.map((t) => (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} data-testid="merch-reco-tab" data-value={t.key}
                  onClick={() => setTab(t.key)}
                  className={clsx("h-11 min-w-0 flex-1 rounded-pill px-2 text-chip transition-colors duration-[180ms]", tab === t.key ? "bg-raised text-ink" : "text-ink-2 hover:text-ink")}>
                  {t.label}
                </button>
              ))}
            </div>
          ) : null}

          <div role="tabpanel" aria-label={TABS.find((t) => t.key === tab)?.label} data-testid="merch-reco-list" data-tab={tab}>
            {tab === "crowd" ? (
              picks === null ? <Skeleton rows={2} /> : picks.failed ? (
                <p className="border-t border-line px-3.5 py-3 text-body text-ink-2">The fans&rsquo; picks didn&rsquo;t load. The other tabs still work.</p>
              ) : (
                <>
                  <div className="flex flex-col gap-2 border-t border-line px-3.5 py-2.5">
                    {recs.crowd?.headline ? <p data-testid="merch-reco-crowd" className="text-body text-ink">{recs.crowd.headline}</p> : null}
                    <p className="text-caption text-ink-2">{crowdNote(data, recs.crowd?.scope ?? null, live)}</p>
                    {data && data.cities.length > 1 ? (
                      <div role="radiogroup" aria-label="City" className="-mx-3.5 flex gap-1.5 overflow-x-auto px-3.5 pb-0.5">
                        {data.cities.slice(0, 6).map((c) => {
                          const on = data.city?.name === c.city && data.city.country === c.country;
                          return (
                            <button key={`${c.city}|${c.country}`} type="button" role="radio" aria-checked={on} data-testid="merch-reco-city"
                              onClick={() => setCityChoice({ city: c.city, country: c.country })}
                              className={clsx("inline-flex h-11 shrink-0 items-center gap-1 rounded-pill px-3 text-chip", on ? "bg-ink text-paper" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                              {c.mine ? <MapPin size={13} aria-hidden /> : null}{c.city}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                  {list.length ? <ul className="flex flex-col">{list.map((s) => <Row key={s.id} s={s} testId="merch-reco-item" onTry={() => tryIt(s, false)} onUndo={saved && tried?.title === s.title ? backToMine : undefined} />)}</ul> : null}
                  {roomRecs?.headline ? <p className="border-t border-line px-3.5 py-2.5 text-caption text-ink-2">Across the whole Drop: {roomRecs.headline.replace(/^Fans in this Drop: /, "")}</p> : null}
                </>
              )
            ) : list.length ? (
              <ul className="flex flex-col">{list.map((s) => <Row key={s.id} s={s} testId="merch-reco-item" onTry={() => tryIt(s, false)} onUndo={saved && tried?.title === s.title ? backToMine : undefined} />)}</ul>
            ) : (
              <p className="border-t border-line px-3.5 py-3 text-body text-ink-2">
                {tab === "ink" && design.print.kind === "design_entry" ? "The fans’ sign prints in its own three inks." : "Nothing better to suggest here: your design already fits."}
              </p>
            )}
          </div>
          <p className="border-t border-line px-3.5 py-2 text-caption text-ink-3">From the owner&rsquo;s range, the Drop&rsquo;s checks and {live ? "real votes" : "seeded demo votes"}. No AI.</p>
        </section>
      ) : null}

      {show("spark") ? (
        <section aria-label="Spark" data-testid="merch-spark" className="overflow-hidden rounded-card bg-paper shadow-1">
          {spark.result === null && !spark.loading ? (
            <button type="button" data-testid="merch-spark-ask" onClick={onSpark}
              className="flex min-h-12 w-full items-center gap-2.5 px-3.5 py-2 text-left transition-colors hover:bg-sunken">
              <Sparkles size={16} aria-hidden className="shrink-0 text-ai" />
              <span className="min-w-0 flex-1">
                <span className="block text-[0.9375rem] font-semibold leading-5">Ask Spark about your design</span>
                <span className="block text-caption text-ink-2">A critique against the brief, and 3 variants to try</span>
              </span>
              <AiTag>AI</AiTag>
            </button>
          ) : spark.loading ? (
            <div aria-live="polite">
              <p className="flex items-center gap-2 px-3.5 pb-2 pt-3 text-caption text-ink-2">
                <Loader2 size={14} aria-hidden className="animate-spin text-ai" /> Spark is reading the brief and your design…
              </p>
              <Skeleton />
            </div>
          ) : spark.result?.ok ? (
            <div data-testid="merch-spark-result">
              <div className="flex items-center gap-2 px-3.5 pb-2 pt-3">
                <Sparkles size={14} aria-hidden className="text-ai" />
                <span className="text-micro uppercase text-ink-2">Spark</span>
                <span className="ml-auto"><AiTag>AI-assisted if used</AiTag></span>
              </div>
              {spark.result.critique ? (
                <div data-testid="merch-spark-critique" className="border-t border-line px-3.5 py-3 shadow-[inset_2px_0_0_var(--ai)]">
                  <p className="text-micro uppercase text-ai">On your design</p>
                  <p className="mt-1 text-body text-ink">{spark.result.critique}</p>
                </div>
              ) : null}
              <ul className="flex flex-col">{variants.map((s) => <Row key={s.id} s={s} ai testId="merch-spark-variant" onTry={() => tryIt(s, true)} onUndo={saved && tried?.title === s.title ? backToMine : undefined} />)}</ul>
              <SparkFoot saved={saved !== null} onBack={backToMine} onAgain={onSpark} note="Try puts it on your tee. Posting it tags your entry AI-assisted." />
            </div>
          ) : fallback ? (
            <div data-testid="merch-spark-fallback">
              <div className="flex items-center gap-2 px-3.5 pb-2 pt-3">
                <span className="text-micro uppercase text-ink-2">Suggestions</span>
                <span className="ml-auto rounded-tag bg-sunken px-1.5 text-[11px] font-semibold leading-5 text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]">Rules, not AI</span>
              </div>
              <p className="flex items-start gap-2 border-t border-line px-3.5 py-2.5 text-caption text-ink-2" data-testid="merch-spark-resting">
                <Coffee size={15} strokeWidth={1.75} aria-hidden className="mt-px shrink-0" />
                <span>{restingLine(spark.result)} These come from the Drop&rsquo;s rules instead.</span>
              </p>
              <div className="border-t border-line px-3.5 py-3">
                <p className="text-micro uppercase text-ink-2">On your design</p>
                <p className="mt-1 text-body text-ink">{fallback.critique}</p>
              </div>
              <ul className="flex flex-col">{fallback.variants.map((s) => <Row key={s.id} s={s} testId="merch-spark-variant" onTry={() => tryIt(s, false)} onUndo={saved && tried?.title === s.title ? backToMine : undefined} />)}</ul>
              <SparkFoot saved={saved !== null} onBack={backToMine} onAgain={onSpark} again="Try Spark again" note="Rules only: no AI was used, so nothing gets tagged." />
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function SparkFoot({ saved, onBack, onAgain, note, again = "Ask again" }: { saved: boolean; onBack: () => void; onAgain: () => void; note: string; again?: string }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-1 border-t border-line px-1.5">
        {saved ? (
          <button type="button" data-testid="merch-spark-back" onClick={onBack} className="inline-flex h-11 items-center gap-1.5 rounded-pill px-2 text-chip text-ink hover:bg-raised">
            <Undo2 size={15} aria-hidden /> Back to my design
          </button>
        ) : null}
        <button type="button" data-testid="merch-spark-again" onClick={onAgain} className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-pill px-2 text-chip text-ink-2 hover:text-ink">
          <Sparkles size={14} aria-hidden className="text-ai" /> {again}
        </button>
      </div>
      <p className="border-t border-line px-3.5 py-2 text-caption text-ink-3">{note}</p>
    </>
  );
}

function restingLine(result: SparkResult | null): string {
  if (!result || result.ok) return "";
  if (result.reason === "signin") return "Spark comes with an account.";
  if (result.reason === "busy") return "Spark needs a breather.";
  if (result.reason === "offline") return "Spark couldn’t be reached.";
  return "Spark is resting.";
}

function crowdNote(data: PicksData | null, scope: "city" | "room" | null, live: boolean): string {
  if (!data) return "";
  // A Drop without the Live badge runs on seeded demo votes: say so wherever votes are counted.
  const seeded = live ? "" : " Seeded demo votes.";
  return note(data, scope) + seeded;
}

function note(data: PicksData, scope: "city" | "room" | null): string {
  if (data.note === "no_votes" || data.room.votes === 0) return "No votes in this Drop yet: fans’ picks show up here once the room votes.";
  const k = `at least ${data.k} fans who share their city`;
  if (scope === "city" && data.city) {
    const base = `From ${data.city.votes} votes by ${data.city.voters} fans in ${data.city.name} who share their city.`;
    if (data.city.mine) return base;
    if (data.note === "too_few" && data.yours) return `Not enough fans in ${data.yours} have voted yet (${k}). ${data.city.name} has the most votes. ${base}`;
    if (data.note === "no_city") return `${data.city.name} has the most votes here. Add your city to your profile to see your own. ${base}`;
    return base;
  }
  if (data.note === "private") return `City picks are the owner’s to see on this Drop. These are all ${data.room.votes} votes.`;
  return `No city has ${k} yet. These are all ${data.room.votes} votes in the Drop.`;
}
