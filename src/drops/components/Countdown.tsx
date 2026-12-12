"use client";

import clsx from "clsx";
import { Chip } from "@/components/ui/Bits";
import { useNow } from "@/lib/useNow";

function Well({ value, unit, inverted }: { value: string; unit: string; inverted: boolean }) {
  return (
    <span className={clsx("flex h-14 w-[52px] flex-col items-center justify-center rounded-well", inverted ? "bg-ink text-surface" : "bg-sunken text-ink")}>
      <span className="nums font-serif text-numeral">{value}</span>
      <span className="text-micro uppercase">{unit}</span>
    </span>
  );
}

/**
 * Countdown wells (DESIGN §8). Shows "–" until the clock is available on the client, a chip
 * once the deadline passed, and inverts in the last hour.
 */
export function Countdown({ closesAt, closedLabel = "Closed · results soon" }: { closesAt: string | null; closedLabel?: string }) {
  const now = useNow(1000);
  if (!closesAt) return <Chip>No deadline</Chip>;
  const target = new Date(closesAt).getTime();
  if (now === null) {
    return (
      <div className="flex gap-1.5" aria-label="Time left" data-testid="countdown">
        {["d", "h", "m", "s"].map((unit) => <Well key={unit} value="–" unit={unit} inverted={false} />)}
      </div>
    );
  }
  const left = Math.max(0, Math.floor((target - now) / 1000));
  if (left === 0) return <Chip testId="countdown">{closedLabel}</Chip>;
  const lastHour = left < 3600;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="flex items-center gap-1.5" role="timer" aria-label={lastHour ? "Last hour" : "Time left"} data-testid="countdown">
      <Well value={pad(Math.floor(left / 86_400))} unit="d" inverted={lastHour} />
      <Well value={pad(Math.floor((left % 86_400) / 3600))} unit="h" inverted={lastHour} />
      <Well value={pad(Math.floor((left % 3600) / 60))} unit="m" inverted={lastHour} />
      <Well value={pad(left % 60)} unit="s" inverted={lastHour} />
    </div>
  );
}
