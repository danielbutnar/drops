"use client";

/**
 * The owner's Run panel on their own Drop page (PRODUCT_MODEL §4.2, §5 "Run panel"): the counts,
 * one next step in Volt (the only Volt in the panel), the secondary steps, the quality bar switch,
 * the held-for-review queue with approve or hide, Run it live (the stage and the room link) and
 * See insights. Every irreversible step goes through the caller's confirm dialog, which names its
 * consequence.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { BarChart3, Check, EyeOff, Lock } from "lucide-react";
import { useState, type ReactNode } from "react";
import { formatCount } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ClipButton } from "@/clip/ClipButton";
import { InviteButton } from "@/clip/InviteButton";
import type { DropStatusInfo, OwnerStep } from "@/drops/clarity";
import { StageLinks } from "@/drops/components/StageLinks";
import { QUALITY_BARS, QUALITY_COPY, qualityBar, type QualityBar } from "@/drops/quality";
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

      {drop.status === "live" || drop.status === "draft" ? <QualitySwitch drop={drop} /> : null}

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

/**
 * The quality bar on a live Drop (owner only; set_drop_quality_bar checks it). A switch applies to
 * new entries: what is in stays in, and held entries stay in the queue below.
 */
function QualitySwitch({ drop }: { drop: DropWithOwner }) {
  const queryClient = useQueryClient();
  const action = useOwnerAction(drop.id);
  const { toast, toastError } = useToast();
  const saved = qualityBar(drop.config);
  // The bar being saved and the one it replaces: it shows until the refetched Drop catches up.
  const [choosing, setChoosing] = useState<{ bar: QualityBar; from: QualityBar } | null>(null);
  if (choosing && choosing.from !== saved) setChoosing(null);
  const current = choosing && choosing.from === saved ? choosing.bar : saved;
  const choose = (bar: QualityBar) => {
    if (bar === current || action.isPending) return;
    setChoosing({ bar, from: saved });
    action.mutate({ kind: "quality_bar", bar }, {
      onSuccess: () => {
        toast(`Quality bar: ${QUALITY_COPY[bar].label}. It applies to new entries.`);
        void queryClient.invalidateQueries({ queryKey: ["drop", drop.id] });
      },
      onError: (error) => { setChoosing(null); toastError(error); },
    });
  };
  return (
    <div data-testid="run-quality" data-bar={saved} className="flex flex-col gap-2 border-t border-line pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-micro uppercase text-ink-2">Quality bar</h3>
        <span className="text-caption text-ink-3">Applies to new entries</span>
      </div>
      <div role="radiogroup" aria-label="Quality bar" className="grid grid-cols-3 gap-2">
        {QUALITY_BARS.map((bar) => {
          const on = current === bar;
          return (
            <button key={bar} type="button" role="radio" aria-checked={on} disabled={action.isPending}
              onClick={() => choose(bar)} data-testid={`run-quality-${bar}`}
              className={clsx("min-h-11 rounded-field px-2 text-label hover:bg-raised disabled:opacity-60",
                on ? "bg-raised shadow-[inset_0_0_0_1.5px_var(--ink-2)]" : "bg-sunken text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]")}>
              {QUALITY_COPY[bar].label}
            </button>
          );
        })}
      </div>
      <p className="text-caption text-ink-2" data-testid="run-quality-explainer">{QUALITY_COPY[current].explainer}</p>
    </div>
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
  const curated = qualityBar(drop.config) === "curated";
  return (
    <div data-testid="run-held" className="flex flex-col gap-2 border-t border-line pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-micro uppercase text-ink-2">Held for review</h3>
        <span data-testid="run-held-count" className={clsx("nums rounded-pill px-2.5 py-0.5 text-label",
          list.length > 0 ? "bg-raised text-ink shadow-[inset_0_0_0_1.5px_var(--ink-2)]" : "text-ink-3")}>
          {list.length === 0 ? "0" : `${list.length >= 20 ? "20+" : list.length} waiting`}
        </span>
      </div>
      {list.length === 0 ? (
        <p className="text-caption text-ink-2">
          {curated
            ? "Nothing waiting. On Curated, every new entry waits here until you approve it."
            : "Nothing waiting. The safety check holds entries it isn’t sure about; they show here."}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((e) => (
            <li key={e.id} data-testid="run-held-entry" className="flex flex-col gap-2 rounded-field bg-sunken px-3 py-2.5">
              {/* The whole entry, so the owner can judge it (Curated) before approving. */}
              <p className="line-clamp-3 break-words text-body">{entryText(drop.type, e.payload) || "An entry"}</p>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" loading={action.isPending} onClick={() => decide(e.id, false)} data-testid="run-held-approve" icon={<Check size={16} strokeWidth={2} aria-hidden />}>Approve</Button>
                <Button size="sm" variant="tertiary" loading={action.isPending} onClick={() => decide(e.id, true)} data-testid="run-held-hide" icon={<EyeOff size={16} strokeWidth={1.75} aria-hidden />}>Hide</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
