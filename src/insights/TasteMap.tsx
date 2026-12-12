"use client";

import clsx from "clsx";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { memo, useCallback, useMemo, useState, type ReactNode } from "react";
import { formatCount } from "@/components/ui/Bits";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { useNow } from "@/lib/useNow";
import { cityTopOptions, useCityTop, useTasteMap, type InsightFilters, type MapCity } from "@/insights/api";
import { CATEGORY_LABEL, CATEGORY_VAR, SEGMENT_LABEL, countryName, pct } from "@/insights/format";

/**
 * The taste map (R127): every city with at least k consenting voters as a dot sized by votes and
 * coloured by what it votes on most, on a hairline lat/lng grid (no map library, no tiles).
 * Re-reads every 60 s while live. Tap a dot for the city's top entries.
 */

type ViewKey = "home" | "europe" | "world";
type View = { label: string; lng: [number, number]; lat: [number, number]; grid: number; rMax: number };
const VIEWS: Record<ViewKey, View> = {
  home: { label: "RO + MD", lng: [20.0, 30.6], lat: [43.3, 48.7], grid: 1, rMax: 20 },
  europe: { label: "Europe", lng: [-11, 42], lat: [34, 61], grid: 5, rMax: 16 },
  world: { label: "World", lng: [-128, 160], lat: [-44, 66], grid: 30, rMax: 12 },
};
const W = 350;

function frame(v: View) {
  const mid = ((v.lat[0] + v.lat[1]) / 2) * (Math.PI / 180);
  const k = Math.cos(mid);
  const sx = W / ((v.lng[1] - v.lng[0]) * k);
  const H = Math.round((v.lat[1] - v.lat[0]) * sx);
  return {
    H,
    x: (lng: number) => (lng - v.lng[0]) * k * sx,
    y: (lat: number) => (v.lat[1] - lat) * sx,
    inside: (lng: number, lat: number) => lng >= v.lng[0] && lng <= v.lng[1] && lat >= v.lat[0] && lat <= v.lat[1],
  };
}

// Approximate outlines (hairline backdrop only, simplified by hand): Romania and Moldova.
const ROMANIA: [number, number][] = [
  [22.89, 47.95], [23.5, 47.98], [24.0, 47.95], [24.6, 47.95], [25.1, 47.75], [25.9, 47.97], [26.62, 48.26],
  [27.2, 47.83], [27.6, 47.4], [28.1, 46.95], [28.2, 46.5], [28.1, 46.0], [28.2, 45.47], [28.7, 45.3], [29.4, 45.45],
  [29.66, 45.16], [29.6, 44.85], [29.0, 44.7], [28.8, 44.3], [28.58, 43.74], [27.9, 43.98], [27.3, 44.13], [26.1, 43.98],
  [25.3, 43.65], [24.9, 43.7], [24.2, 43.68], [23.4, 43.85], [22.9, 43.83], [22.6, 44.2], [22.68, 44.55], [22.0, 44.6],
  [21.4, 44.78], [21.35, 45.0], [20.8, 45.4], [20.27, 46.12], [21.0, 46.25], [21.2, 46.4], [21.6, 46.9], [21.9, 47.4],
  [22.2, 47.75],
];
const MOLDOVA: [number, number][] = [
  [26.62, 48.26], [27.6, 48.49], [28.4, 48.15], [29.1, 47.95], [29.2, 47.5], [29.6, 47.3], [30.1, 46.85], [29.95, 46.5],
  [30.13, 46.4], [29.65, 46.0], [28.95, 46.0], [28.97, 45.6], [28.2, 45.47], [28.1, 46.0], [28.2, 46.5], [28.1, 46.95],
  [27.6, 47.4], [27.2, 47.83],
];
const REGIONS: Record<ViewKey, { label: string; lng: number; lat: number }[]> = {
  home: [{ label: "Romania", lng: 24.2, lat: 45.9 }, { label: "Moldova", lng: 28.9, lat: 47.95 }],
  europe: [{ label: "Europe", lng: 4, lat: 57.5 }],
  world: [
    { label: "Europe", lng: 12, lat: 60 }, { label: "Americas", lng: -95, lat: 52 }, { label: "Asia", lng: 105, lat: 50 },
    { label: "Africa", lng: 18, lat: 4 }, { label: "Oceania", lng: 140, lat: -20 },
  ],
};

