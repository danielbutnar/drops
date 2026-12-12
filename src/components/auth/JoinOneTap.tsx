"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { joinAsGuest } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";

/**
 * /live only (the jury's QR): one explicit tap makes a guest account, then they vote. Never
 * silent. Sign up and log in stay one tap away for people who want a full account.
 */
export function JoinOneTap() {
  const { status } = useSession();
  const pathname = usePathname();
  const { toast, toastError } = useToast();
  const [busy, setBusy] = useState(false);
  if (status !== "signed_out") return null;

  const onJoin = async () => {
    setBusy(true);
    try {
      const guest = await joinAsGuest();
      toast(`Joined as @${guest.handle}. Tap an entry to vote.`);
    } catch (e) {
      toastError(e);
      setBusy(false);
    }
  };
  const next = encodeURIComponent(pathname);

  return (
    <div className="flex flex-col gap-2" data-testid="live-join">
      <Button block loading={busy} onClick={() => void onJoin()} data-testid="join-one-tap">Join and vote</Button>
      <p className="text-center text-caption text-ink-2">
        One tap, no email needed. Or{" "}
        <Link href={`/signup?next=${next}`} className="font-semibold text-ink underline decoration-line-2 underline-offset-4">sign up</Link>
        {" / "}
        <Link href={`/login?next=${next}`} className="font-semibold text-ink underline decoration-line-2 underline-offset-4">log in</Link>.
      </p>
    </div>
  );
}
