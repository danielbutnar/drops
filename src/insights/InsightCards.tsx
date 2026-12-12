"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { SourceBadge, formatCount } from "@/components/ui/Bits";
import { buttonClass } from "@/components/ui/Button";
import { BarList, Funnel } from "@/insights/charts";
import type { InsightCardData, Overview, Segment } from "@/insights/api";
import { SEGMENT_PEOPLE, langList, openedAt, pct, quote, times } from "@/insights/format";

/**
 * The written insights. Each card = micro label + source badge, one KPI, one sentence, an optional
 * chart, and a decision verb that opens the evidence (DESIGN §8). The sentence is a template;
 * every number and name in it comes from insights_cards / insights_overview.
 */

function Card({ label, live, kpi, kpiCaption, children, verb, href }: {
  label: string; live: boolean; kpi: string; kpiCaption: string; children: ReactNode; verb: string; href: string;
}) {
  return (
    <article data-testid="insight-card" className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1">
      <header className="flex items-center justify-between gap-2">
        <p className="text-micro uppercase text-ink-2">{label}</p>
        <SourceBadge live={live} />
      </header>
      <div className="flex items-end gap-3">
        <p className="nums font-display text-kpi">{kpi}</p>
        <p className="pb-1 text-caption text-ink-2">{kpiCaption}</p>
      </div>
      {children}
      <Link href={href} className={buttonClass({ variant: "secondary", size: "sm", className: "self-start" })}>{verb}</Link>
    </article>
  );
}

const ownerOf = (d: { owner_name: string }) => d.owner_name;
const dropName = (d: { owner_name: string; title: string }) => `${ownerOf(d)}’s „${d.title}”`;

export function ContentEngineCard({ data }: { data: Overview }) {
  const k = data.kpis;
  const top = data.drops[0];
  return (
    <Card label="Lead · content engine" live={data.source === "live"} kpi={formatCount(k.joins)} kpiCaption="new members from fan shares"
      verb="Clip the top 3" href={top ? `/d/${top.id}` : "/discover"}>
      <p className="text-body">
        {formatCount(k.clipped_entries)} fan entries were shared {formatCount(k.shares)} times. Those links brought {formatCount(k.ref_votes)} votes
        ({pct(k.ref_votes, k.votes)} of all) and {formatCount(k.joins)} people who joined Drops{k.shares > 0 ? `: ${(k.joins / k.shares).toFixed(1)} per share` : ""}.
      </p>
      <Funnel steps={[
        { label: "Entries", value: k.entries },
        { label: "Entries shared as clips", value: k.clipped_entries },
        { label: "Shares", value: k.shares },
        { label: "Votes from shared links", value: k.ref_votes },
      ]} />
    </Card>
  );
}

function segmentPeople(s: Segment) {
  return SEGMENT_PEOPLE[s];
}

