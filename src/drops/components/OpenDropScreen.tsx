"use client";

import clsx from "clsx";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ScreenHeader } from "@/components/shell/AppFrame";
import { Segmented } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { dropTypes } from "@/drops/registry";
import { DEFAULT_RULES, buildTerms, defaultDecision, type Decision, type DropRules } from "@/drops/rules";
import type { DropSuggestion, RegisteredDropType } from "@/drops/types/types";
import { useOpenDrop } from "@/lib/api/drops";
import { useSession } from "@/lib/auth/session";

const DURATIONS = [
  { value: "1", label: "1 hour" }, { value: "24", label: "1 day" }, { value: "72", label: "3 days" }, { value: "168", label: "7 days" },
] as const;
type Hours = (typeof DURATIONS)[number]["value"];

const DECISION_LABELS: Record<Decision, { label: string; hint: string }> = {
  crowd: { label: "Fans decide", hint: "The most-voted entry wins when you close." },
  artist_pick: { label: "I pick", hint: "Fans vote a shortlist; you pick the winner from it." },
  live_final: { label: "Live final", hint: "You start a final on the top entries: one vote each, split hidden until close." },
};

const field = "rounded-field bg-surface px-4 text-body shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none";

type Draft = {
  title: string; brief: string; config: Record<string, unknown>;
  hours: Hours; decision: Decision; reward: string; credit: string; remix: boolean;
};

function draftFrom(suggestion: DropSuggestion<Record<string, unknown>>, ownerKind: string): Draft {
  return {
    title: suggestion.title, brief: suggestion.brief, config: suggestion.config, hours: "24",
    decision: suggestion.rules.decision ?? defaultDecision(ownerKind),
    reward: suggestion.rules.rewards?.[0]?.label ?? "",
    credit: suggestion.rules.credit ?? DEFAULT_RULES.credit,
    remix: suggestion.rules.remix_allowed ?? true,
  };
}

/** Open a Drop: pick a type, start from a suggestion, set the deal, publish. Anyone can. */
export function OpenDropScreen() {
  const router = useRouter();
  const { profile } = useSession();
  const { toast, toastError } = useToast();
  const open = useOpenDrop();
  const [type, setType] = useState<RegisteredDropType | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const ownerKind = profile?.kind ?? "fan";

  if (dropTypes.length === 0) {
    return <div className="px-gutter py-6"><EmptyState title="No Drop types are available yet" body="They are added to the registry one by one." /></div>;
  }

  if (!type) {
    return (
      <div className="flex flex-col gap-4">
        <ScreenHeader title="Open a Drop" caption="What do you want people to make with you?" />
        <ul className="flex flex-col gap-2 px-gutter">
          {dropTypes.map((t) => (
            <li key={t.key}>
              <button type="button" data-testid="open-type" data-type={t.key} onClick={() => setType(t)} className="flex min-h-[72px] w-full items-center gap-3 rounded-field bg-surface p-3 text-left shadow-1">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-well bg-sunken"><t.icon size={22} strokeWidth={1.75} aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-heading">{t.label}</span>
                  <span className="block text-caption text-ink-2">{t.blurb}</span>
                </span>
                <ChevronRight size={22} strokeWidth={1.75} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const back = (
    <button type="button" aria-label="Back" onClick={() => (draft ? setDraft(null) : setType(null))} className="mx-gutter mt-2 flex h-10 w-10 items-center justify-center rounded-pill bg-surface shadow-1">
      <ArrowLeft size={22} strokeWidth={1.75} aria-hidden />
    </button>
  );

  if (!draft) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <ScreenHeader title={type.label} caption="Start from an idea. You can change every word." />
        <ul className="flex flex-col gap-2 px-gutter">
          {type.suggestions.map((s) => (
            <li key={s.title}>
              <button type="button" data-testid="open-suggestion" onClick={() => setDraft(draftFrom(s, ownerKind))} className="flex w-full flex-col gap-1 rounded-field bg-surface p-4 text-left shadow-1">
                <span className="font-serif text-heading">{s.title}</span>
                <span className="text-body text-ink-2">{s.brief}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const config = type.configSchema.safeParse(draft.config);
  const rules: Partial<DropRules> = {
    decision: draft.decision,
    remix_allowed: draft.remix,
    credit: draft.credit.trim() === "" ? DEFAULT_RULES.credit : draft.credit.trim(),
    rewards: draft.reward.trim() === "" ? [] : [{ label: draft.reward.trim(), kind: "custom", shared_along_chain: false }],
  };
  const valid = draft.title.trim().length >= 3 && draft.brief.trim().length >= 10 && config.success;
  const terms = buildTerms({ ownerName: profile?.display_name ?? "the owner", context: "the result of this Drop", rules: { ...DEFAULT_RULES, ...rules } });

  const publish = () => {
    if (!config.success) return;
    open.mutate(
      { type: type.key, title: draft.title.trim(), brief: draft.brief.trim(), config: config.data, rules, closesAt: null, closesInHours: Number(draft.hours) },
      { onSuccess: (drop) => { toast("Your Drop is live."); router.push(`/d/${drop.id}`); }, onError: toastError },
    );
  };

  return (
    <div className="flex flex-col gap-4 pb-6" data-testid="open-form">
      {back}
      <ScreenHeader title="Set the deal" caption="Everyone sees this before they enter." />
      <div className="flex flex-col gap-4 px-gutter">
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Title</span>
          <input value={draft.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} data-testid="open-title" className={clsx(field, "h-14 font-serif text-quote")} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">The ask</span>
          <textarea rows={3} maxLength={400} value={draft.brief} onChange={(e) => set({ brief: e.target.value })} data-testid="open-brief" className={clsx(field, "resize-none py-3")} />
        </label>

        <type.ConfigEditor value={draft.config} onChange={(next) => set({ config: next })} />
        {!config.success ? <p className="text-caption text-warn">Fill in every option before publishing.</p> : null}

        <div className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Open for</span>
          <Segmented label="Open for" value={draft.hours} onChange={(hours) => set({ hours })} options={DURATIONS.map((d) => ({ value: d.value, label: d.label }))} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Who decides</span>
          <Segmented label="Who decides" value={draft.decision} onChange={(decision) => set({ decision })} options={(Object.keys(DECISION_LABELS) as Decision[]).map((d) => ({ value: d, label: DECISION_LABELS[d].label, testId: `open-decision-${d}` }))} />
          <span className="text-caption text-ink-2">{DECISION_LABELS[draft.decision].hint}</span>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">What the winner gets (optional)</span>
          <input value={draft.reward} maxLength={120} onChange={(e) => set({ reward: e.target.value })} data-testid="open-reward" className={clsx(field, "h-14")} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">The credit line</span>
          <input value={draft.credit} maxLength={200} onChange={(e) => set({ credit: e.target.value })} data-testid="open-credit" className={clsx(field, "h-14")} />
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={draft.remix} onChange={(e) => set({ remix: e.target.checked })} className="h-6 w-6 accent-[var(--ink)]" />
          <span className="text-body">Fans may remix each other (credit follows the chain)</span>
        </label>
        <details className="rounded-field bg-sunken px-4 py-3">
          <summary className="cursor-pointer text-chip">The terms fans will accept</summary>
          <p className="mt-2 text-caption text-ink-2">{terms}</p>
        </details>
        <Button block loading={open.isPending} disabled={!valid} onClick={publish} data-testid="open-publish">Publish Drop</Button>
      </div>
    </div>
  );
}
