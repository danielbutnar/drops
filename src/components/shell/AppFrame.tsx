import Link from "next/link";
import type { ReactNode } from "react";
import { AccountStrip } from "@/components/shell/AccountStrip";
import { BottomNav } from "@/components/shell/BottomNav";
import { NotificationListener } from "@/components/shell/NotificationListener";
import { ErrorBoundary } from "@/components/ui/States";

/**
 * The app shell. Mobile first: one column, 430 px max, the bottom nav fixed under it. From
 * 1024 px the same column is centred on paper with a quiet rail on each side.
 */
export function AppFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full justify-center lg:gap-10">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col justify-between py-10 lg:flex">
        <div>
          <Link href="/" className="font-serif text-display">Drops</Link>
          <p className="mt-3 text-body text-ink-2">
            The artist asks. Fans create and remix. Everyone votes. The winner becomes real, with every author in the credits.
          </p>
        </div>
        <p className="text-caption text-ink-2">Built for HACKSTAGE 2026.</p>
      </aside>

      <div className="relative flex min-h-dvh w-full max-w-app flex-col bg-paper lg:shadow-1">
        <NotificationListener />
        <AccountStrip />
        <main className="flex-1 pb-[calc(var(--nav-h)+env(safe-area-inset-bottom)+16px)]">
          <ErrorBoundary>{children}</ErrorBoundary>
        </main>
        <BottomNav />
      </div>

      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-4 py-10 lg:flex" data-slot="rail-right">
        <h2 className="text-micro uppercase text-ink-2">How a Drop works</h2>
        <ol className="flex flex-col gap-3 text-body">
          <li><span className="font-semibold">1. Create.</span> Enter a live Drop or remix someone&rsquo;s entry.</li>
          <li><span className="font-semibold">2. Vote.</span> Three votes per Drop. Make them count.</li>
          <li><span className="font-semibold">3. Made real.</span> The winner ships, and everyone who shaped it is credited.</li>
        </ol>
      </aside>
    </div>
  );
}

/** Sticky action bar above the nav (Drop page: votes left + Enter). Add `pb-24` to the page. */
export function StickyBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom))] z-40 mx-auto w-full max-w-app border-t border-line bg-surface px-gutter py-3">
      {children}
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
