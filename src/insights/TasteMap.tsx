"use client";

import clsx from "clsx";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, Maximize2, Minus, Plus, RefreshCw, X } from "lucide-react";
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { formatCount } from "@/components/ui/Bits";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { useNow } from "@/lib/useNow";
import { useCityTop, useTasteMap, type InsightFilters, type MapEntry, type ScopeDrop, type Source } from "@/insights/api";
import { SEGMENT_LABEL, TYPE_LABEL, countryName, pct, times } from "@/insights/format";
import { BASEMAP_HTML } from "@/insights/map/basemap.gen";
import { createEngine, type Engine } from "@/insights/map/engine";
import {
  K_MAX, NOMINAL, VIEWS, VIEW_KEYS, bestView, fit, fitPoints, lod, pinPx, strokeVars, toScreen, viewBoxOf, visibleArea,
  type Cam, type Size, type ViewKey,
} from "@/insights/map/geo";
import { placeLabels } from "@/insights/map/labels";
import css from "@/insights/map/tastemap.module.css";
import {
  actAction, actName, buildPins, cityAction, decision, headline, leaders, regionPlan, shownLift, subLine,
  type ActGroup, type Pin, type Scope,
} from "@/insights/tastemap-model";

/**
 * The taste map (BUILD_SPEC, design A with grafts): a real Natural Earth map where every city with at
 * least k consenting fans is an area-true circle coloured by the act that leads it, with the finding
 * and the decision as the card's first lines. One payload per lens; chips, views and taps cost 0
 * requests. React owns every node; the engine only moves a wrapper during gestures (map/engine.ts).
 */

type Sel = { kind: "city"; key: string } | { kind: "country"; cc: string } | null;
const SEGMENTS = [
  { value: null, label: "All" },
  { value: "RO", label: "Romania" },
  { value: "MD", label: "Moldova" },
  { value: "diaspora", label: "Diaspora" },
  { value: "global", label: "Global" },
] as const;
const EMPTY: never[] = [];
type Framing = ViewKey | "cities" | null;
const frame = (f: ViewKey | "cities", pins: Pin[], size: Size) => (f === "cities" ? fitPoints(pins, size, 0.86) : fit(VIEWS[f].box, size));
const inFilter = (p: Pin, f: string) => p.cc === f || p.seg === f;

