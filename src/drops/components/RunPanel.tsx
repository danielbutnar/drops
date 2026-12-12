"use client";

/**
 * The owner's Run panel on their own Drop page (PRODUCT_MODEL §4.2, §5 "Run panel"): the counts,
 * one next step in Volt (the only Volt in the panel), the secondary steps, the held-for-review
 * queue with approve or hide, Run it live (the stage and the room link) and See insights. Every
 * irreversible step goes through the caller's confirm dialog, which names its consequence.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Check, EyeOff, Lock } from "lucide-react";
import type { ReactNode } from "react";
import { formatCount } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ClipButton } from "@/clip/ClipButton";
import { InviteButton } from "@/clip/InviteButton";
import type { DropStatusInfo, OwnerStep } from "@/drops/clarity";
import { StageLinks } from "@/drops/components/StageLinks";
import { entryText } from "@/drops/registry";
import { useOwnerAction } from "@/lib/api/drops";
import { getSupabase } from "@/lib/supabase/browser";
import type { DropWithOwner } from "@/lib/types";

type Props = {
  drop: DropWithOwner;
  clarity: DropStatusInfo;
  counts: { fans: number; entries: number; remixes: number; votes: number };
  /** Runs a step that is not a link or the share kit (close, start final, pick, make real, share the winner). */
  onStep: (step: OwnerStep) => void;
  /** Lock entries now (voting goes on); shown while entries are open. */
  onLock?: () => void;
  pending: boolean;
  /** Extra owner tools from other slices (the video cover). */
  extra?: ReactNode;
};

const insightsHref = (drop: DropWithOwner) => `/insights?as=${encodeURIComponent(drop.owner.handle)}&drop=${drop.id}`;

export function RunPanel({ drop, clarity, counts, onStep, onLock, pending, extra }: Props) {
  const running = drop.status === "live" || drop.status === "finalists";
  const next = clarity.owner;
  return (
    <section id="run" aria-label="Run your Drop" data-testid="owner-controls"
      className="flex scroll-mt-20 flex-col gap-4 rounded-card bg-surface p-4 shadow-[inset_0_0_0_1.5px_var(--line-2)] lg:sticky lg:top-20 lg:col-start-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-serif text-heading">Run your Drop</h2>
        <span className="text-caption text-ink-3">Only you see this</span>
      </div>

      <RunCounts counts={counts} />

      {/* The one next step: the only Volt in the panel. */}
      <div data-testid="run-next" data-step={next.step}>
        {next.step === "share" ? (
          <InviteButton drop={drop} primary label={next.label} />
        ) : next.step === "share_winner" && drop.winner_entry_id ? (
          <ClipButton entryId={drop.winner_entry_id} label={next.label} variant="primary" size="lg" block winner />
        ) : next.step === "insights" ? (
          <LinkButton href={insightsHref(drop)} block data-testid="run-next-button" icon={<BarChart3 size={18} strokeWidth={1.75} aria-hidden />}>{next.label}</LinkButton>
        ) : (
          <Button block loading={pending} onClick={() => onStep(next.step)} data-testid={next.step === "make_real" ? "drop-made-real" : "run-next-button"}>{next.label}</Button>
        )}
      </div>

      {next.more.length > 0 || (running && onLock) || extra ? (
        <div className="flex flex-wrap gap-2">
          {next.more.map((m) => m.step === "insights" ? (
            <LinkButton key={m.step} href={insightsHref(drop)} size="sm" variant="secondary" data-testid="drop-insights" icon={<BarChart3 size={16} strokeWidth={1.75} aria-hidden />}>{m.label}</LinkButton>
          ) : (
            <Button key={m.step} size="sm" variant="secondary" loading={pending} onClick={() => onStep(m.step)} data-testid={m.step === "start_final" ? "final-start" : m.step === "close" ? "drop-close" : `run-${m.step}`}>{m.label}</Button>
          ))}
          {running && onLock ? (
            <Button size="sm" variant="tertiary" loading={pending} onClick={onLock} data-testid="entries-lock" icon={<Lock size={16} strokeWidth={1.75} aria-hidden />}>Lock entries</Button>
          ) : null}
          {extra}
        </div>
      ) : null}

      <HeldQueue drop={drop} />

      {running ? (
        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <h3 className="text-micro uppercase text-ink-2">Run it live</h3>
          <StageLinks dropId={drop.id} />
        </div>
      ) : null}
    </section>
  );
}

function RunCounts({ counts }: { counts: Props["counts"] }) {
  const cells: [string, number][] = [["Fans in", counts.fans], ["Entries", counts.entries], ["Remixes", counts.remixes], ["Votes", counts.votes]];
  return (
    <dl data-testid="run-counts" className="grid grid-cols-4 gap-2">
      {cells.map(([k, v]) => (
        <div key={k} className="flex min-w-0 flex-col rounded-field bg-sunken px-2 py-2">
          <dd className="nums truncate font-serif text-[1.25rem] font-semibold leading-6">{formatCount(v, { compact: true })}</dd>
          <dt className="truncate text-[0.6875rem] leading-4 text-ink-2">{k}</dt>
        </div>
      ))}
    </dl>
  );
}

type HeldEntry = { id: string; payload: unknown; created_at: string };

/** Entries the safety check held (status pending): approve publishes, hide keeps them out. */
function HeldQueue({ drop }: { drop: DropWithOwner }) {
  const queryClient = useQueryClient();
  const action = useOwnerAction(drop.id);
  const { toast, toastError } = useToast();
  const held = useQuery({
    queryKey: ["drop", drop.id, "held"],
    queryFn: async (): Promise<HeldEntry[]> => {
      const { data, error } = await getSupabase().from("entries").select("id, payload, created_at")
        .eq("drop_id", drop.id).eq("status", "pending").order("created_at", { ascending: true }).limit(20);
      if (error) throw error;
      return (data ?? []) as HeldEntry[];
    },
    staleTime: 15_000,
  });
  const list = held.data ?? [];
  const decide = (entryId: string, hidden: boolean) => action.mutate({ kind: "hide_entry", entryId, hidden }, {
    onSuccess: () => {
      toast(hidden ? "Hidden. It stays out of the Drop." : "Approved. It's in the Drop now.");
      void queryClient.invalidateQueries({ queryKey: ["drop", drop.id] });
    },
    onError: toastError,
  });
  return (
    <div data-testid="run-held" className="flex flex-col gap-2 border-t border-line pt-4">
      <h3 className="text-micro uppercase text-ink-2">Held for review ({list.length})</h3>
      {list.length === 0 ? (
        <p className="text-caption text-ink-2">Nothing waiting. The safety check holds entries it isn&rsquo;t sure about; they show here.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((e) => (
            <li key={e.id} data-testid="run-held-entry" className="flex items-center gap-2 rounded-field bg-sunken px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-body">{entryText(drop.type, e.payload) || "An entry"}</span>
              <Button size="sm" variant="secondary" loading={action.isPending} onClick={() => decide(e.id, false)} data-testid="run-held-approve" icon={<Check size={16} strokeWidth={2} aria-hidden />}>Approve</Button>
              <Button size="sm" variant="tertiary" loading={action.isPending} onClick={() => decide(e.id, true)} data-testid="run-held-hide" icon={<EyeOff size={16} strokeWidth={1.75} aria-hidden />}>Hide</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
