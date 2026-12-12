"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { HeaderAvatar } from "@/components/auth/HeaderAvatar";
import { nextFrom } from "@/lib/auth/next";
import { useSession } from "@/lib/auth/session";

/**
 * The slim header of every app screen, as on Instagram and TikTok web: the wordmark left, and
 * top right either one quiet "Log in" (signed out) or your avatar (signed in; guests carry an
 * amber dot until they secure the account). Everything stays browsable signed out; a signed-out
 * action opens the join sheet (ensureAccount).
 */
export function AccountStrip() {
  const { status } = useSession();
  const router = useRouter();
  // Read the current URL at tap time: usePathname here (outside <Suspense>) would block
  // prerendering under Cache Components.
  const toLogin = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    router.push(`/login?next=${encodeURIComponent(nextFrom(window.location.pathname, window.location.search))}`);
  };

  return (
    <div className="flex h-[52px] items-center justify-between gap-3 px-gutter lg:justify-end lg:px-6">
      <Link href="/" aria-label="Drops, home" className="font-display text-title leading-none lg:hidden">Drops</Link>
      {status === "loading" ? (
        <span aria-hidden className="h-11 w-11" />
      ) : status === "signed_in" ? (
        <HeaderAvatar className="-mr-1.5" />
      ) : (
        <span className="flex items-center gap-1 lg:gap-2">
        {/* The organiser path, from anywhere (PRODUCT_MODEL §5); short on a phone. */}
        <Link href="/signup?as=brand" data-testid="for-artists" className="flex h-11 items-center rounded-pill px-2.5 text-label text-ink-2 transition-colors hover:bg-surface hover:text-ink lg:px-4">
          <span className="lg:hidden">For artists</span><span className="hidden lg:inline">For artists &amp; brands</span>
        </Link>
        <Link href="/login" onClick={toLogin} data-testid="login-open"
          className="-mr-1 flex h-11 items-center rounded-pill px-4 text-label text-ink shadow-[inset_0_0_0_1.5px_var(--line-2)] active:scale-[0.97] lg:transition-colors lg:hover:bg-surface">
          Log in
        </Link>
        </span>
      )}
    </div>
  );
}
