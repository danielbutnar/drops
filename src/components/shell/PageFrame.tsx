import clsx from "clsx";
import { Droplet } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The desktop frame for screens that live outside the app shell: the account pages (/login,
 * /signup, /forgot, /reset, /secure, /welcome) and the room's vote page (/live). DESKTOP_AUDIT
 * rows 11 and 16. Under 1024 px it is exactly the phone column it replaces
 * (`mx-auto min-h-dvh w-full max-w-app bg-paper`), so phones do not change.
 *
 * From 1024 px the screen becomes a card centred on a branded backdrop (the Night art colours,
 * dimmed), with the Drops wordmark top left as the way home, as on Instagram, Spotify and X web.
 *
 *   size="form"  440 px card: log in, sign up, reset, secure, welcome
 *   size="wide"  1040 px card: /live (lay the screen out in two panes inside it with lg: classes)
 *
 * Server-safe (no hooks), so a layout or a page can wrap with it:
 *   <PageFrame size="form">{children}</PageFrame>
 */
export function PageFrame({ children, size = "form", className }: {
  children: ReactNode;
  size?: "form" | "wide";
  className?: string;
}) {
  return (
    <div data-slot="page-frame" data-size={size}
      className={clsx(
        "relative min-h-dvh w-full",
        "lg:isolate lg:flex lg:flex-col lg:items-center lg:justify-center lg:overflow-hidden lg:px-6 lg:pb-12 lg:pt-20",
        "lg:bg-[radial-gradient(55%_45%_at_18%_12%,color-mix(in_srgb,var(--art-a)_42%,transparent)_0%,transparent_70%),radial-gradient(50%_45%_at_86%_88%,color-mix(in_srgb,var(--art-b)_38%,transparent)_0%,transparent_70%),radial-gradient(35%_30%_at_70%_20%,color-mix(in_srgb,var(--art-glow)_18%,transparent)_0%,transparent_70%)]",
      )}>
      <Link href="/" aria-label="Drops, home"
        className="absolute left-8 top-6 hidden items-center gap-2 font-display text-[2.125rem] leading-none tracking-[0.01em] lg:flex">
        <Droplet size={26} strokeWidth={2} fill="currentColor" aria-hidden className="text-volt" />Drops
      </Link>
      <div data-slot="page-frame-card"
        className={clsx(
          "mx-auto flex min-h-dvh w-full max-w-app flex-col bg-paper",
          "lg:min-h-0 lg:overflow-hidden lg:rounded-sheet lg:shadow-2 lg:ring-1 lg:ring-line",
          size === "wide" ? "lg:max-w-[1040px]" : "lg:max-w-[440px]",
          className,
        )}>
        {children}
      </div>
    </div>
  );
}
