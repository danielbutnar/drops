import clsx from "clsx";
import Link from "next/link";

/** "Terms · Privacy": on the signed-out welcome screen and the own profile. */
export function LegalLine({ className }: { className?: string }) {
  return (
    <p className={clsx("text-caption text-ink-2", className)} data-testid="legal-links">
      <Link href="/terms" className="inline-flex min-h-11 items-center underline decoration-line-2 underline-offset-4">Terms</Link>
      <span aria-hidden> &middot; </span>
      <Link href="/privacy" className="inline-flex min-h-11 items-center underline decoration-line-2 underline-offset-4">Privacy</Link>
    </p>
  );
}
