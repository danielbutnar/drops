"use client";

import clsx from "clsx";
import { Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Avatar } from "@/components/ui/Bits";
import { useDiscoverSearch } from "@/lib/api/feed";

/*
 * The desktop top bar's own pieces (DESKTOP_DIRECTION §2 item 2). AccountStrip renders them from
 * 1024 px only, so the phone header stays exactly as it is.
 */

const TABS = [
  { value: "following", label: "Following", href: "/?tab=following" },
  { value: "for-you", label: "For you", href: "/" },
  // The feed's "live" tab lists the Drops open now; "Live" names the live room only (PRODUCT_MODEL v2).
  { value: "live", label: "Open now", href: "/?tab=live" },
] as const;

/**
 * The home feed's tabs as one segmented control in the top bar. The tab lives in the URL
 * (?tab=), so these are plain links that the feed reads. Selected = raised, not a colour:
 * colour is state only (§0.5).
 */
export function TopFeedTabs() {
  const pathname = usePathname();
  const params = useSearchParams();
  if (pathname !== "/") return null;
  const raw = params.get("tab");
  const current = raw === "following" || raw === "live" ? raw : "for-you";
  return (
    <nav aria-label="Feed" className="hidden shrink-0 items-center gap-1 rounded-pill bg-surface p-1 shadow-1 lg:flex">
      {TABS.map((t) => {
        const active = t.value === current;
        return (
          <Link key={t.value} href={t.href} replace scroll={false} data-testid={`top-tab-${t.value}`} aria-current={active ? "page" : undefined}
            className={clsx("flex h-9 items-center whitespace-nowrap rounded-pill px-4 text-label font-semibold transition-colors duration-150",
              active ? "bg-raised text-ink" : "text-ink-2 hover:text-ink")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

const editable = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/**
 * Search from anywhere ("/" focuses it, as on GitHub and YouTube): accounts and Drops as you type,
 * from the same query as Discover. Enter opens the first result, Escape leaves.
 */
export function TopSearch() {
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const deferred = useDeferredValue(term);
  const search = useDiscoverSearch(deferred);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const listId = useId();

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || editable(e.target)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const q = deferred.trim();
  const results = q.length >= 2 ? search.data : undefined;
  const hits = [
    ...(results?.profiles.slice(0, 4).map((p) => ({ href: `/u/${p.handle}`, key: `p-${p.id}`, profile: p, title: p.display_name || `@${p.handle}`, sub: `@${p.handle}` })) ?? []),
    ...(results?.drops.slice(0, 4).map((d) => ({ href: `/d/${d.id}`, key: `d-${d.id}`, profile: null, title: d.title, sub: `${d.participants_count} ${d.participants_count === 1 ? "fan" : "fans"} in` })) ?? []),
  ];
  const showing = open && term.trim().length >= 2;

  const leave = () => {
    setOpen(false);
    setTerm("");
    input.current?.blur();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") leave();
    if (e.key === "Enter" && hits[0]) {
      router.push(hits[0].href);
      leave();
    }
  };

  return (
    <div className="relative hidden min-w-0 max-w-[520px] flex-[1_1_200px] lg:flex"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <label className="flex h-11 w-full min-w-0 items-center gap-2.5 rounded-pill bg-surface px-4 text-ink-3 shadow-1 transition-shadow duration-150 focus-within:shadow-[inset_0_0_0_1.5px_var(--line-2)]">
        <Search size={18} strokeWidth={1.75} aria-hidden className="shrink-0" />
        <input ref={input} type="search" role="combobox" aria-autocomplete="list" value={term} data-testid="top-search"
          onChange={(e) => { setTerm(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
          placeholder="Search artists, festivals, Drops" aria-label="Search artists, festivals and Drops" aria-controls={listId} aria-expanded={showing}
          className="h-full min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden" />
        <kbd aria-hidden className="shrink-0 rounded-[6px] px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold leading-none text-ink-3 shadow-[inset_0_0_0_1px_var(--line-2)]">/</kbd>
      </label>
      {showing ? (
        <div id={listId} className="absolute inset-x-0 top-[calc(100%+8px)] z-50 max-h-[min(480px,70dvh)] overflow-y-auto rounded-[16px] bg-surface p-1.5 shadow-2">
          {hits.length > 0 ? (
            <ul className="flex flex-col">
              {hits.map((h) => (
                <li key={h.key}>
                  <Link href={h.href} onClick={leave} className="flex items-center gap-3 rounded-[12px] px-2.5 py-2 transition-colors duration-150 hover:bg-raised focus-visible:bg-raised">
                    {h.profile
                      ? <Avatar name={h.title} avatar={h.profile.avatar} kind={h.profile.kind} size={32} className="shrink-0" />
                      : <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-sunken font-display text-[0.8125rem] uppercase text-ink-2">Drop</span>}
                    <span className="flex min-w-0 flex-col">
                      <span className={clsx("break-words", h.profile ? "text-label font-semibold" : "font-display text-[1.0625rem] uppercase leading-5")}>{h.title}</span>
                      <span className="text-caption text-ink-2">{h.sub}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2.5 text-body text-ink-2">
              {search.isError ? "Search failed. Try again in a moment." : search.isFetching || q !== term.trim() ? "Searching…" : `Nothing found for “${term.trim()}”.`}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** PRODUCT_MODEL v2 §6.7: the one demo notice of the page, in the header of Home, Discover, profiles and entry pages. */
const DEMO_NOTE = "Seeded demo people and activity, except Drops marked Real people. Global Records artists, Beach, Please! and NIBIRU appear as demo concepts with the organisers' permission.";
// an entry page (/e/) is reached from shared links, so it carries the notice too (Q23)
const demoPage = (path: string | null) => !!path && (path === "/" || path.startsWith("/discover") || path.startsWith("/u/") || path.startsWith("/e/"));

/**
 * The grey DEMO pill, in the header at every width (on a phone next to the wordmark); a click or
 * Enter shows the sentence, Escape or a click elsewhere hides it.
 */
export function DemoPill() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const noteId = useId();
  if (!demoPage(pathname)) return null;
  return (
    <div className="relative shrink-0 max-lg:-ml-1 max-lg:mr-auto"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <button type="button" data-testid="demo-pill" aria-expanded={open} aria-controls={noteId} onClick={() => setOpen((o) => !o)}
        className="flex h-11 items-center rounded-pill text-[0.625rem] font-bold uppercase leading-none tracking-[0.09em] text-ink-2 transition-colors duration-150 hover:text-ink lg:h-8 lg:px-3 lg:text-[0.6875rem] lg:shadow-[inset_0_0_0_1px_var(--line-2)]">
        {/* 44 px tap target on a phone, the visible pill inside it. */}
        <span data-slot="demo-pill" className="flex h-6 items-center rounded-pill px-2 shadow-[inset_0_0_0_1px_var(--line-2)] lg:contents">
        Demo
        </span>
      </button>
      {open ? (
        <p id={noteId} role="note" className="fixed inset-x-4 top-14 z-50 rounded-[14px] bg-raised p-3 text-caption text-ink shadow-2 lg:absolute lg:inset-x-auto lg:left-0 lg:top-[calc(100%+8px)] lg:w-[320px]">{DEMO_NOTE}</p>
      ) : null}
    </div>
  );
}
