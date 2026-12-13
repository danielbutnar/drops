"use client";

/**
 * The booking desk's act pieces: the act card with its fit signals for the slot, the open detail
 * of the act you picked, and two acts side by side. Facts are the owner's (tags, home, set, pitch);
 * numbers are Drops' own (fan votes, picks, fan cities, overlap with the festival's fans). Where a
 * number isn't ours or isn't there yet, the card says so instead of guessing.
 */
import clsx from "clsx";
import { Check, Columns2, X } from "lucide-react";
import { avatarPhotoUrl } from "@/components/ui/avatarArt";
import { Avatar } from "@/components/ui/Bits";
import { actKind, slotFit, type LineupConfig } from "./model";
import { pct, type ActSignal } from "./signals";

const fmt = (n: number) => n.toLocaleString("en");

/** The act's picture: an image already in the app (the owner's pick, else the act's own account photo). */
export function ActImage({ act, size = 56 }: { act: ActSignal; size?: number }) {
  const photo = avatarPhotoUrl({ photo: act.candidate?.image ?? (act.account?.avatar?.photo as string | undefined) });
  if (photo) {
    return <span aria-hidden data-act-image="photo" className="shrink-0 rounded-field bg-sunken bg-cover bg-center shadow-[inset_0_0_0_1px_var(--line)]" style={{ width: size, height: size, backgroundImage: `url("${photo}")` }} />;
  }
  return <Avatar name={act.account?.display_name ?? act.name} avatar={act.account?.avatar ?? { mark: true, palette: ["#1F5C58", "#2B736C"] }} kind={act.account?.kind ?? "artist"} size={size} />;
}

/** Place 1–3 wear the podium metals (PALETTE_FINAL §4); 4+ is a stone numeral. */
function RankMark({ rank }: { rank: number | null }) {
  if (rank === null) return null;
  const disc = ["bg-rank-1", "bg-rank-2", "bg-rank-3"][rank - 1];
  return disc
    ? <span title={`#${rank} by fan votes`} className={clsx("nums inline-flex size-6 shrink-0 items-center justify-center rounded-pill font-display text-[0.9375rem] leading-none text-rank-ink", disc)}>{rank}</span>
    : <span title={`#${rank} by fan votes`} className="nums inline-flex h-6 shrink-0 items-center font-mono text-[0.8125rem] text-rank-n">#{rank}</span>;
}

/** One signal tile: an uppercase label, a big tabular number, and where it comes from. */
function Tile({ label, value, sub, testId, muted = false }: { label: string; value: string; sub: string; testId?: string; muted?: boolean }) {
  return (
    <div data-testid={testId} className="flex min-w-0 flex-col gap-0.5 rounded-tag bg-sunken px-2.5 py-2 shadow-[inset_0_0_0_1px_var(--line)]">
      <span className="break-words text-[0.625rem] font-bold uppercase leading-3 tracking-[0.09em] text-ink-2">{label}</span>
      <span className={clsx("nums font-display text-[1.375rem] leading-6", muted ? "text-ink-3" : "text-ink")}>{value}</span>
      <span className="break-words text-[0.6875rem] leading-[0.875rem] text-ink-2">{sub}</span>
    </div>
  );
}

export function signalTiles(act: ActSignal, config: LineupConfig, loading: boolean) {
  const fit = slotFit(config, act.candidate);
  const overlapShare = act.fans !== null && act.overlap !== null && act.fans > 0 ? act.overlap / act.fans : null;
  return [
    // Fans first: different people (each fan has 3 votes), shown from 10 up; votes and share underneath.
    { key: "votes", label: "Fans", value: loading ? "…" : act.picks === 0 ? "0" : act.voters !== null ? fmt(act.voters) : act.votes > 0 ? "<10" : "0",
      sub: loading ? "Counting" : act.picks === 0 ? "Not picked yet" : `${fmt(act.votes)} vote${act.votes === 1 ? "" : "s"} · ${pct(act.share)}`, muted: !loading && act.picks === 0 },
    ...(fit.of > 0 ? [{ key: "fit", label: "Slot fit", value: `${fit.met.length}/${fit.of}`, sub: fit.met.length ? fit.met.join(", ") : "No slot tags", muted: fit.met.length === 0 }] : []),
    { key: "overlap", label: "Overlap", value: loading ? "…" : overlapShare === null ? "—" : pct(overlapShare), sub: loading ? "Counting" : overlapShare === null ? "No data yet" : `${fmt(act.overlap ?? 0)} of ${fmt(act.fans ?? 0)} fans`, muted: overlapShare === null },
  ];
}