const SEGMENT_FILTERS = [
  { value: null, label: "All" },
  { value: "RO", label: "Romania" },
  { value: "MD", label: "Moldova" },
  { value: "diaspora", label: "Diaspora" },
  { value: "global", label: "Global" },
] as const;

function bestView(cities: MapCity[]): ViewKey {
  const total = cities.reduce((s, c) => s + c.votes, 0);
  if (total === 0) return "home";
  for (const key of ["home", "europe"] as const) {
    const f = FRAMES[key];
    const inView = cities.filter((c) => c.lng !== null && c.lat !== null && f.inside(c.lng, c.lat)).reduce((s, c) => s + c.votes, 0);
    if (inView / total >= (key === "home" ? 0.55 : 0.7)) return key;
  }
  return "world";
}

const FRAMES: Record<ViewKey, ReturnType<typeof frame>> = { home: frame(VIEWS.home), europe: frame(VIEWS.europe), world: frame(VIEWS.world) };
const EMPTY: MapCity[] = [];
const keyOf = (c: MapCity) => `${c.country_code}|${c.city}`;
const inFilter = (c: MapCity, country: string) => c.country_code === country || c.segment === country;

/**
 * Props are stable (memoised filters, a callback that only writes the URL), so the screen around it
 * never re-renders the map. A chip filters the one payload in memory: no request, no router.
 */
export const TasteMap = memo(function TasteMap({ filters, initialCountry, live, onCountry }: {
  filters: InsightFilters; initialCountry: string | null; live: boolean; onCountry: (country: string | null) => void;
}) {
  const [country, setCountry] = useState(initialCountry);
  const [picked, setPicked] = useState<ViewKey | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const map = useTasteMap(filters, live);
  const all = map.data?.cities ?? EMPTY;
  const cities = useMemo(() => (country ? all.filter((c) => inFilter(c, country)) : all), [all, country]);
  const autoView = useMemo(() => bestView(cities), [cities]);
  const viewKey = picked ?? autoView;
  const f = FRAMES[viewKey];
  const { shown, outside, outsideVotes, maxVotes, categories } = useMemo(() => {
    const inside = cities.filter((c) => c.lat !== null && c.lng !== null && f.inside(c.lng, c.lat));
    const rest = cities.filter((c) => !inside.includes(c));
    return {
      shown: inside, outside: rest, outsideVotes: rest.reduce((s, c) => s + c.votes, 0),
      maxVotes: Math.max(1, ...cities.map((c) => c.votes)),
      categories: [...new Set(inside.map((c) => c.category).filter((c): c is string => !!c))],
    };
  }, [cities, f]);
  const selected = useMemo(
    () => cities.find((c) => keyOf(c) === selectedKey) ?? shown[0] ?? cities[0] ?? null,
    [cities, selectedKey, shown],
  );
  const selKey = selected ? keyOf(selected) : null;
  const countries = useMemo(
    () => (map.data?.countries ?? []).filter((c) => c.country_code !== "RO" && c.country_code !== "MD").slice(0, 8),
    [map.data],
  );
  const chips = useMemo(() => [
    ...SEGMENT_FILTERS.map((s) => ({ value: s.value as string | null, label: s.label })),
    ...countries.map((c) => ({ value: c.country_code as string | null, label: countryName(c.country_code) })),
  ], [countries]);

  const pickCountry = useCallback((value: string | null) => {
    setCountry(value);
    setPicked(null);
    setSelectedKey(null);
    onCountry(value);
  }, [onCountry]);

  return (
    <section data-testid="taste-map" aria-label="Taste map" className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1 [contain:layout_paint] lg:col-start-2 lg:row-span-2">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-micro uppercase text-ink-2">Taste map</p>
          <h2 className="font-display text-title">Where the votes come from</h2>
        </div>
        <UpdatedAgo at={map.dataUpdatedAt} fetching={map.isFetching} />
      </header>

      <CountryChips chips={chips} country={country} onPick={pickCountry} />

      <div role="tablist" aria-label="Map view" className="flex rounded-pill bg-sunken p-1">
        {(Object.keys(VIEWS) as ViewKey[]).map((key) => (
          <button key={key} type="button" role="tab" aria-selected={viewKey === key} onClick={() => setPicked(key)}
            className={clsx("h-8 flex-1 rounded-pill text-chip", viewKey === key ? "bg-raised text-ink" : "text-ink-2")}>
            {VIEWS[key].label}
          </button>
        ))}
      </div>

      {map.isLoading ? <Skeleton className="h-60 rounded-field" /> : map.isError ? (
        <ErrorState error={map.error} onRetry={() => void map.refetch()} />
      ) : cities.length === 0 ? (
        <p className="slot px-4 py-8 text-center text-body text-ink-2">
          No city has {map.data?.k ?? 10} or more consenting voters here yet, so nothing is shown.
        </p>
      ) : (
        <>
          <MapSvg viewKey={viewKey} shown={shown} maxVotes={maxVotes} selKey={selKey} filters={filters} onSelect={setSelectedKey} />

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-2">
            {categories.map((c) => (
              <span key={c} className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-pill" style={{ background: CATEGORY_VAR[c] }} />{CATEGORY_LABEL[c] ?? c}</span>
            ))}
            <span>· dot size = votes</span>
          </div>

          {outside.length > 0 ? (
            <button type="button" onClick={() => setPicked("world")} className="self-start text-chip text-ink-2 underline underline-offset-4">
              + {formatCount(outsideVotes)} votes from {outside.length} {outside.length === 1 ? "city" : "cities"} outside this view
            </button>
          ) : null}
          {country === null && map.data && map.data.other.cities > 0 ? (
            <p className="text-caption text-ink-2">
              Other: {formatCount(map.data.other.votes)} votes from {map.data.other.cities} smaller {map.data.other.cities === 1 ? "city" : "cities"} (under {map.data.k} voters each, not shown).
            </p>
          ) : null}

          {selected ? <CityPanel filters={filters} city={selected} /> : null}
        </>
      )}
      <p className="text-caption text-ink-2">
        Only fans who agreed to anonymous insights are counted; a city appears once {map.data?.k ?? 10} of them have voted.{live ? " Refreshes every 60 s." : ""}
      </p>
    </section>
  );
});

