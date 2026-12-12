"use client";

import clsx from "clsx";
import { Heart, Search, Trophy } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { ScreenHeader } from "@/components/shell/AppFrame";
import { typeLabel } from "@/components/social/FeedCards";
import { Avatar, VerifiedTick, formatCount, plural } from "@/components/ui/Bits";
import { DeskDropGrid } from "@/components/ui/DeskDropCard";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, ErrorState, Skeleton, SkeletonRows } from "@/components/ui/States";
import { EntryPreview } from "@/drops/components/EntryRender";
import { entryText, getDropType } from "@/drops/registry";
import { DropTile } from "@/components/social/drop-card";
import { ONE_SENTENCE, dropStatus } from "@/drops/clarity";
import { useNow } from "@/lib/useNow";
import { useDiscoverSearch, useDropTypesInUse, useEntryGrid, useTopCreators, useTrendingDrops, type EntryWithDrop } from "@/lib/api/feed";

/** Trending Drops as poster tiles in a horizontal shelf. */
/**
 * Discover's Drops in three shelves, one status language (PRODUCT_MODEL §3): "Open now" first,
 * then "Final vote", then "Ended · see the winners" (made real included).
 */
function DropShelves({ type }: { type: string | null }) {
  const trending = useTrendingDrops(type);
  const now = useNow(60_000);
  if (trending.isLoading) {
    return (
      <div role="status" aria-label="Loading" className="flex gap-3 overflow-hidden px-gutter">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[240px] w-[200px] shrink-0 rounded-card" />)}
      </div>
    );
  }
  if (trending.isError) return <div className="px-gutter"><ErrorState error={trending.error} onRetry={() => void trending.refetch()} /></div>;
  const drops = (trending.data ?? []).filter((d) => getDropType(d.type) !== undefined);
  const states = drops.map((d) => ({ d, state: dropStatus(d, now).state }));
  const shelves = [
    { key: "open", title: "Open now", items: states.filter((x) => x.state === "open").map((x) => x.d) },
    { key: "final", title: "Final vote", items: states.filter((x) => x.state === "final").map((x) => x.d) },
    { key: "ended", title: "Ended · see the winners", items: states.filter((x) => x.state === "ended" || x.state === "made_real").map((x) => x.d) },
  ].filter((shelf) => shelf.items.length > 0);
  if (shelves.length === 0) return <div className="px-gutter"><EmptyState title="Nothing here yet" body={ONE_SENTENCE} /></div>;
  return (
    <div className="flex flex-col gap-5">
      {shelves.map((shelf) => (
        <section key={shelf.key} aria-label={shelf.title} data-testid={`discover-shelf-${shelf.key}`} className="flex flex-col gap-2">
          <h3 className="px-gutter text-micro uppercase text-ink-2 lg:font-display lg:text-[length:var(--d-2)] lg:font-normal lg:normal-case lg:leading-[0.95] lg:tracking-normal lg:text-ink">{shelf.title}</h3>
          <DeskDropGrid drops={shelf.items} testId="trending-drop">
          <ul className="flex snap-x gap-3 overflow-x-auto px-gutter pb-1 [scrollbar-width:none]">
            {shelf.items.map((d) => (
              <li key={d.id} className="w-[200px] shrink-0 snap-start">
                <DropTile drop={d} now={now} testId="trending-drop" className="h-full" />
              </li>
            ))}
          </ul>
          </DeskDropGrid>
        </section>
      ))}
    </div>
  );
}

