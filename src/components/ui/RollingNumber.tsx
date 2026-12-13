import clsx from "clsx";
import { formatCount } from "@/components/ui/Bits";

/**
 * A count whose changed digits roll in (animate-tick). Each digit is keyed by its place from the
 * right and its value, so only the digits that change re-mount and animate: 129 → 130 rolls the
 * last two. Screen readers get the whole number once (aria-label), not digit by digit.
 */
export function RollingNumber({ value, className, testId }: { value: number; className?: string; testId?: string }) {
  const text = formatCount(value);
  return (
    <span data-testid={testId} data-value={value} aria-label={text} className={clsx("inline-flex", className)}>
      {[...text].map((ch, i) => (
        <span key={`${text.length - i}:${ch}`} aria-hidden className="inline-block animate-tick">{ch}</span>
      ))}
    </span>
  );
}
