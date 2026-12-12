"use client";

/**
 * In-app Back (UX audit #3). A page opened from a shared link or a QR code has no in-app
 * history: router.back() would leave the app (about:blank). goBack() goes back only when the
 * entry behind this one was created by the app, otherwise to a parent page.
 *
 * Each history entry the app visits is stamped with its position (history.length - 1 when it is
 * created, since push and replace leave it last). Back is in-app when the current entry's
 * position is above the one the app landed on. Unknown means "go to the parent": the safe side.
 */
const KEY = "__dropsPos";
let landing: number | null = null;

function position(): number | null {
  const state: unknown = window.history.state;
  const value = state && typeof state === "object" ? (state as Record<string, unknown>)[KEY] : undefined;
  return typeof value === "number" ? value : null;
}

/** Called after every pathname change (the join sheet's PathWatcher, mounted app-wide). */
export function trackPath(): void {
  if (typeof window === "undefined") return;
  let current = position();
  if (current === null) {
    current = window.history.length - 1;
    // Keeps Next's own state (its __NA marker makes its patched replaceState a plain call).
    window.history.replaceState({ ...(window.history.state ?? {}), [KEY]: current }, "");
  }
  if (landing === null) landing = current;
}

export function canGoBack(): boolean {
  const current = typeof window === "undefined" ? null : position();
  return landing !== null && current !== null && current > landing;
}

export function goBack(router: { back: () => void; push: (href: string) => void }, fallback = "/"): void {
  if (canGoBack()) router.back();
  else router.push(fallback);
}
