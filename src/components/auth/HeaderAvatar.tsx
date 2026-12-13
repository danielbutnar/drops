"use client";

import clsx from "clsx";
import Link from "next/link";
import { Avatar } from "@/components/ui/Bits";
import { useSession } from "@/lib/auth/session";

/**
 * Signed in: your avatar, top right (Instagram / TikTok web). Tapping opens your profile.
 * Guests are told once, in context (SecureNudge on their own profile once they have an entry or a
 * credit, and the win celebration), never by a standing dot that reads like an unread badge.
 */
export function HeaderAvatar({ size = 34, className }: { size?: number; className?: string }) {
  const { status, profile, isGuest } = useSession();
  if (status !== "signed_in" || !profile) return null;
  return (
    <Link href="/u/me" data-testid="header-avatar" data-guest={isGuest ? "true" : undefined}
      aria-label={isGuest ? `Your profile, @${profile.handle}. Guest account, not secured yet` : `Your profile, @${profile.handle}`}
      className={clsx("relative flex h-11 w-11 shrink-0 items-center justify-center rounded-pill active:scale-[0.97]", className)}>
      <Avatar name={profile.display_name || profile.handle} avatar={profile.avatar} size={size} />
    </Link>
  );
}
