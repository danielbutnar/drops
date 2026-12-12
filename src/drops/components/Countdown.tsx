"use client";

import clsx from "clsx";
import { Chip } from "@/components/ui/Bits";
import { useNow } from "@/lib/useNow";

function Well({ value, unit, tone }: { value: string; unit: string; tone: "plain" | "volt" | "heat" }) {
  return (
    <span className="flex h-[60px] w-[52px] flex-col items-center justify-center rounded-well bg-surface shadow-[inset_0_0_0_1px_var(--line-2)]">
      <span className={clsx("nums font-display text-[1.875rem] leading-8", tone === "volt" ? "text-volt" : tone === "heat" ? "text-heat" : "text-ink")}>{value}</span>
      <span className="text-[0.6875rem] font-semibold uppercase leading-3 tracking-[0.08em] text-ink-2">{unit}</span>
    </span>
  );
}

/**
 * Countdown wells (DESIGN §8). Shows "–" until the clock is available on the client, a chip
 * once the deadline passed; seconds tick in Volt, and the last hour turns Heat (DESIGN §10.1-2).
 */
export function Countdown({ closesAt, closedLabel = "Closed · results soon" }: { closesAt: string | null; closedLabel?: string }) {
  const now = useNow(1000);
  if (!closesAt) return <Chip>No deadline</Chip>;
  const target = new Date(closesAt).getTime();
  if (now === null) {
    return (
      <div className="flex gap-1.5" aria-label="Time left" data-testid="countdown">
        {["days", "hrs", "min", "sec"].map((unit) => <Well key={unit} value="–" unit={unit} tone="plain" />)}
      </div>
    );
  }
  const left = Math.max(0, Math.floor((target - now) / 1000));
  if (left === 0) return <Chip testId="countdown">{closedLabel}</Chip>;
  const lastHour = left < 3600;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="flex items-center gap-1.5" role="timer" aria-label={lastHour ? "Last hour" : "Time left"} data-testid="countdown">
      <Well value={pad(Math.floor(left / 86_400))} unit="days" tone={lastHour ? "heat" : "plain"} />
      <Well value={pad(Math.floor((left % 86_400) / 3600))} unit="hrs" tone={lastHour ? "heat" : "plain"} />
      <Well value={pad(Math.floor((left % 3600) / 60))} unit="min" tone={lastHour ? "heat" : "plain"} />
      <Well value={pad(left % 60)} unit="sec" tone={lastHour ? "heat" : "volt"} />
    </div>
  );
}
