"use client";

/**
 * Getting a Drop onto a screen (DESKTOP_AUDIT row 9): "Run it live on a stage" opens /stage/<id>
 * in a new window you can drag to the projector, and the short room link /j/<code> is what
 * phones type. Used in the owner panel and in the Invite sheet.
 */
import { useQuery } from "@tanstack/react-query";
import { Copy, MonitorPlay } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useToast } from "@/components/ui/Toast";

const noop = () => () => {};
const host = () => window.location.host;

export function StageLinks({ dropId }: { dropId: string }) {
  const { toast } = useToast();
  const origin = useSyncExternalStore(noop, host, () => "");
  const code = useQuery({
    queryKey: ["drop-join-code", dropId],
    staleTime: Infinity,
    retry: 2,
    queryFn: async (): Promise<string> => {
      const response = await fetch(`/api/drops/${dropId}/join-code`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("join_code_unavailable");
      return ((await response.json()) as { code: string }).code;
    },
  });
  const room = code.data ? `${origin}/j/${code.data}` : null;
  return (
    <div data-testid="stage-links" className="flex flex-col gap-2">
      <a href={`/stage/${dropId}`} target="_blank" rel="noopener" data-testid="stage-open"
        className="inline-flex h-11 items-center justify-center gap-2 rounded-pill bg-sunken px-4 text-chip font-semibold shadow-[inset_0_0_0_1px_var(--line-2)] active:scale-[0.97]">
        <MonitorPlay size={16} strokeWidth={1.75} aria-hidden /> Run it live on a stage
      </a>
      <p className="text-caption text-ink-2">Opens in a new window: drag it to the projector and press F for full screen.</p>
      <div className="flex min-h-11 items-center justify-between gap-2 rounded-field bg-sunken px-3 py-1.5 shadow-[inset_0_0_0_1px_var(--line)]">
        <span className="min-w-0">
          <span className="block text-[0.625rem] font-bold uppercase leading-[13px] tracking-[0.09em] text-ink-2">Room link</span>
          <span data-testid="stage-room-link" className="block truncate font-mono text-mono">{room ?? (code.isError ? "Not available right now" : "…")}</span>
        </span>
        <button type="button" disabled={!room} aria-label="Copy the room link" data-testid="stage-room-copy"
          onClick={() => { if (code.data) void navigator.clipboard?.writeText(`${window.location.origin}/j/${code.data}`).then(() => toast("Room link copied."), () => {}); }}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill text-ink disabled:text-ink-3">
          <Copy size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
    </div>
  );
}
