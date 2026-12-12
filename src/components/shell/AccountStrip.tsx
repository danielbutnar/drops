"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { useSession } from "@/lib/auth/session";
import { nextFrom } from "@/lib/auth/next";

/**
 * The slim strip at the top of every app screen.
 *  - signed out: the wordmark and one quiet "Log in" (top right), as on Instagram and TikTok.
 *    Everything stays browsable; a signed-out action opens the join sheet (ensureAccount).
 *  - guest: a quiet line "You're @coral-fox-27 · Secure account";
 *  - account with an email: nothing.
 */
export function AccountStrip() {
  const { status, profile, isGuest } = useSession();
  const router = useRouter();
  // Read the current URL at tap time: usePathname here (outside <Suspense>) would block
  // prerendering under Cache Components.
  const goWithNext = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    router.push(`${path}?next=${encodeURIComponent(nextFrom(window.location.pathname, window.location.search))}`);
  };

  if (status === "loading") return <div aria-hidden className="h-[52px]" />;

  if (status === "signed_in") {
    if (!isGuest || !profile) return null;
    return (
      <div className="flex h-10 items-center px-gutter">
        <p data-testid="guest-chip" className="min-w-0 truncate text-caption text-ink-2">
          You&rsquo;re @{profile.handle}
          <span aria-hidden> &middot; </span>
          <Link href="/secure" onClick={goWithNext("/secure")} data-testid="secure-open" className="font-semibold text-ink underline decoration-line-2 underline-offset-4">
            Secure account
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-[52px] items-center justify-between gap-3 px-gutter">
      <Link href="/" aria-label="Drops, home" className="font-display text-title leading-none">Drops</Link>
      <Link href="/login" onClick={goWithNext("/login")} data-testid="login-open"
        className="-mr-1 flex h-11 items-center rounded-pill px-4 text-label text-ink shadow-[inset_0_0_0_1.5px_var(--line-2)] active:scale-[0.97]">
        Log in
      </Link>
    </div>
  );
}