export function ActCard({ act, config, picked, comparing, loading, onPick, onCompare }: {
  act: ActSignal; config: LineupConfig; picked: boolean; comparing: boolean; loading: boolean;
  onPick: () => void; onCompare: () => void;
}) {
  const c = act.candidate;
  const facts = [c?.set, c?.home].filter(Boolean).join(" · ");
  const tiles = signalTiles(act, config, loading);
  return (
    <div data-testid="lineup-act" data-act={act.name} data-picked={picked || undefined}
      className={clsx("flex flex-col gap-3 rounded-card p-3 transition-[background-color,box-shadow] duration-[180ms]",
        picked ? "bg-raised shadow-[inset_0_0_0_1.5px_var(--focus)]" : "bg-surface shadow-[inset_0_0_0_1px_var(--line)]")}>
      <div className="flex items-start gap-3">
        <button type="button" role="radio" aria-checked={picked} data-testid="lineup-candidate" onClick={onPick}
          className="flex min-w-0 flex-1 items-start gap-3 text-left">
          <ActImage act={act} />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 truncate font-sans text-[1.0625rem] font-semibold leading-6">{act.name}</span>
              <RankMark rank={loading ? null : act.rank} />
            </span>
            <span data-testid="lineup-act-kind" className="text-caption text-ink-2">{actKind(c)}</span>
            {facts ? <span className="font-mono text-mono uppercase text-ink-2">{facts}</span> : null}
            {c?.pitch ? <span className="break-words text-[0.8125rem] leading-[1.125rem] text-ink-2">{c.pitch}</span> : null}
          </span>
        </button>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span aria-hidden className={clsx("flex size-7 items-center justify-center rounded-pill", picked ? "bg-volt-12 text-ink shadow-[inset_0_0_0_1.5px_var(--focus)]" : "shadow-[inset_0_0_0_1.5px_var(--line-2)]")}>
            {picked ? <Check size={16} strokeWidth={3} /> : null}
          </span>
          <button type="button" aria-pressed={comparing} aria-label={comparing ? `Remove ${act.name} from compare` : `Compare ${act.name}`} data-testid="lineup-compare-toggle" onClick={onCompare}
            className={clsx("-mr-1.5 flex h-11 items-center gap-1 rounded-pill px-1.5 text-[0.6875rem] font-bold uppercase tracking-[0.06em]", comparing ? "text-ink" : "text-ink-2 hover:text-ink")}>
            <Columns2 size={15} aria-hidden /> {comparing ? "On" : "Vs"}
          </button>
        </div>
      </div>
      <div className={clsx("grid gap-1.5", tiles.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {tiles.map((t) => <Tile key={t.key} testId={`lineup-signal-${t.key}`} label={t.label} value={t.value} sub={t.sub} muted={t.muted} />)}
      </div>
    </div>
  );
}

/** Where the fans who voted for this act's picks are: sorted bars of share, top 3 plus the rest. */
export function CityBars({ act }: { act: ActSignal }) {
  if (act.cities === null) return <p className="text-caption text-ink-2">Fan cities show on demo Drops and to the Drop&rsquo;s owner.</p>;
  const total = act.geoVoters ?? 0;
  if (act.cities.length === 0 || total === 0) return <p className="text-caption text-ink-2">Not enough data yet: a city shows from 10 voters who share it.</p>;
  const top = act.cities.slice(0, 3);
  const rest = total - top.reduce((s, c) => s + c.n, 0);
  return (
    <ul className="flex flex-col gap-1.5" aria-label={`Where ${act.name}'s voters are`}>
      {[...top.map((c) => ({ label: c.city, n: c.n })), ...(rest > 0 ? [{ label: "Elsewhere", n: rest }] : [])].map((row) => (
        <li key={row.label} className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_2.75rem] items-center gap-2.5 text-[0.8125rem] leading-5">
          <span className={clsx("truncate", row.label === "Elsewhere" ? "text-ink-2" : "text-ink")} title={row.label}>{row.label}</span>
          <span aria-hidden className="h-1.5 overflow-hidden rounded-pill bg-sunken">
            <span className={clsx("block h-full rounded-pill", row.label === "Elsewhere" ? "bg-ink-3" : "bg-ink")} style={{ width: `${Math.max(3, (row.n / total) * 100)}%` }} />
          </span>
          <span className="nums text-right font-mono text-mono text-ink-2">{pct(row.n / total)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The picked act, opened: owner tags against the slot, fan cities, the festival overlap, sources. */
export function ActDetail({ act, config, festival, demo }: { act: ActSignal; config: LineupConfig; festival: string; demo: boolean }) {
  const c = act.candidate;
  const fit = slotFit(config, c);
  const met = new Set(fit.met.map((t) => t.toLowerCase()));
  const fresh = act.fans !== null && act.overlap !== null ? act.fans - act.overlap : null;
  return (
    <section data-testid="lineup-act-detail" aria-label={`${act.name}, in detail`} className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
      {c?.tags.length || c?.set ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-micro uppercase text-ink-2">Owner&rsquo;s tags{config.wants.length ? ` · the slot wants ${config.wants.join(", ")}` : ""}</span>
          <ul className="flex flex-wrap gap-1.5">
            {[...(c?.set ? [c.set] : []), ...(c?.tags ?? [])].map((t) => {
              const on = met.has(t.toLowerCase());
              return (
                <li key={t} className={clsx("inline-flex h-7 items-center gap-1 rounded-pill px-2.5 text-[0.75rem] font-semibold", on ? "bg-ok-soft text-ok" : "bg-sunken text-ink-2 shadow-[inset_0_0_0_1px_var(--line)]")}>
                  {on ? <Check size={12} strokeWidth={3} aria-label="matches the slot" /> : null}{t}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <span className="text-micro uppercase text-ink-2">Where {act.name}&rsquo;s voters are</span>
        <CityBars act={act} />
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-micro uppercase text-ink-2">Audience overlap with {festival}</span>
        {act.fans === null || act.overlap === null ? (
          <p className="text-caption text-ink-2">No data yet: the act needs 10 fans active on its own Drops.</p>
        ) : (
          <p className="nums text-[0.875rem] leading-5">
            <b className="font-semibold">{fmt(act.overlap)}</b> of the {fmt(act.fans)} fans on {act.name}&rsquo;s Drops already take part in {festival}&rsquo;s.
            {fresh !== null && fresh > 0 ? <> <b className="font-semibold">{fmt(fresh)}</b> would be new to the festival.</> : null}
          </p>
        )}
      </div>
      <p className="border-t border-line pt-2.5 text-[0.6875rem] leading-4 text-ink-3">
        {demo ? <><b className="font-semibold text-ink-2">Demo data and demo notes.</b> Tags, set and pitch were written by Drops for this concept, not by the acts or {festival}.</> : <>Tags, home and pitch are {festival}&rsquo;s.</>} Numbers are Drops activity only: votes on fans&rsquo; picks, consenting voters&rsquo; cities (10+ per city) and people active on both sides&rsquo; Drops. No streaming or chart data.
      </p>
    </section>
  );
}

type Row = { label: string; a: string; b: string; better?: "a" | "b" | null };

function better(a: number | null, b: number | null): "a" | "b" | null {
  if (a === null || b === null || a === b) return null;
  return a > b ? "a" : "b";
}

/** Two acts side by side: one shared label column, identical rows, the better value in bold. */
export function ComparePanel({ acts, config, festival, picked, onPick, onClose }: {
  acts: [ActSignal, ActSignal]; config: LineupConfig; festival: string; picked: string; onPick: (name: string) => void; onClose: () => void;
}) {
  const [a, b] = acts;
  const fa = slotFit(config, a.candidate);
  const fb = slotFit(config, b.candidate);
  const share = (x: ActSignal) => (x.fans !== null && x.overlap !== null && x.fans > 0 ? x.overlap / x.fans : null);
  const top = (x: ActSignal) => (x.cities && x.cities[0] && x.geoVoters ? `${x.cities[0].city} ${pct(x.cities[0].n / x.geoVoters)}` : x.cities === null ? "Festival only" : "Not enough data");
  const rows: Row[] = [
    { label: "Set", a: a.candidate?.set ?? "—", b: b.candidate?.set ?? "—" },
    { label: "Home", a: a.candidate?.home ?? "—", b: b.candidate?.home ?? "—" },
    ...(config.wants.length ? [{ label: "Slot fit", a: `${fa.met.length}/${fa.of}`, b: `${fb.met.length}/${fb.of}`, better: better(fa.met.length, fb.met.length) }] : []),
    { label: "Fans", a: a.voters !== null ? fmt(a.voters) : a.votes > 0 ? "<10" : "0", b: b.voters !== null ? fmt(b.voters) : b.votes > 0 ? "<10" : "0", better: better(a.voters ?? (a.votes > 0 ? 1 : 0), b.voters ?? (b.votes > 0 ? 1 : 0)) },
    { label: "Votes", a: `${fmt(a.votes)} · ${pct(a.share)}`, b: `${fmt(b.votes)} · ${pct(b.share)}`, better: better(a.votes, b.votes) },
    { label: "Top fan city", a: top(a), b: top(b) },
    { label: "Overlap", a: share(a) === null ? "No data yet" : pct(share(a) ?? 0), b: share(b) === null ? "No data yet" : pct(share(b) ?? 0), better: better(share(a), share(b)) },
    { label: "New to festival", a: a.fans === null || a.overlap === null ? "—" : fmt(a.fans - a.overlap), b: b.fans === null || b.overlap === null ? "—" : fmt(b.fans - b.overlap), better: better(a.fans !== null && a.overlap !== null ? a.fans - a.overlap : null, b.fans !== null && b.overlap !== null ? b.fans - b.overlap : null) },
  ];
  return (
    <section data-testid="lineup-compare" aria-label={`${a.name} against ${b.name}`} className="flex flex-col overflow-hidden rounded-card bg-surface shadow-[inset_0_0_0_1px_var(--line-2)]">
      <div className="flex items-center justify-between gap-2 border-b border-line py-1 pl-3.5 pr-1">
        <span className="text-micro uppercase text-ink-2">Side by side</span>
        <button type="button" onClick={onClose} aria-label="Close the comparison" className="flex size-11 items-center justify-center rounded-pill text-ink-2 hover:text-ink"><X size={18} aria-hidden /></button>
      </div>
      <div className="grid grid-cols-[4.75rem_minmax(0,1fr)_minmax(0,1fr)] sm:grid-cols-[6.5rem_minmax(0,1fr)_minmax(0,1fr)]">
        <span />
        {[a, b].map((x) => (
          <div key={x.name} className="flex min-w-0 flex-col items-start gap-1.5 border-l border-line px-2.5 py-3">
            <ActImage act={x} size={40} />
            <span className="w-full truncate font-sans text-[1rem] font-semibold leading-5" title={x.name}>{x.name}</span>
            <span data-testid="lineup-act-kind" className="text-[0.6875rem] leading-4 text-ink-2">{actKind(x.candidate)}</span>
          </div>
        ))}
        {rows.map((r) => (
          <div key={r.label} className="contents" data-testid="lineup-compare-row">
            <span className="border-t border-line px-3 py-2 font-mono text-[0.625rem] uppercase leading-4 tracking-[0.06em] text-ink-2 sm:px-3.5">{r.label}</span>
            {(["a", "b"] as const).map((side) => (
              <span key={side} className={clsx("nums min-w-0 break-words border-l border-t border-line px-2.5 py-2 text-[0.8125rem] leading-4",
                r.better === side ? "font-bold text-ink" : r.better ? "text-ink-2" : "text-ink")}>
                {side === "a" ? r.a : r.b}
              </span>
            ))}
          </div>
        ))}
        <span className="border-t border-line" />
        {[a, b].map((x) => {
          const on = picked !== "" && picked === x.name;
          return (
            <div key={x.name} className="border-l border-t border-line p-2">
              <button type="button" onClick={() => onPick(x.name)} aria-pressed={on} data-testid="lineup-compare-pick"
                className={clsx("flex h-11 w-full items-center justify-center gap-1.5 rounded-pill px-2 text-chip", on ? "bg-volt-12 text-ink shadow-[inset_0_0_0_1.5px_var(--volt-30)]" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                {on ? <><Check size={14} strokeWidth={3} aria-hidden /> Your pick</> : "Pick"}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
