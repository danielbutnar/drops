"use client";

import { useState } from "react";
import { useAuthSheet } from "@/components/shell/AuthSheet";
import { buttonClass } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { joinAsGuest } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";

/**
 * The slim strip at the top of every app screen.
 *  - signed out: "Join in one tap", "Sign up", "Log in" (hidden while the auth sheet is open so
 *    each test id exists once);
 *  - guest: the chip "You're @coral-fox-27 · Secure account";
 *  - secured account: nothing.
 * Pages never block on it: everything renders signed out, and the first Vote / Like / Enter
 * tap creates the guest by itself (ensureAccount).
 */
export function AccountStrip() {
  const { status, profile, isGuest } = useSession();
  const sheet = useAuthSheet();
  const { toast, toastError } = useToast();
  const [busy, setBusy] = useState(false);

  if (status === "loading") return <div aria-hidden className="h-[52px]" />;

  if (status === "signed_in") {
    if (!isGuest || !profile) return null;
    return (
      <div className="flex h-[52px] items-center px-gutter">
        <div data-testid="guest-chip" className="flex h-9 min-w-0 items-center gap-1.5 rounded-pill bg-sunken pl-3 pr-1 text-chip">
          <span className="truncate">You&rsquo;re @{profile.handle}</span>
          <button type="button" data-testid="secure-open" onClick={() => sheet.open("secure")} className="h-7 shrink-0 rounded-pill bg-surface px-3 text-chip shadow-1">
            Secure account
          </button>
        </div>
      </div>
    );
  }

  if (sheet.isOpen) return <div aria-hidden className="h-[52px]" />;

  const onGuest = async () => {
    setBusy(true);
    try {
      const guest = await joinAsGuest();
      toast(`You're @${guest.handle}. You can vote, like and enter.`);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-[52px] items-center gap-2 px-gutter">
      <button type="button" disabled={busy} aria-busy={busy || undefined} onClick={onGuest} data-testid="join-one-tap" className={buttonClass({ variant: "secondary", size: "sm", className: "h-9 flex-1" })}>
        Join in one tap
      </button>
      <button type="button" onClick={() => sheet.open("signup")} data-testid="signup-open" className={buttonClass({ variant: "tertiary", size: "sm", className: "h-9" })}>
        Sign up
      </button>
      <button type="button" onClick={() => sheet.open("login")} data-testid="login-open" className={buttonClass({ variant: "tertiary", size: "sm", className: "h-9" })}>
        Log in
      </button>
    </div>
  );
}