/** The only part of the map that reads the clock: one text node, every 10 s. */
function UpdatedAgo({ at, fetching }: { at: number; fetching: boolean }) {
  const now = useNow(10_000);
  const ago = at && now !== null ? Math.max(0, Math.round((now - at) / 1000)) : null;
  return (
    <span className="mt-1 inline-flex shrink-0 items-center gap-1 text-caption text-ink-2" aria-live="polite">
      <RefreshCw size={13} strokeWidth={1.75} aria-hidden className={clsx(fetching && "animate-spin")} />
      {fetching ? "Refreshing" : ago === null ? "–" : ago < 10 ? "Just updated" : ago < 60 ? "Updated under a minute ago" : `Updated ${Math.round(ago / 60)} min ago`}
    </span>
  );
}

const CountryChips = memo(function CountryChips({ chips, country, onPick }: {
  chips: { value: string | null; label: string }[]; country: string | null; onPick: (value: string | null) => void;
}) {
  return (
    <ScrollRow role="group" aria-label="Country" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {chips.map((opt) => (
        <button key={opt.value ?? "all"} type="button" aria-pressed={country === opt.value} onClick={() => onPick(opt.value)}
          className={clsx("h-[30px] shrink-0 rounded-pill px-3 text-chip", country === opt.value ? "bg-ink text-paper" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>
          {opt.label}
        </button>
      ))}
    </ScrollRow>
  );
});

// Static per view: grid lines, country outlines and region names, built once.
const backdrops = new Map<ViewKey, ReactNode>();
function backdrop(viewKey: ViewKey): ReactNode {
  const hit = backdrops.get(viewKey);
  if (hit) return hit;
  const view = VIEWS[viewKey];
  const f = FRAMES[viewKey];
  const ticks = (lo: number, hi: number) => Array.from({ length: Math.floor((hi - lo) / view.grid) + 1 }, (_, i) => Math.ceil(lo / view.grid) * view.grid + i * view.grid).filter((g) => g <= hi);
  const grid = [
    ...ticks(view.lng[0], view.lng[1]).map((g) => `M${f.x(g).toFixed(1)} 0V${f.H}`),
    ...ticks(view.lat[0], view.lat[1]).map((g) => `M0 ${f.y(g).toFixed(1)}H${W}`),
  ].join("");
  const node = (
    <g aria-hidden>
      <path d={grid} stroke="var(--line)" strokeWidth={0.75} fill="none" />
      {viewKey !== "world" ? [ROMANIA, MOLDOVA].map((shape, i) => (
        <polygon key={i} points={shape.map(([lng, lat]) => `${f.x(lng).toFixed(1)},${f.y(lat).toFixed(1)}`).join(" ")}
          fill="var(--sunken)" stroke="var(--seq-4)" strokeWidth={0.9} strokeLinejoin="round" />
      )) : null}
      {REGIONS[viewKey].map((r) => (
        <text key={r.label} x={f.x(r.lng)} y={f.y(r.lat)} textAnchor="middle" fill="var(--ink-3)" fontFamily="var(--font-big-shoulders)"
          fontWeight={900} fontSize={viewKey === "home" ? 22 : 16} letterSpacing="0.12em">{r.label.toUpperCase()}</text>
      ))}
    </g>
  );
  backdrops.set(viewKey, node);
  return node;
}

const MapSvg = memo(function MapSvg({ viewKey, shown, maxVotes, selKey, filters, onSelect }: {
  viewKey: ViewKey; shown: MapCity[]; maxVotes: number; selKey: string | null; filters: InsightFilters; onSelect: (key: string) => void;
}) {
  const queryClient = useQueryClient();
  const view = VIEWS[viewKey];
  const f = FRAMES[viewKey];
  const { dots, labels } = useMemo(() => {
    const radius = (votes: number) => 3 + (view.rMax - 3) * Math.sqrt(votes / maxVotes);
    const at = (c: MapCity) => ({ x: f.x(c.lng as number), y: f.y(c.lat as number), r: radius(c.votes) });
    return {
      dots: [...shown].sort((a, b) => b.votes - a.votes).map((c) => ({ c, key: keyOf(c), ...at(c) })),
      labels: placeLabels(shown, selKey, at),
    };
  }, [shown, maxVotes, selKey, view, f]);
  // Warm the city's top list while the pointer is on its way to it.
  const warm = (c: MapCity) => void queryClient.prefetchQuery(cityTopOptions(filters, { city: c.city, country_code: c.country_code }));
  return (
    <svg viewBox={`0 0 ${W} ${f.H}`} className="h-auto w-full rounded-field bg-paper" role="img"
      aria-label={`${view.label}: ${shown.length} cities with votes. Largest ${shown[0] ? `${shown[0].city}, ${formatCount(shown[0].votes)} votes` : "none"}.`}>
      {backdrop(viewKey)}
      {dots.map(({ c, key, x, y, r }) => {
        const on = key === selKey;
        return (
          <g key={key} role="button" tabIndex={0} aria-label={`${c.city}, ${formatCount(c.votes)} votes`} aria-pressed={on}
            onClick={() => onSelect(key)} onPointerEnter={() => warm(c)} onFocus={() => warm(c)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(key); } }}
            className="cursor-pointer outline-none">
            <circle cx={x} cy={y} r={Math.max(r, 11)} fill="transparent" />
            <circle cx={x} cy={y} r={r} fill={CATEGORY_VAR[c.category ?? "brand"]} fillOpacity={0.82}
              stroke={on ? "var(--ink)" : "var(--paper)"} strokeWidth={on ? 2 : 1} />
          </g>
        );
      })}
      {labels.map((l) => (
        <text key={`l${l.key}`} x={l.x} y={l.y} textAnchor={l.anchor} fill="var(--ink)" fontSize={11.5} fontWeight={600} fontFamily="var(--font-inter)"
          stroke="var(--paper)" strokeWidth={3} paintOrder="stroke" pointerEvents="none">{l.text}</text>
      ))}
    </svg>
  );
});