/** "Top creators this week": aggregated in the database (top_creators). */
function TopCreators() {
  const top = useTopCreators(7);
  const rows = top.data ?? [];
  return (
    <section aria-label="Top creators this week" className="mx-gutter flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1 lg:gap-4 lg:bg-transparent lg:p-0 lg:shadow-none" data-testid="top-creators">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-title lg:font-display lg:text-[length:var(--d-2)] lg:font-black lg:uppercase lg:leading-[0.95]">Top creators</h2>
        <span className="text-micro uppercase text-ink-2">This week</span>
      </div>
      {top.isLoading ? <SkeletonRows rows={3} /> : top.isError ? <ErrorState error={top.error} onRetry={() => void top.refetch()} /> : rows.length === 0 ? (
        <p className="text-body text-ink-2">No entries this week yet. Enter a live Drop and top the list.</p>
      ) : (
        <ol className="flex flex-col gap-1 lg:grid lg:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] lg:gap-3">
          {rows.map((p, i) => (
            <li key={p.id}>
              <Link href={`/u/${p.handle}`} data-testid="top-creator" className="flex min-h-14 items-center gap-3 rounded-field px-1 py-1.5 active:bg-sunken lg:h-full lg:rounded-card lg:bg-surface lg:px-4 lg:py-3 lg:shadow-1 lg:transition-[transform,box-shadow] lg:duration-200 lg:hover:-translate-y-0.5 lg:hover:shadow-[inset_0_0_0_1px_var(--line-2)]">
                <span className={clsx("nums w-6 shrink-0 text-center font-display text-[24px] leading-none lg:w-8 lg:text-[2rem] lg:text-ink-2", i === 0 ? "text-rank-1" : "text-ink-2")}>{i + 1}</span>
                <Avatar name={p.display_name} avatar={p.avatar} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 text-label"><span className="truncate">{p.display_name}</span>{p.verified ? <VerifiedTick /> : null}</span>
                  <span className="block truncate text-caption text-ink-2">@{p.handle} &middot; {plural(Number(p.entries), "entry", "entries")}{Number(p.remixes) > 0 ? ` · ${plural(Number(p.remixes), "remix", "remixes")}` : ""}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end">
                  <span className="nums font-mono text-[13px] font-bold text-ink">{formatCount(Number(p.votes), { compact: true })}</span>
                  <span className="text-micro uppercase text-ink-2">votes</span>
                </span>
                {Number(p.wins) > 0 ? <span aria-label={`${p.wins} wins`} className="flex shrink-0 items-center gap-0.5 text-win"><Trophy size={14} aria-hidden /><span className="nums font-mono text-[12px]">{p.wins}</span></span> : null}
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const SHAPES = ["aspect-[4/5]", "aspect-square", "aspect-[3/4]", "aspect-[4/5]", "aspect-[5/6]", "aspect-[3/4]"];

function GridTile({ entry, index }: { entry: EntryWithDrop; index: number }) {
  const { drop } = entry;
  const won = drop.winner_entry_id === entry.id && drop.status === "made_real";
  return (
    <Link href={`/e/${entry.id}`} data-testid="entry-tile" data-entry-id={entry.id} className="mb-3 flex break-inside-avoid flex-col gap-1.5">
      <span className={clsx("relative block overflow-hidden rounded-card shadow-1", SHAPES[index % SHAPES.length])}>
        <EntryPreview drop={drop} entry={entry} author={entry.author} />
      </span>
      <span className="line-clamp-2 px-1 text-label">{entryText(drop.type, entry.payload)}</span>
      <span className="flex items-center gap-1.5 px-1 text-caption text-ink-2">
        <Avatar name={entry.author.display_name} avatar={entry.author.avatar} size={18} />
        <span className="min-w-0 flex-1 truncate">@{entry.author.handle}</span>
        {won ? <Stamp size={22} /> : null}
        <Heart size={12} aria-hidden /><span className="nums font-mono">{formatCount(entry.likes_count, { compact: true })}</span>
      </span>
    </Link>
  );
}

/** Discover: search (accounts and Drops), trending Drops by type, top creators, the entry wall. */
export function DiscoverScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const type = params.get("type");
  const [term, setTerm] = useState("");
  const [scope, setScope] = useState<"all" | "accounts" | "drops">("all");
  const deferred = useDeferredValue(term);
  const search = useDiscoverSearch(deferred);
  const types = useDropTypesInUse();
  const grid = useEntryGrid();
  const searching = deferred.trim().length >= 2;
  const results = search.data;
  const shownProfiles = scope === "drops" ? [] : (results?.profiles ?? []);
  const shownDrops = scope === "accounts" ? [] : (results?.drops ?? []).filter((d) => getDropType(d.type) !== undefined);
  const nothing = results && shownProfiles.length === 0 && shownDrops.length === 0;
  const setType = (next: string | null) => router.replace(next ? `${pathname}?type=${next}` : pathname, { scroll: false });

  return (
    <div className="flex flex-col gap-5 lg:gap-12 lg:px-[calc(var(--gutter)-var(--spacing-gutter))] lg:pb-16">
      <ScreenHeader title="Discover" />
      {/* From 1024 px search lives in the top bar (TopSearch). */}
      <label className="relative -mt-3 mx-gutter block lg:hidden">
        <span className="sr-only">Search accounts and Drops</span>
        <Search size={20} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-2" />
        <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} data-testid="search-input" enterKeyHint="search" autoComplete="off" aria-label="Search accounts and Drops" placeholder="Search accounts and Drops"
          className="h-14 w-full rounded-field bg-sunken pl-12 pr-4 text-body shadow-[inset_0_0_0_1px_var(--line)] focus:shadow-ring-focus focus:outline-none" />
      </label>

      {searching ? (
        <section aria-label="Search results" className="flex flex-col gap-2 px-gutter">
          <div role="tablist" aria-label="Show" className="-ml-3 -mt-2 flex gap-1">
            {([["all", "Top"], ["accounts", "Accounts"], ["drops", "Drops"]] as const).map(([value, label]) => (
              <button key={value} type="button" role="tab" aria-selected={scope === value} onClick={() => setScope(value)} data-testid={`search-tab-${value}`}
                className={clsx("h-11 rounded-pill px-3 text-chip", scope === value ? "text-ink underline decoration-2 underline-offset-8" : "text-ink-2")}>
                {label}
              </button>
            ))}
          </div>
          {search.isLoading ? <SkeletonRows rows={3} /> : search.isError ? <ErrorState error={search.error} onRetry={() => void search.refetch()} /> : nothing ? (
            <EmptyState title="Nothing matches that" body="Try a handle, a name or a word from a Drop's title." />
          ) : (
            <ul className="flex flex-col gap-2">
              {scope === "all" && shownProfiles.length > 0 && shownDrops.length > 0 ? <li><h2 className="text-micro uppercase text-ink-2">Accounts</h2></li> : null}
              {shownProfiles.map((p) => (
                <li key={p.id}>
                  <Link href={`/u/${p.handle}`} data-testid="search-result" data-kind="profile" className="flex min-h-16 items-center gap-3 rounded-field bg-surface p-3 shadow-1">
                    <Avatar name={p.display_name} avatar={p.avatar} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-label"><span className="truncate">{p.display_name}</span>{p.verified ? <VerifiedTick /> : null}</span>
                      <span className="block truncate text-caption text-ink-2">@{p.handle} &middot; {p.kind} &middot; {plural(p.followers_count, "follower")}</span>
                    </span>
                  </Link>
                </li>
              ))}
              {scope === "all" && shownProfiles.length > 0 && shownDrops.length > 0 ? <li className="pt-2"><h2 className="text-micro uppercase text-ink-2">Drops</h2></li> : null}
              {shownDrops.map((d) => (
                <li key={d.id}>
                  <Link href={`/d/${d.id}`} data-testid="search-result" data-kind="drop" className="flex min-h-16 items-center gap-3 rounded-field bg-surface p-3 shadow-1">
                    <span data-type={d.type} className="art h-11 w-11 shrink-0 rounded-thumb" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif text-heading">{d.title}</span>
                      <span className="block truncate text-caption text-ink-2">{d.owner_name ? <>{d.owner_name} &middot; </> : null}{getDropType(d.type)?.label ?? typeLabel(d.type)} &middot; {plural(d.participants_count, "fan")} in</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <>
          <section aria-label="Drops" className="flex flex-col gap-3">
            <h2 className="px-gutter font-serif text-title lg:sr-only">Drops</h2>
            <ScrollRow role="tablist" aria-label="Drop type" className="flex gap-2 overflow-x-auto px-gutter [scrollbar-width:none]">
              {[null, ...(types.data ?? []).filter((key) => getDropType(key) !== undefined)].map((key) => {
                const active = (key ?? null) === (type ?? null);
                return (
                  <button key={key ?? "all"} type="button" role="tab" aria-selected={active} data-testid="discover-type" onClick={() => setType(key)}
                    className={clsx("inline-flex h-11 shrink-0 items-center gap-1.5 rounded-pill px-4 text-chip", active ? "bg-ink text-paper lg:bg-raised lg:text-ink lg:shadow-[inset_0_0_0_1px_var(--line-2)]" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)] lg:bg-transparent lg:text-ink-2 lg:hover:text-ink")}>
                    {key ? <span aria-hidden data-type={key} className="h-2 w-2 rounded-pill bg-type lg:hidden" /> : null}
                    {key ? typeLabel(key) : "All"}
                  </button>
                );
              })}
            </ScrollRow>
            <DropShelves type={type} />
          </section>

          <TopCreators />

          <section aria-label="Entries" className="flex flex-col gap-3 px-gutter">
            <h2 className="font-serif text-title lg:font-display lg:text-[length:var(--d-2)] lg:font-black lg:uppercase lg:leading-[0.95]">What fans made</h2>
            {grid.isLoading ? (
              <div role="status" aria-label="Loading" className="columns-2 gap-3">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} className={clsx("mb-3 rounded-card", SHAPES[i])} />)}
              </div>
            ) : grid.isError ? <ErrorState error={grid.error} onRetry={() => void grid.refetch()} /> : (grid.data ?? []).length === 0 ? (
              <EmptyState title="No entries yet" body="When fans create, their work shows up here." />
            ) : (
              <div className="columns-2 gap-3 lg:columns-[220px] lg:gap-4">
                {(grid.data ?? []).map((entry, i) => <GridTile key={entry.id} entry={entry} index={i} />)}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