export function InsightCard({ card, live, scopeDropHref }: { card: InsightCardData; live: boolean; scopeDropHref: string }) {
  switch (card.key) {
    case "fan_clips":
      return (
        <Card label="Fan clips are the growth engine" live={live} kpi={pct(card.via, card.total)} kpiCaption="of an entry's votes came through one fan's clip"
          verb="Repost the fans' clips" href={`/e/${card.entry.id}`}>
          <p className="text-body">
            {pct(card.via, card.total)} of the {formatCount(card.total)} votes on {quote(card.entry.label)} in {dropName(card.drop)} arrived through
            @{card.entry.author_handle}&rsquo;s shared clip, and {formatCount(card.joins)} people joined Drops from it.
            In this view, shared links brought {formatCount(card.scope_ref_votes)} votes and {formatCount(card.scope_joins)} sign-ups.
          </p>
        </Card>
      );
    case "remixes_win": {
      const own = card.decided > 0;
      const decided = own ? card.decided : card.platform_decided;
      const byRemix = own ? card.by_remix : card.platform_by_remix;
      return (
        <Card label="Remixes win" live={live} kpi={pct(card.remix_votes, card.votes)} kpiCaption="of votes go to remixes"
          verb="Keep remixing open" href={scopeDropHref}>
          <p className="text-body">
            Remixes are {pct(card.remixes, card.entries)} of the entries ({formatCount(card.remixes)} of {formatCount(card.entries)}) but take {pct(card.remix_votes, card.votes)} of the votes.
            {decided > 0 ? ` ${own ? "They" : "Across all Drops, remixes"} won ${byRemix} of the ${decided} decided Drops with 50+ votes.` : ""}
            {" "}The winner is often still being written: never close entries early.
          </p>
          <BarList rows={[
            { key: "e", label: "Share of entries", value: card.remixes / Math.max(1, card.entries), display: pct(card.remixes, card.entries), tone: "var(--seq-4)" },
            { key: "v", label: "Share of votes", value: card.remix_votes / Math.max(1, card.votes), display: pct(card.remix_votes, card.votes), tone: "var(--seq-6)" },
          ]} max={1} />
        </Card>
      );
    }
    case "audience_over_index": {
      const city = card.top_city;
      return (
        <Card label={`${card.segment === "MD" ? "Moldova" : card.segment === "global" ? "Global fans" : "The diaspora"} over-index`} live={live}
          kpi={pct(card.share)} kpiCaption={`of the votes · ${times(card.lift)} the usual share`}
          verb={city ? `Plan release week in ${city.city}` : "See the Drop"} href={`/d/${card.drop.id}`}>
          <p className="text-body">
            {segmentPeople(card.segment)} cast {pct(card.share)} of the votes on {dropName(card.drop)}, {times(card.lift)} their {pct(card.baseline)} share across all Drops.
            {city ? ` ${city.city} is the #${city.rank} city.` : ""} They back {quote(card.favourite.label)}: {pct(card.favourite.segment_share)} of their votes
            {card.favourite.ro_share !== null ? `, against ${pct(card.favourite.ro_share)} in Romania` : ""}.
          </p>
          <BarList rows={[
            { key: "s", label: segmentPeople(card.segment), value: card.share, display: pct(card.share), tone: "var(--seq-6)" },
            { key: "b", label: "Their share across all Drops", value: card.baseline, display: pct(card.baseline), tone: "var(--seq-4)" },
          ]} max={Math.max(card.share, card.baseline)} />
        </Card>
      );
    }
    case "languages":
      return (
        <Card label="Two languages" live={live} kpi={pct(card.diaspora_share)} kpiCaption={`of diaspora votes go to ${langList(card.langs)} titles`}
          verb="Add a bilingual title" href={`/d/${card.drop.id}`}>
          <p className="text-body">
            On {dropName(card.drop)}, the diaspora gives {pct(card.diaspora_share)} of its votes to {langList(card.langs)} titles. Romania gives them {pct(card.ro_share)}.
            A bilingual title serves both.
          </p>
          <BarList rows={[
            { key: "d", label: "Diaspora", value: card.diaspora_share, display: pct(card.diaspora_share), tone: "var(--seq-6)" },
            { key: "r", label: "Romania", value: card.ro_share, display: pct(card.ro_share), tone: "var(--seq-4)" },
          ]} max={1} />
        </Card>
      );
    case "city_split":
      return (
        <Card label="One Drop, many cities" live={live} kpi={`${card.leaders}`} kpiCaption={`different leaders in the top ${card.cities.length} cities`}
          verb="Sell it city by city" href={`/d/${card.drop.id}`}>
          <p className="text-body">
            The leading pick on {dropName(card.drop)} changes city by city.
            {card.overall ? ` Overall, ${quote(card.overall.pick, 32)} leads with ${pct(card.overall.share)}.` : ""}
          </p>
          <ul className="flex flex-col divide-y divide-line rounded-field bg-sunken">
            {card.cities.map((c) => (
              <li key={c.city} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="text-label">{c.city}</span>
                <span className="min-w-0 truncate text-right text-body">{c.pick} <span className="nums font-mono text-mono text-ink-2">{pct(c.share)}</span></span>
              </li>
            ))}
          </ul>
        </Card>
      );
    case "timing":
      return (
        <Card label={`Open at the moment${card.platform ? " · across all Drops" : ""}`} live={live} kpi={pct(card.fast.share_2h)} kpiCaption="of all votes in the first 2 hours"
          verb="Open a Drop at a live moment" href="/open">
          <p className="text-body">
            {dropName(card.fast.drop)} opened {openedAt(card.fast.opens_at)} and took {pct(card.fast.share_2h)} of its {formatCount(card.fast.votes)} votes in the first 2 hours.
            {" "}{dropName(card.slow.drop)} opened {openedAt(card.slow.opens_at)} and got {pct(card.slow.share_24h)} in its first day.
          </p>
          <BarList rows={[
            { key: "f", label: `${card.fast.drop.owner_name}: first 2 hours`, value: card.fast.share_2h, display: pct(card.fast.share_2h), tone: "var(--seq-6)" },
            { key: "s", label: `${card.slow.drop.owner_name}: first 24 hours`, value: card.slow.share_24h, display: pct(card.slow.share_24h), tone: "var(--seq-4)" },
          ]} max={1} />
        </Card>
      );
    case "chain_abroad":
      return (
        <Card label="The diaspora backs a remix chain" live={live} kpi={pct(card.diaspora_share)} kpiCaption="of diaspora votes on one chain"
          verb="Ship it abroad" href={card.leader ? `/e/${card.leader.id}` : `/d/${card.drop.id}`}>
          <p className="text-body">
            On {dropName(card.drop)}, the diaspora gives {pct(card.diaspora_share)} of its votes to the {card.links}-entry remix chain
            {card.leader ? ` led by ${quote(card.leader.label)}` : ""}. Romania gives it {pct(card.ro_share)}.
          </p>
          <BarList rows={[
            { key: "d", label: "Diaspora", value: card.diaspora_share, display: pct(card.diaspora_share), tone: "var(--seq-6)" },
            { key: "r", label: "Romania", value: card.ro_share, display: pct(card.ro_share), tone: "var(--seq-4)" },
          ]} max={1} />
        </Card>
      );
    default:
      return null;
  }
}
