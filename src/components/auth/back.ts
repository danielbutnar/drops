"use client";

/**
 * In-app Back (UX audit #3). A page opened from a shared link or a QR code has no in-app
 * history: router.back() would leave the app (about:blank). goBack() goes back only when the
 * entry behind this one is ours, otherwise to a parent page.
 *
 * The Navigation API answers exactly that (navigation.canGoBack covers same-origin entries
 * only). Older browsers fall back to counting the app's own pushes (history.length grows on a
 * push, not on a replace), which errs towards the parent. History state is never written:
 * that broke Next's restore of a page's state.
 */
type NavigationLike = { canGoBack?: unknown };

let lastLength: number | null = null;
let depth = 0;
let popped = false;

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    popped = true;
  });
}

/** Called after every pathname change (the join sheet's PathWatcher, mounted app-wide). */
export function trackPath(): void {
  if (typeof window === "undefined") return;
  const length = window.history.length;
  if (lastLength !== null) {
    if (popped) depth = Math.max(0, depth - 1);
    else if (length > lastLength) depth += 1;
  }
  popped = false;
  lastLength = length;
}

export function canGoBack(): boolean {
  if (typeof window === "undefined") return false;
  const nav = (window as unknown as { navigation?: NavigationLike }).navigation;
  if (nav && typeof nav.canGoBack === "boolean") return nav.canGoBack;
  return depth > 0;
}

export function goBack(router: { back: () => void; push: (href: string) => void }, fallback = "/"): void {
  if (canGoBack()) router.back();
  else router.push(fallback);
}
