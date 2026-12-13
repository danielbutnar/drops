"use client";

import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatCount } from "@/components/ui/Bits";
import { Rail, RAIL_ITEM } from "@/components/ui/ScrollRow";
import type { Overview } from "@/insights/api";
import { SEGMENT_LABEL, pct, times } from "@/insights/format";

/**
 * "Wrapped" for a brand (R108: Spotify for Artists / Wrapped as the reference): a swipeable row of
 * poster slides, each one number from the scope in Big Shoulders. Every number is read from
 * insights_overview; a slide without data is left out. Poster words inside the art are decoration
 * (aria-hidden) and always repeat as real text on the slide's panel.
 */

type SlideProps = { palette: { type?: string; owner?: string }; poster: string; index: number; total: number; children: ReactNode; label: string };

function Slide({ palette, poster, index, total, children, label }: SlideProps) {
  return (
    <li className={clsx(RAIL_ITEM, "max-w-[340px] lg:w-auto lg:max-w-none")} aria-roledescription="slide" aria-label={`${index} of ${total}: ${label}`}>
      <div data-type={palette.type} data-owner={palette.owner} className="art flex h-[452px] flex-col justify-between rounded-card p-4 shadow-art">
        <div className="flex items-start justify-between">
          <span className="rounded-pill bg-art-chip px-2.5 py-1 text-micro uppercase">Wrapped · {index}/{total}</span>
        </div>
        <span aria-hidden className="pointer-events-none absolute -right-2 top-10 select-none font-display text-[150px] leading-[0.8] text-cream opacity-25">{poster}</span>
        <div className="relative flex flex-col gap-2 rounded-field bg-art-chip p-4">{children}</div>
      </div>
    </li>
  );
}

