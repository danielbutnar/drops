import clsx from "clsx";
import type { ReactNode } from "react";
import { AccountStrip } from "@/components/shell/AccountStrip";
import { BottomNav } from "@/components/shell/BottomNav";
import { DesktopRail } from "@/components/shell/DesktopRail";
import { NotificationListener } from "@/components/shell/NotificationListener";
import { ErrorBoundary } from "@/components/ui/States";

/**
 * The app shell. Mobile first: one column, 430 px max, the bottom nav fixed under it.
 * From 1024 px (Instagram / TikTok / Spotify web): the nav becomes a left vertical nav, the
 * column widens per screen type (globals.css "Desktop layout": the feed takes the whole middle,
 * the Drop page is two columns, reading screens are 720 px), and from 1280 px a right rail
 * shows live Drops, trending entries and how a Drop works.
 */
export function AppFrame({ children }: { children: ReactNode }) {
  return (
    <div data-slot="app-frame" className="mx-auto flex min-h-dvh w-full justify-center lg:max-w-[1680px] lg:justify-start">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-pill focus:bg-ink focus:px-4 focus:py-2 focus:text-label focus:text-paper">
        Skip to content
      </a>
      <BottomNav />

      <div data-slot="app-column" className="relative flex min-h-dvh w-full max-w-app flex-col bg-paper lg:mx-auto lg:min-w-0">
        <NotificationListener />
        <AccountStrip />
        <main id="main" className="flex-1 pb-[calc(var(--nav-h)+env(safe-area-inset-bottom)+16px)]">
          <ErrorBoundary>{children}</ErrorBoundary>
        </main>
      </div>

      <aside data-slot="rail-right" aria-label="Live now and trending"
        className={clsx("sticky top-0 hidden h-dvh w-[320px] shrink-0 flex-col gap-6 overflow-y-auto border-l border-line px-6 py-6 [scrollbar-width:thin] xl:flex 2xl:w-[360px]")}>
        <DesktopRail />
      </aside>
    </div>
  );
}

/**
 * Sticky action bar (Drop page: votes left + Enter; /open: the next step). Phones: fixed above
 * the nav, so add `pb-24` to the page. From 1024 px it is never fixed to the bottom: `side`
 * puts it in the page's right column (sticky under the top), otherwise it sits inline at the end
 * of the content and sticks to the bottom of the window while the content scrolls.
 */
export function StickyBar({ children, side = false }: { children: ReactNode; side?: boolean }) {
  return (
    <div data-slot="sticky-bar-area" className={side ? "lg:col-start-2 lg:row-start-2 lg:row-end-[span_40]" : "lg:sticky lg:bottom-0 lg:z-30 lg:pb-4"}>
      <div data-slot="sticky-bar"
        className={clsx("fixed inset-x-0 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom))] z-40 mx-auto w-full max-w-app border-t border-line bg-surface px-gutter py-3",
          "lg:inset-auto lg:max-w-none lg:rounded-card lg:border-t-0 lg:p-4 lg:shadow-2",
          side ? "lg:sticky lg:top-6 lg:mt-4" : "lg:static")}>
        {children}
      </div>
    </div>
  );
}

/** Screen title row used by the simple screens. */
export function ScreenHeader({ title, caption, action }: { title: string; caption?: string; action?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 px-gutter pb-4 pt-2">
      <div className="min-w-0">
        <h1 className="font-serif text-display">{title}</h1>
        {caption ? <p className="mt-1 text-body text-ink-2">{caption}</p> : null}
      </div>
      {action}
    </header>
  );
}
