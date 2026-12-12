"use client";

import clsx from "clsx";
import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { LegalLine } from "@/components/auth/LegalLine";
import { LinkButton } from "@/components/ui/Button";
import { useSession } from "@/lib/auth/session";

const linkClass = "inline-flex min-h-11 items-center underline decoration-line-2 underline-offset-4";

/** Own profile, guests only: a calm prompt to add an email before anything is lost. */
export function SecureBanner({ profileId, className }: { profileId: string; className?: string }) {
  const { userId, isGuest } = useSession();
  if (!isGuest || userId !== profileId) return null;
  return (
    <div data-testid="secure-banner" className={clsx("flex items-start gap-3 rounded-field bg-surface p-4 shadow-1", className)}>
      <ShieldAlert size={22} strokeWidth={1.75} className="mt-0.5 shrink-0 text-amber" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <p className="text-body">
          <span className="font-semibold">Secure your account:</span>{" "}
          <span className="text-ink-2">add an email so you keep your entries, votes and credits on any device.</span>
        </p>
        <LinkButton href="/secure?next=%2Fu%2Fme" variant="secondary" size="sm" className="self-start" data-testid="secure-open">Secure account</LinkButton>
      </div>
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
