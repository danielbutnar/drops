"use client";

import clsx from "clsx";
import { Chip } from "@/components/ui/Bits";
import { useNow } from "@/lib/useNow";

function Well({ value, unit, tone, small }: { value: string; unit: string; tone: "plain" | "volt" | "heat"; small: boolean }) {
  return (
    <span className={clsx("flex flex-col items-center justify-center rounded-well bg-surface shadow-[inset_0_0_0_1px_var(--line-2)]", small ? "h-[44px] w-[42px]" : "h-[60px] w-[52px]")}>
      <span className={clsx("nums font-sans font-semibold", small ? "text-[1.1875rem] leading-6" : "text-[1.5rem] leading-8", tone === "volt" ? "text-ink" : tone === "heat" ? "text-final" : "text-ink")}>{value}</span>
      <span className={clsx("font-semibold uppercase leading-3 tracking-[0.08em] text-ink-2", small ? "text-[0.5625rem]" : "text-[0.6875rem]")}>{unit}</span>
    </span>
  );
}

/**
 * Countdown wells (DESIGN §8). Shows "–" until the clock is available on the client, a chip
 * once the deadline passed; seconds tick in Volt, and the last hour turns Heat (DESIGN §10.1-2).
 */
export function Countdown({ closesAt, closedLabel = "Closed · results soon", size = "md" }: { closesAt: string | null; closedLabel?: string; size?: "md" | "sm" }) {
  const small = size === "sm";
  const now = useNow(1000);
  if (!closesAt) return <Chip>No deadline</Chip>;
  const target = new Date(closesAt).getTime();
  if (now === null) {
    return (
      <div className={clsx("flex", small ? "gap-1" : "gap-1.5")} aria-label="Time left" data-testid="countdown">
        {["days", "hrs", "min", "sec"].map((unit) => <Well key={unit} value="–" unit={unit} tone="plain" small={small} />)}
      </div>
    );
  }
  const left = Math.max(0, Math.floor((target - now) / 1000));
  if (left === 0) return <Chip testId="countdown">{closedLabel}</Chip>;
  const lastHour = left < 3600;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <div className={clsx("flex items-center", small ? "gap-1" : "gap-1.5")} role="timer" aria-label={lastHour ? "Last hour" : "Time left"} data-testid="countdown">
      <Well value={pad(Math.floor(left / 86_400))} unit="days" tone={lastHour ? "heat" : "plain"} small={small} />
      <Well value={pad(Math.floor((left % 86_400) / 3600))} unit="hrs" tone={lastHour ? "heat" : "plain"} small={small} />
      <Well value={pad(Math.floor((left % 3600) / 60))} unit="min" tone={lastHour ? "heat" : "plain"} small={small} />
      <Well value={pad(left % 60)} unit="sec" tone={lastHour ? "heat" : "volt"} small={small} />
    </div>
  );
}
