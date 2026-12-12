import { RefreshCw } from "lucide-react";
import type { TallyMode } from "@/lib/realtime/useDropTally";

/**
 * Says honestly how fresh the numbers are: "Live" only while the realtime channel is
 * subscribed, "Polling" when the app fell back to asking every 1.5 s.
 */
export function LiveIndicator({ mode }: { mode: TallyMode }) {
  if (mode === "live") {
    return (
      <span data-testid="live-indicator" data-mode="live" className="inline-flex h-[30px] items-center gap-2 rounded-pill bg-surface px-3 text-chip shadow-[inset_0_0_0_1.5px_var(--line)]">
        <span aria-hidden className="h-2 w-2 animate-live rounded-pill bg-seal" />
        Live
      </span>
    );
  }
  return (
    <span data-testid="live-indicator" data-mode={mode} className="inline-flex h-[30px] items-center gap-1.5 rounded-pill bg-sunken px-3 text-chip text-ink-2">
      <RefreshCw size={14} strokeWidth={1.75} aria-hidden />
      {mode === "polling" ? "Polling" : "Connecting"}
    </span>
  );
}