export const TasteMap = memo(function TasteMap({ filters, initialCountry, live, onCountry, drops, scopeKind, source, onShowAllTime }: {
  filters: InsightFilters; initialCountry: string | null; live: boolean; onCountry: (country: string | null) => void;
  drops: ScopeDrop[]; scopeKind: "owner" | "platform"; source: Source; onShowAllTime: () => void;
}) {
  // ---------- lens: which Drop the map reads (§3.4) ----------
  const owner = scopeKind === "owner";
  const topDrop = drops[0] ?? null;
  const [lens, setLens] = useState<"drop" | "all">("drop");
  const lensControl = owner && !filters.drop && drops.length > 1;
  const lensDropId = filters.drop ?? (owner && topDrop && (lens === "drop" || drops.length === 1) ? topDrop.id : null);
  const lensDrop = drops.find((d) => d.id === lensDropId) ?? null;
  const dropLabel = topDrop ? (topDrop.title.length <= 22 ? topDrop.title : TYPE_LABEL[topDrop.type] ?? topDrop.title.slice(0, 21) + "…") : "";
  const lensName = lensDrop ? (lensDrop.title.length <= 22 ? lensDrop.title : TYPE_LABEL[lensDrop.type] ?? `${lensDrop.title.slice(0, 21)}…`) : owner ? "All Drops" : "Every Drop";
  const scope: Scope = !owner ? { kind: "platform" } : lensDrop ? { kind: "drop", type: lensDrop.type } : { kind: "all" };
  const mapFilters = useMemo(() => ({ ...filters, drop: lensDropId }), [filters, lensDropId]);
  const map = useTasteMap(mapFilters, live);
  const data = map.data;
  const k = data?.k ?? 10;

  // ---------- pins: the lens set, then the country filter ----------
  const built = useMemo(() => buildPins(data?.cities ?? EMPTY), [data]);
  const [chip, setChip] = useState<string | null>(initialCountry);
  // §10.2 rule 7: the chip lights up at once; the map, lists and headline follow in an interruptible render.
  const country = useDeferredValue(chip);
  const pins = useMemo(() => (country ? built.pins.filter((p) => inFilter(p, country)) : built.pins), [built, country]);
  const groups = useMemo(() => leaders(pins), [pins]);
  const chips = useMemo(() => {
    const byCountry = new Map<string, number>();
    for (const p of built.pins) if (p.cc !== "RO" && p.cc !== "MD") byCountry.set(p.cc, (byCountry.get(p.cc) ?? 0) + p.fans);
    const top = [...byCountry.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([cc]) => ({ value: cc as string | null, label: countryName(cc) }));
    return [...SEGMENTS.map((s) => ({ value: s.value as string | null, label: s.label })), ...top]
      .map((c) => ({ ...c, count: c.value ? built.pins.filter((p) => inFilter(p, c.value as string)).length : built.pins.length }));
  }, [built]);

  // ---------- camera ----------
  const [size, setSize] = useState<Size>(NOMINAL);
  const [stacked, setStacked] = useState(true);
  const [ready, setReady] = useState(false);
  // what the camera is framing, so a resize can re-fit it: a view, the filtered cities, or (null) where the user left it
  const [framing, setFraming] = useState<Framing>(() => bestView(pins));
  const view = framing === "cities" ? null : framing;
  const [cam, setCam] = useState<Cam>(() => frame(bestView(pins), pins, NOMINAL));
  const [sel, setSel] = useState<Sel>(null);
  const [act, setAct] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  // A lens or chip change (or the first data) fits the map to the cities, clearing selection and focus.
  // "All" goes back to the best view of the whole set; a chip frames its own cities.
  const filterKey = `${lensDropId ?? "*"}|${country ?? "*"}`;
  const [fitted, setFitted] = useState<string | null>(pins.length ? filterKey : null);
  if (pins.length && !map.isPlaceholderData && fitted !== filterKey) {
    setFitted(filterKey);
    if (fitted !== null) { setSel(null); setAct(null); }
    if (fitted !== null || framing !== null) {
      const next: Framing = country ? "cities" : bestView(pins);
      setFraming(next);
      setCam(frame(next, pins, size));
    }
  }

  const sectionRef = useRef<HTMLElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const camRef = useRef(cam);
  const sizeRef = useRef(size);
  const tapRef = useRef<(sx: number, sy: number, cx: number, cy: number) => void>(() => {});
  const refitRef = useRef<(s: Size) => void>(() => {});

  useLayoutEffect(() => {
    camRef.current = cam;
    sizeRef.current = size;
    engineRef.current?.settle();
  }, [cam, size]);

  useEffect(() => {
    const viewport = viewportRef.current, wrapper = wrapperRef.current, section = sectionRef.current;
    if (!viewport || !wrapper || !section) return;
    const engine = createEngine(viewport, wrapper, {
      cam: () => camRef.current,
      size: () => sizeRef.current,
      onCommit: (c) => setCam(c),
      onTap: (sx, sy, cx, cy) => tapRef.current(sx, sy, cx, cy),
      onMove: () => setFraming(null),
      onHint: setHint,
    });
    engineRef.current = engine;
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.target === section) setStacked(e.contentRect.width < 880);
        else {
          const s = { w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) };
          if (s.w > 0 && s.h > 0) refitRef.current(s);
        }
      }
    });
    ro.observe(section);
    ro.observe(viewport);
    return () => { ro.disconnect(); engine.destroy(); engineRef.current = null; };
  }, []);

  // the real size arrived: re-fit what is framed, unless the user has moved the map
  // compared with the last size asked for, not the last one rendered: a quick A→B→A resize must end at A
  const askedRef = useRef<Size | null>(null);
  useLayoutEffect(() => {
    refitRef.current = (s: Size) => {
      if (askedRef.current && s.w === askedRef.current.w && s.h === askedRef.current.h) return;
      askedRef.current = s;
      setSize(s);
      if (framing !== null) setCam(frame(framing, pins, s));
      setReady(true);
    };
  });
  useEffect(() => {
    if (ready) requestAnimationFrame(() => performance.mark("tastemap:ready"));
  }, [ready]);

  // ---------- selection ----------
  const maxFans = built.maxFans;
  const selPin = sel?.kind === "city" ? pins.find((p) => p.key === sel.key) ?? null : null;
  const peek = stacked && selPin !== null;
  // §10.2 rule 7: the ring and the peek strip follow a tap at once; the panel follows in an interruptible render.
  const panelSel = useDeferredValue(sel);
  const panelPin = panelSel?.kind === "city" ? pins.find((p) => p.key === panelSel.key) ?? null : null;

  const bringIntoView = useCallback((p: Pin) => {
    const c = camRef.current, s = sizeRef.current;
    const [x, y] = toScreen(p.x, p.y, c, s);
    const a = visibleArea(s);
    const top = s.h / 2 + a.oy - a.h / 2, bot = s.h - (stacked ? 60 : 54);
    if (c.k >= 0.06 && x > 48 && x < s.w - 48 && y > top + 24 && y < bot - 24) return;
    const nk = c.k < 0.06 ? 0.16 : c.k;
    void engineRef.current?.fly({ k: nk, cx: p.x - a.ox / nk, cy: p.y - (a.oy - (stacked ? 20 : 0)) / nk });
  }, [stacked]);

  const selectCity = useCallback((p: Pin) => { setSel({ kind: "city", key: p.key }); bringIntoView(p); }, [bringIntoView]);
  const close = useCallback(() => setSel(null), []);
  const focusAct = useCallback((name: string | null) => {
    setSel(null);
    setAct(name);
    if (name) {
      setFraming(null);
      const list = pins.filter((p) => p.lead?.name === name && !p.tie);
      void engineRef.current?.fly(fitPoints(list, sizeRef.current));
    }
  }, [pins]);

  useLayoutEffect(() => {
    tapRef.current = (sx, sy, cx, cy) => {
      const cand: { p: Pin; d: number }[] = [];
      for (const p of pins) {
        const [x, y] = toScreen(p.x, p.y, cam, size);
        const d = Math.hypot(x - sx, y - sy);
        if (d <= Math.max(22, pinPx(p.fans, maxFans, cam.k) + 4)) cand.push({ p, d });
      }
      cand.sort((a, b) => a.d - b.d);
      if (cand.length >= 2 && cand[1].d - cand[0].d < 9 && cam.k < K_MAX * 0.6) { setFraming(null); engineRef.current?.zoomAt(2.6, sx, sy); return; }
      if (cand.length) return selectCity(cand[0].p);
      const el = document.elementFromPoint(cx, cy);
      const region = el instanceof Element ? el.closest("[data-id],[data-c]") : null;
      if (region && viewportRef.current?.contains(region)) {
        const cc = region.getAttribute("data-id") ?? "RO"; // a county belongs to Romania
        if (!cc.startsWith("n")) return setSel({ kind: "country", cc });
      }
      if (sel) setSel(null);
    };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSel(null); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const pickCountry = useCallback((value: string | null) => { setChip(value); onCountry(value); }, [onCountry]);
  const pickLens = useCallback((next: "drop" | "all") => setLens(next), []);
  const goView = useCallback((key: ViewKey) => { setFraming(key); void engineRef.current?.fly(fit(VIEWS[key].box, sizeRef.current)); }, []);
  const zoom = useCallback((f: number) => { setFraming(null); engineRef.current?.zoomAt(f); }, []);
  const fitAll = useCallback(() => { setFraming("cities"); void engineRef.current?.fly(frame("cities", pins, sizeRef.current)); }, [pins]);

  // ---------- derived text ----------
  const title = headline(pins);
  const decisionText = decision(pins, scope, k);
  const sub = subLine(pins, lensName);
  const offMap = useMemo(() => pins.filter((p) => { const [x, y] = toScreen(p.x, p.y, cam, size); return x < 0 || y < 0 || x > size.w || y > size.h; }).length, [pins, cam, size]);
  const biggest = pins[0] ?? null;
  const ariaLabel = `${view ? VIEWS[view].label : "Map"}: ${pins.length} ${pins.length === 1 ? "city" : "cities"} with fans.${biggest ? ` Largest ${biggest.city}, ${formatCount(biggest.fans)} fans.` : ""}`;
  const announce = selPin ? `${selPin.city}: ${selPin.tie ? "tied" : `${selPin.lead?.name ?? "no leader"} leads`}, ${formatCount(selPin.fans)} fans.` : sel?.kind === "country" ? `${countryName(sel.cc)} selected.` : "";

  return (
    <section ref={sectionRef} data-testid="taste-map" aria-label="Taste map" data-ready={ready ? "" : undefined}
      className={clsx(css.gate, "@container flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1 lg:-order-1 lg:col-span-2 lg:p-6")}>
      <header className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-micro uppercase text-ink-2">Taste map</p>
          {source !== "none" ? <span className="rounded-pill bg-sunken px-2 py-0.5 text-caption text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]">{source === "demo" ? "Demo data" : "Real people"}</span> : null}
          {live ? <UpdatedAgo at={map.dataUpdatedAt} fetching={map.isFetching} /> : null}
        </div>
        <h2 className="font-display text-title [text-wrap:balance]">{title}</h2>
        <p className="text-body text-ink"><b className="font-semibold">Decision:</b> {decisionText}</p>
        <p className="text-caption text-ink-2">{sub}</p>
      </header>

      <div className="flex min-w-0 flex-col gap-2 @[880px]:flex-row @[880px]:items-center">
        {lensControl && topDrop ? (
          <div role="group" aria-label="Which Drop" className="inline-flex shrink-0 self-start rounded-pill bg-sunken p-1">
            {([["drop", dropLabel], ["all", "All Drops"]] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={lens === value} onClick={() => pickLens(value)}
                className={clsx("relative inline-flex h-[34px] items-center gap-2 rounded-pill px-3.5 text-chip before:absolute before:inset-x-0 before:-inset-y-[5px]",
                  lens === value ? "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)]" : "text-ink-2")}>
                {value === "drop" && topDrop.status === "live" ? <span aria-hidden className="h-2 w-2 rounded-pill bg-live shadow-[0_0_0_3px_var(--live-soft)]" /> : null}
                {label}
              </button>
            ))}
          </div>
        ) : null}
        <CountryChips chips={chips} country={chip} onPick={pickCountry} />
      </div>

      <div className="flex min-w-0 flex-col gap-3 @[880px]:grid @[880px]:grid-cols-[minmax(0,1fr)_minmax(320px,380px)] @[880px]:gap-5">
        <div ref={viewportRef} className={clsx(css.viewport, "-mx-4 h-[clamp(300px,54svh,460px)] lg:-mx-6 @[880px]:!mx-0 @[880px]:h-[clamp(420px,calc(100svh-300px),620px)] @[880px]:rounded-field")}>
          <div ref={wrapperRef} className={css.wrapper}>
            <MapSvg pins={pins} built={built} cam={cam} size={size} sel={sel} act={act} peek={peek} ariaLabel={ariaLabel} />
          </div>
          {/* controls: real buttons, outside the moving wrapper */}
          <div role="tablist" aria-label="Map view" className={clsx(css.ctl, "absolute left-2.5 top-2.5 inline-flex rounded-pill p-[3px]")}>
            {VIEW_KEYS.map((key) => (
              <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => goView(key)}
                className={clsx("relative h-9 min-w-11 rounded-pill px-3 text-chip before:absolute before:inset-x-0 before:-inset-y-1", view === key ? "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)]" : "text-ink-2")}>
                {VIEWS[key].label}
              </button>
            ))}
          </div>
          <div className={clsx(css.ctl, "absolute right-2.5 top-2.5 flex overflow-hidden rounded-field")}>
            <button type="button" aria-label="Zoom in" onClick={() => zoom(2)} disabled={cam.k >= K_MAX * 0.99} className="grid h-11 w-11 place-items-center text-ink disabled:text-ink-3"><Plus size={18} aria-hidden /></button>
            <button type="button" aria-label="Zoom out" onClick={() => zoom(0.5)} className="grid h-11 w-11 place-items-center text-ink shadow-[inset_1px_0_0_var(--line)]"><Minus size={18} aria-hidden /></button>
          </div>
          {peek && selPin ? (
            <div className="absolute inset-x-0 bottom-0 flex h-[52px] items-center gap-2 bg-surface px-3 shadow-[inset_0_1px_0_var(--line-2)] @[880px]:hidden">
              <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-pill" style={{ background: selPin.color }} />
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="text-chip font-semibold text-ink [overflow-wrap:anywhere]">{selPin.city}</span>
                <span className="text-caption text-ink-2 [overflow-wrap:anywhere]">{selPin.tie ? "Tied" : `${selPin.lead?.name ?? "–"} leads`} · {formatCount(selPin.fans)} fans</span>
              </span>
              <button type="button" onClick={() => document.getElementById("tm-place")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                className="inline-flex h-11 shrink-0 items-center gap-1 rounded-pill px-3 text-chip text-ink">Details<ChevronDown size={16} aria-hidden /></button>
            </div>
          ) : offMap > 0 && pins.length > 0 ? (
            <button type="button" onClick={fitAll} className={clsx(css.ctl, "absolute bottom-2.5 left-2.5 inline-flex h-9 items-center gap-1.5 rounded-pill px-3 text-chip text-ink")}>
              <Maximize2 size={15} aria-hidden />+{offMap} {offMap === 1 ? "city" : "cities"} off-map
            </button>
          ) : null}
          <p className={clsx("pointer-events-none absolute bottom-1.5 right-2.5 rounded-sm bg-surface/80 px-1 text-[10px] text-ink-3", peek && "hidden @[880px]:block")}>Natural Earth</p>
          <p role="status" className={clsx(css.hint, "absolute left-1/2 top-14 -translate-x-1/2 whitespace-nowrap rounded-field bg-raised px-3 py-2 text-caption text-ink")} data-on={hint ? "" : undefined}>{hint ?? ""}</p>
          {map.isError && !data ? (
            <div className="absolute inset-x-0 bottom-16 flex justify-center">
              <button type="button" onClick={() => void map.refetch()} className={clsx(css.ctl, "h-11 rounded-pill px-4 text-chip text-ink")}>Couldn&apos;t load the map · Retry</button>
            </div>
          ) : !data ? (
            <p aria-live="polite" className={clsx(css.ctl, "absolute bottom-16 left-1/2 -translate-x-1/2 rounded-pill px-4 py-2 text-chip text-ink-2")}>Loading cities…</p>
          ) : pins.length === 0 ? (
            <div className="absolute inset-0 grid place-items-center p-6">
              <div className="flex max-w-xs flex-col items-center gap-3 rounded-card bg-surface p-4 text-center shadow-1">
                <p className="text-body text-ink">No city has {k} or more consenting fans here yet.</p>
                {filters.window !== "all" ? (
                  <button type="button" onClick={onShowAllTime} className="h-11 rounded-pill bg-ink px-4 text-chip text-paper">Show all time</button>
                ) : country ? (
                  <button type="button" onClick={() => pickCountry(null)} className="h-11 rounded-pill bg-ink px-4 text-chip text-paper">Show all countries</button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-4 @[880px]:h-[clamp(420px,calc(100svh-300px),620px)] @[880px]:overflow-y-auto @[880px]:overscroll-contain @[880px]:pr-1">
          {panelPin ? (
            <CityCard key={panelPin.key} pin={panelPin} pins={pins} k={k} filters={mapFilters} onClose={close} onFocusAct={focusAct} onCity={selectCity} />
          ) : panelSel?.kind === "country" ? (
            <CountryCard cc={panelSel.cc} pins={pins.filter((p) => p.cc === panelSel.cc)} k={k} onClose={close} onCity={selectCity} />
          ) : (
            <>
              {pins.length > 0 && pins.length <= 4 ? (
                <p className="rounded-field bg-sunken p-3 text-caption text-ink-2">Thin data: only {pins.length} {pins.length === 1 ? "city clears" : "cities clear"} the privacy minimum of {k} fans. Treat the leaders as hints.</p>
              ) : null}
              <ActList groups={groups} act={act} onFocus={focusAct} />
              <CityList pins={pins} k={k} onCity={selectCity} />
              <SizeKey maxFans={maxFans} k={cam.k} />
              {country === null && data && data.other.cities > 0 ? (
                <p className="text-caption text-ink-2">Not mapped: {formatCount(data.other.votes)} votes from {data.other.cities} smaller {data.other.cities === 1 ? "place" : "places"} (under {k} fans each, pooled for privacy).</p>
              ) : null}
            </>
          )}
        </div>
      </div>

      <p className="sr-only" aria-live="polite">{announce}</p>
      <p className="text-caption text-ink-2">
        Only fans who agreed to anonymous insights are counted; a city appears once {k} of them have voted.{live ? " Refreshes every 60 s." : ""} Basemap: Natural Earth (public domain) via world-atlas 2.0.2 (ISC).
      </p>
    </section>
  );
});

// ---------- the map: one <svg role="img">, React-rendered in map units ----------
/** The right half of a circle (a tie's second act). */
const half = (x: number, y: number, r: number) => `M${x} ${y - r}A${r} ${r} 0 0 1 ${x} ${y + r}Z`;
const Basemap = memo(function Basemap() {
  return <g dangerouslySetInnerHTML={{ __html: BASEMAP_HTML }} />;
});

const MapSvg = memo(function MapSvg({ pins, built, cam, size, sel, act, peek, ariaLabel }: {
  pins: Pin[]; built: { pins: Pin[]; maxFans: number }; cam: Cam; size: Size; sel: Sel; act: string | null; peek: boolean; ariaLabel: string;
}) {
  const k = cam.k;
  const selKey = sel?.kind === "city" ? sel.key : null;
  const radius = useCallback((p: Pin) => pinPx(p.fans, built.maxFans, k), [built.maxFans, k]);
  const labels = useMemo(() => placeLabels({
    pins: pins.map((p) => ({ key: p.key, city: p.city, x: p.x, y: p.y, r: radius(p), fans: p.fans, act: p.tie ? null : p.lead?.name ?? null, tie: p.tie, color: p.color })),
    cam, size, selKey, act, peek,
  }), [pins, radius, cam, size, selKey, act, peek]);
  // data-driven fills: countries with a shown city, and the selected country's outline
  const style = useMemo(() => {
    const has = [...new Set(pins.map((p) => p.cc))].filter((cc) => cc !== "RO" && cc !== "MD");
    let s = has.length ? `${has.map((cc) => `[data-tm] path[data-id="${cc}"]`).join(",")}{fill:var(--tm-land-fans)}` : "";
    if (sel?.kind === "country") {
      const q = `path[data-id="${sel.cc}"]`;
      s += `[data-tm] .L-world ${q}{stroke:var(--ink-2);stroke-width:calc(var(--sw-w) * 2.67)}[data-tm] .L-eu ${q}{stroke:var(--ink-2);stroke-width:calc(var(--sw-e) * 2.13)}[data-tm] .L-ro ${q}{stroke:var(--ink-2);stroke-width:calc(var(--sw-r) * 2)}`;
      if (sel.cc === "RO") s += `[data-tm] .counties path{stroke:var(--ink-2)}`;
    }
    return s;
  }, [pins, sel]);
  const selPin = selKey ? pins.find((p) => p.key === selKey) : undefined;
  return (
    <svg role="img" aria-label={ariaLabel} data-tm="" viewBox={viewBoxOf(cam, size)} preserveAspectRatio="xMidYMid meet"
      className={clsx(css.svg, lod(k))} style={strokeVars(k) as CSSProperties}>
      <Basemap />
      <style>{style}</style>
      <g className={css.labels} aria-hidden>
        {labels.geo.map((g) => (
          <text key={`${g.kind}-${g.text}`} data-l={g.kind} x={g.x} y={g.y} textAnchor="middle" className={g.kind === "sea" ? css.sea : g.kind === "county" ? css.county : css.country}
            fontSize={(g.kind === "sea" ? 11 : g.kind === "county" ? 10.5 : 10) / k} strokeWidth={3 / k}>{g.text}</text>
        ))}
      </g>
      <g className={css.late} pointerEvents="none">
        {pins.map((p) => (
          <g key={p.key} role="button" tabIndex={-1} aria-label={`${p.city}, ${formatCount(p.fans)} fans, ${formatCount(p.votes)} votes. Leads: ${p.tie ? "tied" : p.lead?.name ?? "–"}.`}>
            <circle cx={p.x} cy={p.y} r={radius(p) / k} className={css.pin} style={{ fill: p.split?.[0] ?? p.color }} strokeWidth={1.5 / k}
              data-dim={act && p.lead?.name !== act && p.key !== selKey ? "" : undefined} data-faint={!act && selKey && p.key !== selKey ? "" : undefined} />
            {p.split ? (
              <path d={half(p.x, p.y, radius(p) / k)} className={css.pin} style={{ fill: p.split[1] }} strokeWidth={1.5 / k}
                data-dim={act && p.key !== selKey ? "" : undefined} data-faint={!act && selKey && p.key !== selKey ? "" : undefined} />
            ) : null}
          </g>
        ))}
        {selPin ? <circle cx={selPin.x} cy={selPin.y} r={(radius(selPin) + 3.5) / k} className={css.ring} strokeWidth={2 / k} /> : null}
      </g>
      <g className={clsx(css.labels, css.late)} aria-hidden>
        {labels.cities.map((l) => (
          <text key={l.key} data-l="city" x={l.x} y={l.y} textAnchor={l.anchor} className={css.city} fontSize={12 / k} strokeWidth={3 / k}>
            {l.sel ? <tspan textDecoration="underline">{l.name}</tspan> : l.name}
            {l.act ? <tspan data-l="act" x={l.x} dy={13 / k} className={css.act} fontSize={10 / k} style={{ fill: l.color }}>{l.act}</tspan> : null}
          </text>
        ))}
      </g>
    </svg>
  );
});

// ---------- header bits ----------
/** Only on live data: one text node, every 10 s. Nothing ticks on demo data. */
function UpdatedAgo({ at, fetching }: { at: number; fetching: boolean }) {
  const now = useNow(10_000);
  const ago = at && now !== null ? Math.max(0, Math.round((now - at) / 1000)) : null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-caption text-ink-2" aria-live="polite">
      <RefreshCw size={13} strokeWidth={1.75} aria-hidden className={clsx(fetching && "animate-spin")} />
      {fetching ? "Refreshing" : ago === null ? "–" : ago < 10 ? "Just updated" : ago < 60 ? "Updated under a minute ago" : `Updated ${Math.round(ago / 60)} min ago`}
    </span>
  );
}

const CountryChips = memo(function CountryChips({ chips, country, onPick }: {
  chips: { value: string | null; label: string; count: number }[]; country: string | null; onPick: (value: string | null) => void;
}) {
  return (
    <ScrollRow role="group" aria-label="Country" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-[7px] @[880px]:mx-0 @[880px]:px-0">
      {chips.map((opt) => (
        <button key={opt.value ?? "all"} type="button" aria-pressed={country === opt.value} onClick={() => onPick(opt.value)} data-count={opt.count}
          className={clsx("relative h-[30px] shrink-0 rounded-pill px-3 text-chip before:absolute before:inset-x-0 before:-inset-y-[7px] after:ml-1.5 after:font-normal after:content-[attr(data-count)]",
            country === opt.value ? "bg-ink text-paper after:text-paper/70" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)] after:text-ink-3")}>
          {opt.label}
        </button>
      ))}
    </ScrollRow>
  );
});

// ---------- panel: lists ----------
const MEDAL = [
  { disc: "h-8 w-8 bg-rank-1", row: "bg-rank-1-soft shadow-[inset_0_0_0_1px_var(--rank-1-line)]", count: "text-rank-1" },
  { disc: "h-7 w-7 bg-rank-2", row: "bg-rank-2-soft shadow-[inset_0_0_0_1px_var(--line)]", count: "text-ink" },
  { disc: "h-7 w-7 bg-rank-3", row: "bg-rank-3-soft shadow-[inset_0_0_0_1px_var(--line)]", count: "text-ink" },
];
const ActList = memo(function ActList({ groups, act, onFocus }: { groups: ActGroup[]; act: string | null; onFocus: (name: string | null) => void }) {
  if (!groups.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-body font-semibold text-ink">Where each act wins</h3>
      <ul className="flex flex-col gap-1.5">
        {groups.map((g, i) => {
          const m = MEDAL[i];
          const pressed = act === g.name;
          const color = g.cities[0]?.color ?? "var(--chart-8)";
          return (
            <li key={g.name} className={i >= 8 ? "[content-visibility:auto]" : undefined}>
              <button type="button" aria-pressed={pressed} onClick={() => onFocus(pressed ? null : g.name)}
                className={clsx("grid min-h-14 w-full grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-field px-2.5 py-2 text-left",
                  m ? m.row : "bg-sunken", pressed && "!shadow-[inset_0_0_0_1.5px_var(--ink)]")}>
                {m ? <span className={clsx("grid place-items-center justify-self-center rounded-pill text-chip font-bold tabular-nums text-rank-ink", m.disc)}>{i + 1}</span>
                  : <span className="justify-self-center font-mono text-chip text-rank-n">{i + 1}</span>}
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-body font-semibold text-ink">
                    <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-pill" style={{ background: color }} />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{g.name}</span>
                  </span>
                  <span className="block text-caption text-ink-2">{g.cities.slice(0, 3).map((p) => p.city).join(", ")}{g.cities.length > 3 ? ` +${g.cities.length - 3}` : ""}</span>
                  <span className="block text-caption text-ink">{actAction(g)}</span>
                </span>
                <span className={clsx("text-right text-chip font-semibold tabular-nums", m ? m.count : "text-ink")}>
                  {g.cities.length} {g.cities.length === 1 ? "city" : "cities"}
                  <span className="block text-caption font-normal text-ink-2">{formatCount(g.fans)} fans</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
});

/** Every mapped city with its action line, by fans or by how much it over-indexes against the platform. */
const CityList = memo(function CityList({ pins, k, onCity }: { pins: Pin[]; k: number; onCity: (p: Pin) => void }) {
  const [by, setBy] = useState<"fans" | "lift">("fans");
  const [all, setAll] = useState(false);
  const hasLift = pins.some((p) => shownLift(p) !== null);
  const sorted = useMemo(() => (by === "lift" && hasLift ? [...pins].sort((a, b) => (shownLift(b) ?? 0) - (shownLift(a) ?? 0) || b.fans - a.fans) : pins), [pins, by, hasLift]);
  if (pins.length < 2) return null;
  const shown = all ? sorted : sorted.slice(0, 6);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-body font-semibold text-ink">Cities</h3>
        {hasLift ? (
          <div role="group" aria-label="Sort cities" className="inline-flex rounded-pill bg-sunken p-0.5">
            {([["fans", "Fans"], ["lift", "Over-index"]] as const).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={by === v} onClick={() => setBy(v)}
                className={clsx("relative h-8 rounded-pill px-3 text-caption before:absolute before:inset-x-0 before:-inset-y-1.5", by === v ? "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)]" : "text-ink-2")}>{l}</button>
            ))}
          </div>
        ) : null}
      </div>
      <ul className="flex flex-col gap-1">
        {shown.map((p, i) => {
          const lift = shownLift(p);
          return (
            <li key={p.key} className={i >= 8 ? "[content-visibility:auto]" : undefined}>
              <button type="button" onClick={() => onCity(p)} className="grid min-h-12 w-full grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-field bg-sunken px-3 py-2 text-left">
                <span aria-hidden className="h-2.5 w-2.5 rounded-pill" style={p.split ? { background: `linear-gradient(90deg, ${p.split[0]} 50%, ${p.split[1]} 50%)` } : { background: p.color }} />
                <span className="min-w-0">
                  <span className="block text-chip text-ink">{p.city} <span className="text-caption text-ink-2">· {p.tie ? "Tied" : p.lead?.name ?? "–"}</span></span>
                  <span className="block text-caption text-ink-2">{cityAction(p, pins, k)}</span>
                </span>
                <span className="text-right text-caption tabular-nums text-ink-2">{formatCount(p.fans)} fans{lift !== null ? <span className="block text-ink">{times(lift)}</span> : null}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {sorted.length > 6 ? (
        <button type="button" onClick={() => setAll((v) => !v)} className="h-11 self-start rounded-pill px-3 text-chip text-ink underline underline-offset-4">
          {all ? "Show fewer" : `Show all ${sorted.length} cities`}
        </button>
      ) : null}
    </div>
  );
});

function SizeKey({ maxFans, k }: { maxFans: number; k: number }) {
  const values = [10, 50, 200].filter((v) => v <= maxFans * 1.2);
  return (
    <div className="flex flex-wrap items-end gap-3.5 text-caption text-ink-2">
      <span>Circle area = fans</span>
      {values.map((v) => {
        const d = Math.round(2 * pinPx(v, maxFans, k));
        return (
          <span key={v} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block rounded-pill shadow-[inset_0_0_0_1.25px_var(--ink-2)]" style={{ width: d, height: d }} />
            <span className="tabular-nums">{v}</span>
          </span>
        );
      })}
    </div>
  );
}

// ---------- panel: place cards ----------
const CloseButton = ({ onClose }: { onClose: () => void }) => (
  <button type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-pill bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]">
    <X size={18} aria-hidden />
  </button>
);

type Entry = Pick<MapEntry, "id" | "label" | "type" | "votes" | "share" | "drop_title"> & { author_handle?: string };

function CityCard({ pin, pins, k, filters, onClose, onFocusAct, onCity }: {
  pin: Pin; pins: Pin[]; k: number; filters: InsightFilters; onClose: () => void; onFocusAct: (name: string | null) => void; onCity: (p: Pin) => void;
}) {
  const at = pins.findIndex((p) => p.key === pin.key);
  const oneDrop = filters.drop !== null;
  const prev = at > 0 ? pins[at - 1] : null, next = at >= 0 && at < pins.length - 1 ? pins[at + 1] : null;
  const own = pin.src.top5;
  // an older database has no top 5 in the payload: read the city's list (dimmed while it loads)
  const fallback = useCityTop(filters, own ? null : { country_code: pin.cc, city: pin.city });
  const entries: Entry[] = own ?? fallback.data?.top?.slice(0, 5) ?? [];
  const loading = !own && (fallback.isPending || fallback.isPlaceholderData);
  const lift = shownLift(pin);
  const lead = pin.lead;
  const topId = entries[0]?.id ?? pin.src.top?.id ?? null;
  return (
    <div id="tm-place" className="flex scroll-mt-20 flex-col gap-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-title font-semibold text-ink [overflow-wrap:anywhere]">{pin.city}</h3>
          <p className="text-caption text-ink-2">{countryName(pin.cc)}{SEGMENT_LABEL[pin.seg] && SEGMENT_LABEL[pin.seg] !== countryName(pin.cc) ? ` · ${SEGMENT_LABEL[pin.seg]}` : ""}</p>
        </div>
        <CloseButton onClose={onClose} />
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {([[formatCount(pin.fans), "fans"], [formatCount(pin.votes), "votes"], [lift !== null ? times(lift) : "–", "vs platform"]] as const).map(([v, l]) => (
          <p key={l} className="rounded-field bg-sunken px-2.5 py-2">
            <span className="block text-body font-semibold tabular-nums text-ink">{v}</span>
            <span className="block text-caption text-ink-2">{l}</span>
          </p>
        ))}
      </div>
      {lift !== null ? (
        <details className="-mt-1 text-caption text-ink-2">
          <summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4">How &ldquo;vs platform&rdquo; is worked out</summary>
          <p className="pb-1">{pin.city}&apos;s share of these fans, divided by its share of all consenting fans on Drops (same cities). {times(lift)} means {pin.city} is {lift >= 1 ? "over" : "under"}-represented here by that factor. Shown for cities with 20 or more fans.</p>
        </details>
      ) : null}
      {lead ? (
        <div className="rounded-field bg-sunken p-3 shadow-[inset_0_0_0_1px_var(--line)]">
          <p className="flex items-center gap-2 text-body font-semibold text-ink">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-pill" style={{ background: pin.color }} />
            <span className="min-w-0 flex-1">{pin.tie ? `${lead.name} and ${pin.runner?.name ?? "–"}` : lead.name}</span>
            <span className="tabular-nums">{pct(lead.share)}</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-pill bg-raised"><div className="h-full rounded-pill" style={{ width: `${Math.min(100, lead.share * 100).toFixed(1)}%`, background: pin.color }} /></div>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-caption text-ink-2">
            {pin.runner ? <span>Runner-up: {pin.runner.name} · {formatCount(pin.runner.votes)} votes</span> : <span>{lead.basis === "act" ? "Leads, all its entries counted" : "Top entry"}{lead.dropTitle ? ` · ${lead.dropTitle}` : ""}</span>}
            {pin.tie ? <span className="rounded-pill bg-raised px-2 py-0.5 text-ink">Tied</span> : pin.narrow ? <span className="rounded-pill bg-raised px-2 py-0.5 text-ink">Narrow lead</span> : null}
          </p>
        </div>
      ) : null}
      <div className="rounded-field p-3 shadow-[inset_0_0_0_1.5px_var(--line-2)]">
        <p className="text-micro uppercase text-ink-2">Decision this supports</p>
        <p className="mt-1 text-body text-ink">{cityAction(pin, pins, k)}</p>
      </div>
      <ol aria-label={`Top entries in ${pin.city}`} aria-busy={loading || undefined} className={clsx("flex flex-col gap-1", loading && "opacity-50")}>
        {entries.map((e, i) => (
          <li key={e.id}>
            <Link href={`/e/${e.id}`} className="grid min-h-12 grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-field bg-sunken px-2.5 py-1.5">
              <span className="text-center font-mono text-chip text-rank-n">{i + 1}</span>
              <span className="min-w-0">
                <span className="block text-chip text-ink [overflow-wrap:anywhere]">{actName(e.label, e.type)}</span>
                <span className="block text-caption text-ink-2 [overflow-wrap:anywhere]">{[e.author_handle ? `@${e.author_handle}` : null, oneDrop ? null : e.drop_title].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="text-right text-chip tabular-nums text-ink">{pct(e.votes, pin.votes)}<span className="block text-caption text-ink-3">{formatCount(e.votes)} votes</span></span>
            </Link>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {lead && !pin.tie ? (
          <button type="button" onClick={() => onFocusAct(lead.name)} className="h-11 rounded-pill bg-sunken px-4 text-chip text-ink shadow-[inset_0_0_0_1px_var(--line-2)]">
            Show where {lead.name.length > 18 ? `${lead.name.slice(0, 17)}…` : lead.name} wins
          </button>
        ) : null}
        {topId ? <Link href={`/e/${topId}`} className="inline-flex h-11 items-center rounded-pill bg-ink px-4 text-chip text-paper">Open top entry</Link> : null}
      </div>
      {pins.length > 1 ? (
        <nav aria-label={`City ${at + 1} of ${pins.length}, by fans`} className="grid grid-cols-2 gap-2 text-chip">
          <button type="button" disabled={!prev} onClick={() => prev && onCity(prev)} aria-label={prev ? `Previous: ${prev.city}` : "No bigger city"}
            className="inline-flex min-h-11 min-w-0 items-center gap-1 justify-self-start rounded-pill px-2 text-left text-ink disabled:invisible">
            <ChevronLeft size={16} aria-hidden className="shrink-0" /><span className="[overflow-wrap:anywhere]">{prev?.city}</span>
          </button>
          <button type="button" disabled={!next} onClick={() => next && onCity(next)} aria-label={next ? `Next: ${next.city}` : "No smaller city"}
            className="inline-flex min-h-11 min-w-0 items-center gap-1 justify-self-end rounded-pill px-2 text-right text-ink disabled:invisible">
            <span className="[overflow-wrap:anywhere]">{next?.city}</span><ChevronRight size={16} aria-hidden className="shrink-0" />
          </button>
        </nav>
      ) : null}
    </div>
  );
}

function CountryCard({ cc, pins, k, onClose, onCity }: { cc: string; pins: Pin[]; k: number; onClose: () => void; onCity: (p: Pin) => void }) {
  const name = countryName(cc);
  const fans = pins.reduce((s, p) => s + p.fans, 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-title font-semibold text-ink">{name}</h3>
          <p className="text-caption text-ink-2">{pins.length} {pins.length === 1 ? "city" : "cities"} · {formatCount(fans)} fans</p>
        </div>
        <CloseButton onClose={onClose} />
      </div>
      <div className="rounded-field p-3 shadow-[inset_0_0_0_1.5px_var(--line-2)]">
        <p className="text-micro uppercase text-ink-2">Decision this supports</p>
        <p className="mt-1 text-body text-ink">{regionPlan(name, pins, k)}</p>
      </div>
      {pins.length ? (
        <ul className="flex flex-col gap-1">
          {pins.map((p) => (
            <li key={p.key}>
              <button type="button" onClick={() => onCity(p)} className="grid min-h-12 w-full grid-cols-[12px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-field bg-sunken px-3 py-1.5 text-left">
                <span aria-hidden className="h-2.5 w-2.5 rounded-pill" style={{ background: p.color }} />
                <span className="min-w-0"><span className="block text-chip text-ink">{p.city}</span><span className="block text-caption text-ink-2 [overflow-wrap:anywhere]">{p.tie ? "Tied" : p.lead?.name ?? "–"}</span></span>
                <span className="text-caption tabular-nums text-ink-2">{formatCount(p.fans)} fans</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