export function Wrapped({ data, scopeName, ownerPalette }: { data: Overview; scopeName: string; ownerPalette?: string }) {
  const k = data.kpis;
  const cities = data.cities;
  const totalGeo = cities.reduce((s, c) => s + c.votes, 0) + data.other.votes;
  const segTotal = data.segments.reduce((s, x) => s + x.votes, 0);
  const top = data.top_entries[0];
  const slides: { key: string; label: string; poster: string; palette: SlideProps["palette"]; body: ReactNode }[] = [];

  if (k.participants > 0) {
    slides.push({
      key: "fans", label: "Fans who took part", poster: formatCount(k.participants, { compact: true }), palette: { type: "song_title", owner: ownerPalette },
      body: (
        <>
          <p className="text-micro uppercase">{scopeName}</p>
          <p className="nums font-display text-display-xl">{formatCount(k.participants)}</p>
          <p className="text-label">fans shaped {k.drops === 1 ? "this Drop" : `${formatCount(k.drops)} Drops`}</p>
          <p className="text-caption opacity-80">{formatCount(k.entries)} entries · {formatCount(k.votes)} votes{k.cities > 0 ? ` · ${formatCount(k.cities)} cities` : ""}</p>
        </>
      ),
    });
  }
  if (cities.length > 0) {
    const [first, ...rest] = cities;
    const max = first.votes;
    slides.push({
      key: "cities", label: `Top city: ${first.city}`, poster: "#1", palette: { type: "lineup" },
      body: (
        <>
          <p className="text-micro uppercase">Your #1 city</p>
          <p className="font-display text-display leading-none">{first.city}</p>
          <p className="nums font-mono text-mono">{formatCount(first.votes)} votes · {pct(first.votes, totalGeo)} of the map</p>
          <ol className="mt-1 flex flex-col gap-1.5">
            {rest.slice(0, 4).map((c, i) => (
              <li key={`${c.country_code}${c.city}`} className="grid grid-cols-[22px_1fr_auto] items-center gap-2">
                <span className="nums font-mono text-mono opacity-80">{i + 2}</span>
                <span className="relative min-w-0">
                  <span aria-hidden className="absolute inset-y-0 left-0 rounded-tag bg-cream opacity-15" style={{ width: `${Math.max(8, (100 * c.votes) / max)}%` }} />
                  <span className="relative block truncate px-1.5 py-0.5 font-display text-[1.0625rem] leading-tight">{c.city}</span>
                </span>
                <span className="nums font-mono text-mono">{formatCount(c.votes, { compact: true })}</span>
              </li>
            ))}
          </ol>
        </>
      ),
    });
  }
  if (data.segments.length > 1 && segTotal > 0) {
    const abroad = data.segments.filter((s) => s.segment !== "RO").reduce((s, x) => s + x.votes, 0);
    slides.push({
      key: "reach", label: "Where your fans are", poster: pct(abroad, segTotal), palette: { type: "line" },
      body: (
        <>
          <p className="text-micro uppercase">Beyond Romania</p>
          <p className="nums font-display text-display-xl">{pct(abroad, segTotal)}</p>
          <p className="text-label">of the votes come from outside Romania, from {formatCount(k.countries)} countries</p>
          <ul className="mt-1 flex flex-col gap-1.5">
            {data.segments.map((s) => {
              const share = s.votes / segTotal;
              const lift = s.baseline ? share / s.baseline : null;
              return (
                <li key={s.segment} className="grid grid-cols-[84px_1fr_auto] items-center gap-2 text-chip">
                  <span>{SEGMENT_LABEL[s.segment]}</span>
                  <span className="h-2 overflow-hidden rounded-pill bg-cream/20"><span className="block h-full rounded-pill bg-cream" style={{ width: `${Math.max(3, share * 100)}%` }} /></span>
                  <span className="nums font-mono text-mono">{pct(share)}{lift && lift >= 1.3 ? ` · ${times(lift)}` : ""}</span>
                </li>
              );
            })}
          </ul>
          {data.scope ? <p className="text-caption opacity-80">× = how much more than across all Drops.</p> : null}
        </>
      ),
    });
  }
  if (top) {
    slides.push({
      key: "favourite", label: "The fans' favourite", poster: "♥", palette: { type: top.type },
      body: (
        <>
          <p className="text-micro uppercase">The fans&rsquo; favourite</p>
          <p className="slot-on-art px-3 py-2 font-display text-display-m">{top.label.length > 60 ? `${top.label.slice(0, 59)}…` : top.label}</p>
          <p className="text-label">by @{top.author_handle}{top.generation > 0 ? " · a remix" : ""}</p>
          <p className="nums font-mono text-mono">{formatCount(top.votes)} votes · {top.drop_title}</p>
          <Link href={`/e/${top.id}`} className="mt-1 self-start text-chip underline underline-offset-4">See the entry</Link>
        </>
      ),
    });
  }
  if (k.entries > 0 && k.votes > 0) {
    slides.push({
      key: "remix", label: "Remixes", poster: pct(k.remix_votes, k.votes), palette: { type: "design" },
      body: (
        <>
          <p className="text-micro uppercase">Remix power</p>
          <p className="nums font-display text-display-xl">{pct(k.remix_votes, k.votes)}</p>
          <p className="text-label">of the votes went to remixes, which are {pct(k.remixes, k.entries)} of the entries</p>
          <p className="text-caption opacity-80">{formatCount(k.remixes)} remixes of {formatCount(k.entries)} entries</p>
        </>
      ),
    });
  }
  if (k.shares > 0) {
    slides.push({
      key: "engine", label: "Fan clips", poster: formatCount(k.joins, { compact: true }), palette: { type: "video_moment" },
      body: (
        <>
          <p className="text-micro uppercase">Fans did the marketing</p>
          <p className="nums font-display text-display-xl">{formatCount(k.joins)}</p>
          <p className="text-label">new members joined from {formatCount(k.shares)} fan shares</p>
          <p className="text-caption opacity-80">{formatCount(k.ref_votes)} votes arrived through shared links</p>
        </>
      ),
    });
  }

  if (slides.length === 0) return null;
  return (
    <section aria-label={`${scopeName} wrapped`} aria-roledescription="carousel" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between px-gutter lg:px-6">
        <h2 className="font-display text-title">Wrapped</h2>
        <span className="text-caption text-ink-2 lg:hidden">Swipe · {slides.length} cards</span>
      </div>
      <Rail as="ol" label={`${scopeName} wrapped cards`} className="pb-2 lg:grid lg:grid-cols-3 lg:gap-4 lg:overflow-visible lg:px-6" chromeClassName="lg:hidden">
        {slides.map((s, i) => (
          <Slide key={s.key} palette={s.palette} poster={s.poster} index={i + 1} total={slides.length} label={s.label}>{s.body}</Slide>
        ))}
      </Rail>
    </section>
  );
}
