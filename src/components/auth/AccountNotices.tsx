"use client";

import clsx from "clsx";
import { ShieldAlert, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { LegalLine } from "@/components/auth/LegalLine";
import { useSession } from "@/lib/auth/session";

const linkClass = "inline-flex min-h-11 items-center underline decoration-line-2 underline-offset-4";

const NUDGE_KEY = "drops.secureNudge";
const NUDGE_QUIET_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Own profile, guests only, once there is something to lose (an entry or a credit): one slim row
 * at the bottom, "Keep your entries and credits: add an email". Dismissed, it stays away 7 days
 * (Daniel 13 Dec: the old card at the top of your own profile felt out of place).
 */
export function SecureNudge({ profileId, hasWork, className }: { profileId: string; hasWork: boolean; className?: string }) {
  const { userId, isGuest } = useSession();
  // Rendered only after the profile loads in the browser, so reading storage here cannot mismatch.
  const [quiet, setQuiet] = useState<boolean>(() => {
    try {
      const at = typeof window === "undefined" ? 0 : Number(localStorage.getItem(NUDGE_KEY)) || 0;
      return at > 0 && Date.now() - at < NUDGE_QUIET_MS;
    } catch { return false; }
  });
  if (quiet || !isGuest || userId !== profileId || !hasWork) return null;
  const dismiss = () => {
    try { localStorage.setItem(NUDGE_KEY, String(Date.now())); } catch { /* the state still hides it */ }
    setQuiet(true);
  };
  return (
    <div data-testid="secure-nudge" className={clsx("flex min-h-11 items-center gap-2 rounded-pill bg-sunken pl-4 pr-1 text-caption", className)}>
      <span className="min-w-0 flex-1 text-ink-2">Keep your entries and credits: <Link href="/secure?next=%2Fu%2Fme" className="font-semibold text-ink underline underline-offset-4" data-testid="secure-open">add an email</Link></span>
      <button type="button" onClick={dismiss} aria-label="Not now" data-testid="secure-nudge-dismiss" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink-2"><X size={16} strokeWidth={2} aria-hidden /></button>
    </div>
  );
}

/** "Secure account" (guests) row for settings sheets. */
export function SecureRow({ profileId }: { profileId: string }) {
  const { userId, isGuest } = useSession();
  if (!isGuest || userId !== profileId) return null;
  return (
    <Link href="/secure?next=%2Fu%2Fme" data-testid="settings-secure" className="flex min-h-14 items-center gap-3 rounded-field bg-sunken px-4 py-3">
      <ShieldAlert size={20} strokeWidth={1.75} className="shrink-0 text-amber" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-label">Secure account</span>
        <span className="block text-caption text-ink-2">Add an email and password. You keep everything.</span>
      </span>
    </Link>
  );
}

/** Own-profile footer: Secure account (guests) · Terms · Privacy. */
export function AccountFooter({ profileId, className }: { profileId: string; className?: string }) {
  const { userId, isGuest } = useSession();
  const guest = isGuest && userId === profileId;
  return (
    <div className={clsx("flex flex-wrap items-center gap-x-1 text-caption text-ink-2", className)} data-testid="account-footer">
      {guest ? (
        <>
          <Link href="/secure?next=%2Fu%2Fme" className={linkClass} data-testid="footer-secure">Secure account</Link>
          <span aria-hidden>&middot;</span>
        </>
      ) : null}
      <LegalLine className="contents" />
    </div>
  );
}
