"use client";

import clsx from "clsx";
import { timeLeft } from "@/drops/clarity";
import type { Drop } from "@/lib/types";
import { useNow } from "@/lib/useNow";

type Timed = Pick<Drop, "status" | "phase" | "opens_at" | "closes_at" | "final_started_at" | "final_closes_at">;

/**
 * QUICK_WINS #8: how long is left to shape this Drop, as a 3 px bar on the card's bottom edge
 * (TikTok's scrubber, but honest urgency): opens_at → closes_at, or the live final's own window.
 * The last hour turns the countdown's final colour. No bar without a deadline, once it has passed,
 * or on an ended Drop. It only moves forward (the clock does), every 30 s.
 */
export function DeadlineBar({ drop }: { drop: Timed }) {
  const now = useNow(30_000);
  if (now === null || (drop.status !== "live" && drop.status !== "finalists")) return null;
  const final = drop.phase === "final" && drop.final_started_at && drop.final_closes_at;
  const start = Date.parse((final ? drop.final_started_at : drop.opens_at) ?? "");
  const end = Date.parse((final ? drop.final_closes_at : drop.closes_at) ?? "");
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || now >= end) return null;
  const done = Math.min(1, Math.max(0, (now - start) / (end - start)));
  const lastHour = end - now < 3_600_000;
  return (
    <div role="progressbar" aria-label={final ? "Time left in the final vote" : "Time left to take part"} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.round(done * 100)} aria-valuetext={timeLeft(end - now)} data-testid="deadline-bar"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] overflow-hidden bg-cream/15 lg:rounded-b-card">
      <div className={clsx("h-full origin-left transition-transform duration-700 ease-[var(--ease-drop)]", lastHour ? "bg-final" : "bg-cream/85")}
        style={{ transform: `scaleX(${done})` }} />
    </div>
  );
}
