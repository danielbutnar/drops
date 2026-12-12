"use client";

import clsx from "clsx";
import { Compass, Home, Inbox, Plus, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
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

function NavBar({ pathname }: { pathname: string | null }) {
  const { profile, userId } = useSession();
  const unread = useUnreadCount();
  const count = userId ? (unread.data ?? 0) : 0;
  const items: Item[] = [
    { key: "home", label: "Home", href: "/", icon: Home },
    { key: "discover", label: "Discover", href: "/discover", icon: Compass },
    { key: "inbox", label: "Inbox", href: "/inbox", icon: Inbox },
    { key: "profile", label: "Profile", href: `/u/${profile?.handle ?? "me"}`, icon: User },
  ];

  const link = (item: Item) => {
    const active = isActive(item.key, pathname);
    const Icon = item.icon;
    return (
      <Link key={item.key} href={item.href} data-testid={`nav-${item.key}`} aria-current={active ? "page" : undefined}
        className={clsx("relative flex h-full flex-1 flex-col items-center justify-center gap-1", active ? "text-ink" : "text-ink-2")}>
        <span className="relative">
          <Icon size={22} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
          {item.key === "inbox" && count > 0 ? (
            <span data-testid="inbox-badge" aria-label={`${count} unread`} className="nums absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-pill bg-seal px-1 text-[11px] font-bold leading-none text-surface">
              {count > 99 ? "99" : count}
            </span>
          ) : null}
        </span>
        <span className={clsx("text-[11px] leading-[14px]", active ? "font-semibold" : "font-semibold opacity-90")}>{item.label}</span>
      </Link>
    );
  };

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-app border-t border-line bg-surface pb-safe">
      <div className="flex h-nav items-stretch">
        {link(items[0])}
        {link(items[1])}
        <Link href="/create" data-testid="nav-create" aria-label="Create: enter a Drop or open one" aria-current={pathname?.startsWith("/create") || pathname?.startsWith("/open") ? "page" : undefined}
          className="flex h-full flex-1 items-center justify-center">
          <span className="flex h-10 w-[52px] items-center justify-center rounded-[16px] bg-ink text-surface">
            <Plus size={22} strokeWidth={2.25} aria-hidden />
          </span>
        </Link>
        {link(items[2])}
        {link(items[3])}
      </div>
    </nav>
  );
}

function NavWithPath() {
  return <NavBar pathname={usePathname()} />;
}

/** Fixed order and test ids (SPEC §11): Home, Discover, +, Inbox, Profile. Always solid. */
export function BottomNav() {
  // usePathname suspends while a dynamic route prerenders; the fallback is the same bar
  // without an active item, so the shell stays static.
  return (
    <Suspense fallback={<NavBar pathname={null} />}>
      <NavWithPath />
    </Suspense>
  );
}
