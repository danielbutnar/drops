import clsx from "clsx";
import { formatCount } from "@/components/ui/Bits";

/**
 * A count whose changed digits roll in (animate-tick). Each digit is keyed by its place from the
 * right and its value, so only the digits that change re-mount and animate: 129 → 130 rolls the
 * last two. Screen readers get the whole number once (sr-only text), not digit by digit.
 * `compact` uses the short form from 10,000 (12.4K), as the feed's vote chips do.
 */
export function RollingNumber({ value, compact = false, className, testId }: { value: number; compact?: boolean; className?: string; testId?: string }) {
  const text = formatCount(value, { compact });
  return (
    <span data-testid={testId} data-value={value} className={clsx("inline-flex", className)}>
      <span className="sr-only">{text}</span>
      {[...text].map((ch, i) => (
        <span key={`${text.length - i}:${ch}`} aria-hidden className="inline-block animate-tick">{ch}</span>
      ))}
    </span>
  );
}
