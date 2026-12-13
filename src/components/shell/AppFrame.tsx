import clsx from "clsx";
import { Suspense, type ReactNode } from "react";
import { AccountStrip } from "@/components/shell/AccountStrip";
import { BottomNav } from "@/components/shell/BottomNav";
import { NotificationListener } from "@/components/shell/NotificationListener";
import { ScrollToTop } from "@/components/shell/ScrollToTop";
import { ErrorBoundary } from "@/components/ui/States";

/**
 * The app shell. Mobile first: one column, 430 px max, the bottom nav fixed under it.
 * From 1024 px (Instagram / TikTok / Spotify web; DESKTOP_DIRECTION §2 item 2): the nav is the
 * left column (with the Drops open now), the account strip is the sticky top bar across the
 * main area, and the content width follows the screen type (globals.css "Desktop layout": up to
 * 1520 px for Home, two columns for the Drop page, 720 px for reading screens). No right rail:
 * its lists moved into the nav and the pages.
 */
export function AppFrame({ children }: { children: ReactNode }) {
  return (
    <div data-slot="app-frame" className="mx-auto flex min-h-dvh w-full justify-center lg:justify-start">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-pill focus:bg-ink focus:px-4 focus:py-2 focus:text-label focus:text-paper">
        Skip to content
      </a>
      <BottomNav />

      <div data-slot="app-column" className="relative flex min-h-dvh w-full max-w-app flex-col bg-paper lg:mx-auto lg:min-w-0">
        <NotificationListener />
        {/* usePathname outside a boundary would block prerendering (Next 16, CLIENT_HOOK_DYNAMIC). */}
        <Suspense fallback={null}><ScrollToTop /></Suspense>
        <AccountStrip />
        <main id="main" className="flex-1 pb-[calc(var(--nav-h)+env(safe-area-inset-bottom)+16px)] lg:mx-auto lg:w-full lg:min-w-0">
          <ErrorBoundary>{children}</ErrorBoundary>
        </main>
      </div>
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
    <div data-slot="sticky-bar-area" className={side ? "lg:pointer-events-none lg:col-start-2 lg:row-start-5 lg:row-end-[span_40] lg:mt-5" : "lg:sticky lg:bottom-0 lg:z-30 lg:pb-4"}>
      <div data-slot="sticky-bar"
        className={clsx("fixed inset-x-0 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom))] z-40 mx-auto w-full max-w-app border-t border-line bg-surface px-gutter py-3",
          "lg:inset-auto lg:max-w-none lg:rounded-card lg:border-t-0 lg:p-4 lg:shadow-2",
          side ? "lg:pointer-events-auto lg:sticky lg:top-[calc(var(--top)+12px)] lg:z-30" : "lg:static")}>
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
        <h1 className="font-serif text-display lg:font-display lg:text-[length:var(--d-1)] lg:font-black lg:uppercase lg:leading-[0.88]">{title}</h1>
        {caption ? <p className="mt-1 text-body text-ink-2">{caption}</p> : null}
      </div>
      {action}
    </header>
  );
}