const CityPanel = memo(function CityPanel({ filters, city }: { filters: InsightFilters; city: MapCity }) {
  const top = useCityTop(filters, { city: city.city, country_code: city.country_code });
  return (
    <div className="flex flex-col gap-2 rounded-field bg-sunken p-3" aria-live="polite" aria-busy={top.isPlaceholderData}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-heading">{city.city}</h3>
        <span className="text-caption text-ink-2">{countryName(city.country_code)}{city.segment === "RO" || city.segment === "MD" ? "" : ` · ${SEGMENT_LABEL[city.segment]}`}</span>
      </div>
      <p className="text-caption text-ink-2">
        <span className="nums font-mono text-mono text-ink">{formatCount(city.votes)}</span> votes from <span className="nums font-mono text-mono text-ink">{formatCount(city.voters)}</span> fans
        {city.category ? ` · mostly ${CATEGORY_LABEL[city.category]?.toLowerCase() ?? city.category} Drops` : ""}
      </p>
      {top.isLoading ? <Skeleton className="h-24 rounded-field" /> : top.isError ? (
        <ErrorState error={top.error} onRetry={() => void top.refetch()} />
      ) : top.data?.hidden ? (
        <p className="text-body text-ink-2">Fewer than {top.data.k} fans here under this filter, so the details stay hidden.</p>
      ) : (
        <ol className={clsx("flex flex-col gap-1.5 transition-opacity", top.isPlaceholderData && "opacity-50")}>
          {(top.data?.top ?? []).map((e, i) => (
            <li key={e.id}>
              <Link href={`/e/${e.id}`} className="flex min-h-11 items-center gap-3 rounded-field bg-surface px-3 py-2 shadow-1">
                <span className="nums w-5 shrink-0 font-mono text-mono text-ink-2">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label">{e.label}</span>
                  <span className="block truncate text-caption text-ink-2">@{e.author_handle} · {e.owner_name}: {e.drop_title}</span>
                </span>
                <span className="nums shrink-0 text-right font-mono text-mono">{pct(e.share)}<span className="block text-micro uppercase text-ink-2">of city</span></span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
});

/**
 * Greedy label placement: biggest cities first (the selected one always), right of the dot, else
 * left, skipped when it would overlap a label already placed. Widths are estimated (Inter 11.5 px).
 */
function placeLabels(cities: MapCity[], selKey: string | null, at: (c: MapCity) => { x: number; y: number; r: number }) {
  const order = [...cities].sort((a, b) => (keyOf(b) === selKey ? 1 : 0) - (keyOf(a) === selKey ? 1 : 0) || b.votes - a.votes);
  // Every dot is an obstacle too, so a label never sits on another city's dot.
  const boxes: { x0: number; x1: number; y0: number; y1: number; key?: string }[] = cities.map((c) => {
    const p = at(c);
    return { x0: p.x - p.r, x1: p.x + p.r, y0: p.y - p.r, y1: p.y + p.r, key: keyOf(c) };
  });
  const out: { key: string; text: string; x: number; y: number; anchor: "start" | "end" | "middle" }[] = [];
  for (const c of order) {
    if (out.length >= 11) break;
    const p = at(c);
    const w = c.city.length * 6.4 + 4;
    const y0 = p.y - 7;
    const y1 = p.y + 7;
    const spots = [
      { x0: p.x + p.r + 2, y0, anchor: "start" as const },
      { x0: p.x - p.r - 2 - w, y0, anchor: "end" as const },
      { x0: p.x - w / 2, y0: p.y - p.r - 16, anchor: "middle" as const },
      { x0: p.x - w / 2, y0: p.y + p.r + 2, anchor: "middle" as const },
    ];
    for (const s of spots) {
      const x1 = s.x0 + w;
      const sy1 = s.y0 + (y1 - y0);
      if (s.x0 < 0 || x1 > W || s.y0 < 0) continue;
      if (boxes.some((b) => b.key !== keyOf(c) && s.x0 < b.x1 && x1 > b.x0 && s.y0 < b.y1 && sy1 > b.y0)) continue;
      boxes.push({ x0: s.x0, x1, y0: s.y0, y1: sy1 });
      const tx = s.anchor === "start" ? s.x0 + 1 : s.anchor === "end" ? x1 - 1 : s.x0 + w / 2;
      out.push({ key: keyOf(c), text: c.city, x: tx, y: s.y0 + 11, anchor: s.anchor });
      break;
    }
  }
  return out;
}
