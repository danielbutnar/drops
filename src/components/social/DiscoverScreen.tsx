"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { ScreenHeader } from "@/components/shell/AppFrame";
import { Avatar, Chip, VerifiedTick, plural } from "@/components/ui/Bits";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { getDropType } from "@/drops/registry";
import { useDrops } from "@/lib/api/drops";
import { useSearch } from "@/lib/api/social";

/** Discover: search (accounts and Drops) and the Drops with the most people in them. */
export function DiscoverScreen() {
  const [term, setTerm] = useState("");
  const deferred = useDeferredValue(term);
  const search = useSearch(deferred);
  const trending = useDrops("live", { limit: 12 });
  const searching = deferred.trim().length >= 2;
  const results = search.data;
  const nothing = results && results.profiles.length === 0 && results.drops.length === 0;

  return (
    <div className="flex flex-col gap-4">
      <ScreenHeader title="Discover" />
      <label className="relative mx-gutter block">
        <span className="sr-only">Search accounts and Drops</span>
        <Search size={20} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-2" />
        <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} data-testid="search-input" enterKeyHint="search" autoComplete="off"
          className="h-14 w-full rounded-field bg-surface pl-12 pr-4 text-body shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none" />
      </label>

      {searching ? (
        <section aria-label="Search results" className="flex flex-col gap-2 px-gutter">
          {search.isLoading ? <SkeletonRows rows={3} /> : search.isError ? <ErrorState error={search.error} onRetry={() => void search.refetch()} /> : nothing ? (
            <EmptyState title="Nothing matches that" body="Try a handle, a name or a word from a Drop's title." />
          ) : (
            <ul className="flex flex-col gap-2">
              {(results?.profiles ?? []).map((p) => (
                <li key={p.id}>
                  <Link href={`/u/${p.handle}`} data-testid="search-result" data-kind="profile" className="flex min-h-16 items-center gap-3 rounded-field bg-surface p-3 shadow-1">
                    <Avatar name={p.display_name} avatar={p.avatar} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-label"><span className="truncate">{p.display_name}</span>{p.verified ? <VerifiedTick /> : null}</span>
                      <span className="block truncate text-caption text-ink-2">@{p.handle} &middot; {p.kind}</span>
                    </span>
                  </Link>
                </li>
              ))}
              {(results?.drops ?? []).map((d) => (
                <li key={d.id}>
                  <Link href={`/d/${d.id}`} data-testid="search-result" data-kind="drop" className="flex min-h-16 items-center gap-3 rounded-field bg-surface p-3 shadow-1">
                    <span data-type={d.type} className="art h-10 w-10 shrink-0 rounded-well" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif text-[1rem] font-semibold">{d.title}</span>
                      <span className="block truncate text-caption text-ink-2">{getDropType(d.type)?.label ?? "Drop"} &middot; {plural(d.participants_count, "fan")} in</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section aria-label="Trending Drops" className="flex flex-col gap-3 px-gutter">
          <h2 className="font-serif text-title">Most people in right now</h2>
          {trending.isLoading ? <SkeletonRows rows={4} /> : trending.isError ? <ErrorState error={trending.error} onRetry={() => void trending.refetch()} /> : (trending.data ?? []).length === 0 ? (
            <EmptyState title="No live Drops yet" body="When an artist opens a Drop, it shows up here." />
          ) : (
            <ul className="flex flex-col gap-2">
              {(trending.data ?? []).map((d) => (
                <li key={d.id}>
                  <Link href={`/d/${d.id}`} data-testid="trending-drop" className="flex min-h-[72px] items-center gap-3 rounded-field bg-surface p-3 shadow-1">
                    <span data-type={d.type} className="art h-12 w-12 shrink-0 rounded-well" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif text-[1rem] font-semibold">{d.title}</span>
                      <span className="block truncate text-caption text-ink-2">{d.owner.display_name} &middot; {plural(d.entries_count, "entry", "entries")}</span>
                    </span>
                    <Chip>{plural(d.participants_count, "fan")}</Chip>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
