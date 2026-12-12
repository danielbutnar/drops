"use client";

import clsx from "clsx";
import { Compass, Droplet, Home, Inbox, Plus, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { NavOpenNow } from "@/components/shell/NavOpenNow";
import { DESKTOP, useMedia } from "@/components/shell/useMedia";
import { Avatar } from "@/components/ui/Bits";
import { buttonClass } from "@/components/ui/Button";
import { useUnreadCount } from "@/lib/api/social";
import { useSession } from "@/lib/auth/session";

type Item = { key: "home" | "discover" | "inbox" | "profile"; label: string; href: string; icon: typeof Home };

function isActive(key: Item["key"], pathname: string | null): boolean {
  if (!pathname) return false;
  if (key === "home") return pathname === "/";
  if (key === "discover") return pathname.startsWith("/discover");
  if (key === "inbox") return pathname.startsWith("/inbox");
  return pathname.startsWith("/u/");
}

/** Desktop row look (from 1024 px): icon + label in a 48 px row, hover and active fills. */
const ROW = "lg:h-12 lg:flex-none lg:flex-row lg:justify-start lg:gap-4 lg:rounded-field lg:px-3 lg:transition-colors lg:duration-150 lg:hover:bg-surface";
/** The active desktop row: a surface fill and a 3 px ink bar on the nav's edge (ink, not Volt: colour is state only). */
const ON = "lg:bg-surface lg:before:absolute lg:before:-left-3 lg:before:inset-y-3 lg:before:w-[3px] lg:before:rounded-r-[3px] lg:before:bg-ink";

function NavBar({ pathname }: { pathname: string | null }) {
  const { profile, userId, status } = useSession();
  const unread = useUnreadCount();
  const count = userId ? (unread.data ?? 0) : 0;
  const items: Item[] = [
    { key: "home", label: "Home", href: "/", icon: Home },
    { key: "discover", label: "Discover", href: "/discover", icon: Compass },
    { key: "inbox", label: "Inbox", href: "/inbox", icon: Inbox },
    { key: "profile", label: "Profile", href: `/u/${profile?.handle ?? "me"}`, icon: User },
  ];
  const creating = pathname?.startsWith("/create") || pathname?.startsWith("/open");
  const desktop = useMedia(DESKTOP);

  const link = (item: Item) => {
    const active = isActive(item.key, pathname);
    const Icon = item.icon;
    return (
      <Link key={item.key} href={item.href} data-testid={`nav-${item.key}`} aria-current={active ? "page" : undefined}
        className={clsx("relative flex h-full flex-1 flex-col items-center justify-center gap-1", ROW, active ? clsx("text-ink", ON) : "text-ink-2 lg:hover:text-ink")}>
        <span className="relative lg:flex lg:w-[26px] lg:justify-center">
          {item.key === "profile" && profile ? (
            <span className={clsx("flex h-[26px] w-[26px] items-center justify-center rounded-pill", active ? "shadow-[0_0_0_2px_var(--ink)]" : "")}>
              <Avatar name={profile.display_name || profile.handle} avatar={profile.avatar} size={22} />
            </span>
          ) : <Icon size={22} strokeWidth={active ? 2.25 : 1.75} aria-hidden />}
          {item.key === "inbox" && count > 0 ? (
            <span data-testid="inbox-badge" aria-label={`${count} unread`} className="nums absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-pill bg-ink px-1 text-[11px] font-bold leading-none text-paper">
              {count > 99 ? "99" : count}
            </span>
          ) : null}
        </span>
        <span className={clsx("text-[11px] leading-[14px] lg:text-label lg:leading-5", active ? "font-semibold" : "font-semibold opacity-90 lg:opacity-100")}>{item.label}</span>
      </Link>
    );
  };

  // One element at every width, so every nav test id exists once: a bottom tab bar on phones,
  // a left vertical nav from 1024 px (Instagram / TikTok / Spotify web): the wordmark, the five
  // rows, "Open a Drop", the Drops open now, the brand card (signed out), Terms · Privacy ·
  // Insights. Everything is in flow and the nav scrolls on a short window, so nothing in it can
  // cover anything (DESKTOP_DIRECTION §6.1).
  return (
    <nav aria-label="Main" className={clsx("fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-app border-t border-line bg-surface pb-safe",
      "lg:sticky lg:inset-auto lg:top-0 lg:mx-0 lg:flex lg:h-dvh lg:w-(--nav-w) lg:max-w-none lg:shrink-0 lg:flex-col lg:gap-1.5 lg:overflow-y-auto lg:border-r lg:border-t-0 lg:bg-paper lg:px-3 lg:pb-4 lg:pt-5 lg:[scrollbar-width:none] lg:*:shrink-0")}>
      <Link href="/" aria-label="Drops, home" className="hidden items-center gap-2 px-2.5 pb-2 font-display text-[2.125rem] uppercase leading-none tracking-[0.01em] lg:flex">
        <Droplet size={24} strokeWidth={2} fill="currentColor" aria-hidden />Drops
      </Link>
      <div className="flex h-nav items-stretch lg:h-auto lg:flex-col lg:gap-1">
        {link(items[0])}
        {link(items[1])}
        <Link href="/create" data-testid="nav-create" aria-label="Create: enter a Drop or open one" aria-current={creating ? "page" : undefined}
          className={clsx("relative flex h-full flex-1 items-center justify-center", ROW, creating ? clsx("lg:text-ink", ON) : "lg:text-ink-2 lg:hover:text-ink")}>
          <span className="flex h-10 w-[52px] items-center justify-center rounded-well bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)] lg:h-[26px] lg:w-[26px] lg:rounded-[8px] lg:bg-transparent lg:text-current lg:shadow-[inset_0_0_0_1.75px_currentColor]">
            <Plus size={22} strokeWidth={2.25} aria-hidden className="lg:h-4 lg:w-4" />
          </span>
          <span aria-hidden className="hidden text-label font-semibold lg:inline">Create</span>
        </Link>
        {link(items[2])}
        {link(items[3])}
      </div>
      {/* PRODUCT_MODEL v2 §5: "Open a Drop" (Volt: an action you can take now) for everyone. */}
      <div className="hidden lg:block lg:py-2">
        <Link href="/open" className={buttonClass({ variant: "secondary", block: true, className: "h-[50px]! text-[1.0625rem]!" })}>Open a Drop</Link>
      </div>
      {/* Mounted on desktop only, so a phone never fetches a list it cannot see. */}
      {desktop ? <NavOpenNow /> : null}
      <div className="hidden lg:mt-auto lg:flex lg:flex-col lg:gap-3 lg:pt-4">
        {/* The organiser path when signed out, landing on /signup?as=brand (§7 step 1). Neutral:
            the card is an offer, not a state. Its sentence leaves on a short window. */}
        {status === "signed_out" ? (
          <Link href="/signup?as=brand" data-testid="nav-brand-card"
            className="flex flex-col gap-1 rounded-[18px] bg-sunken p-3.5 shadow-[inset_0_0_0_1px_var(--line)] transition-colors duration-150 hover:bg-raised">
            <span className="font-display text-[1.1875rem] uppercase leading-5">For artists &amp; brands</span>
            <span className="text-caption text-ink-2 [@media(max-height:699px)]:hidden">Ask your fans to make something with you.</span>
            <span className="mt-1 text-caption font-semibold">Get started &rarr;</span>
          </Link>
        ) : null}
        <p className="flex flex-wrap gap-x-3 gap-y-1 px-3 text-caption text-ink-3">
          <Link href="/terms" className="hover:text-ink hover:underline">Terms</Link>
          <Link href="/privacy" className="hover:text-ink hover:underline">Privacy</Link>
          <Link href="/insights" aria-current={pathname?.startsWith("/insights") ? "page" : undefined}
            className={clsx("hover:text-ink hover:underline", pathname?.startsWith("/insights") && "text-ink")}>Insights</Link>
        </p>
      </div>
    </nav>
  );
}

function NavWithPath() {
  return <NavBar pathname={usePathname()} />;
}

/**
 * Fixed order and test ids (SPEC §11): Home, Discover, +, Inbox, Profile. Always solid. Below
 * 1024 px a bottom tab bar, from 1024 px the app's left vertical nav.
 */
export function BottomNav() {
  // usePathname suspends while a dynamic route prerenders; the fallback is the same bar
  // without an active item, so the shell stays static.
  return (
    <Suspense fallback={<NavBar pathname={null} />}>
      <NavWithPath />
    </Suspense>
  );
}
