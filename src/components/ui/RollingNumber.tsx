import clsx from "clsx";
import { formatCount } from "@/components/ui/Bits";

/**
 * A count whose changed digits roll in (animate-tick), keyed per position: only the digits that
 * changed remount, so an unchanged value never moves (no fake ticking). Reduced motion: a fade
 * (globals.css §6). Moved out of the stage so the feed, /live and Open can share it.
 */
export function RollingNumber({ value, compact = false, className, testId }: { value: number; compact?: boolean; className?: string; testId?: string }) {
  const text = formatCount(value, { compact });
  return (
    <span data-testid={testId} data-value={value} aria-label={text} className={clsx("inline-flex", className)}>
      {[...text].map((ch, i) => (
        <span key={`${text.length - i}:${ch}`} aria-hidden className="inline-block animate-tick">{ch}</span>
      ))}
    </span>
  );
}
