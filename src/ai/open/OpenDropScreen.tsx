"use client";

import clsx from "clsx";
import { AlertTriangle, ArrowLeft, Bookmark, ChevronRight, FileText, Gift, Loader2, PenLine, Plus, Sparkles, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { StickyBar } from "@/components/shell/AppFrame";
import { useAuthSheet } from "@/components/shell/AuthSheet";
import { Avatar, Chip, Segmented } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { dropTypes, getDropType } from "@/drops/registry";
import { DEFAULT_RULES, buildTerms, defaultDecision, type Decision, type DropRules, type RewardKind } from "@/drops/rules";
import type { DropSuggestion, RegisteredDropType } from "@/drops/types/types";
import { AiRouteError, useDraftDrop, usePublishDrop, type DropDraft } from "@/lib/api/ai";
import { useSession } from "@/lib/auth/session";

/**
 * Open a Drop (SPEC §7, R266, C3-28), styled as the Night create sheet (DESIGN §8, mockup C).
 * Two ways in, one form:
 *  - pick a type → a ready-made idea → set the deal → preview with the terms → publish;
 *  - "Describe it in one sentence" → Sonnet drafts the same form (every field editable).
 * Works without AI. The type comes from the URL (?type=); the draft lives in this screen.
 * Publishing runs the moderation check, then open_drop; a hold offers "Save as draft".
 */

const DURATIONS = [
  { value: "1", label: "1 hour" }, { value: "24", label: "1 day" }, { value: "72", label: "3 days" }, { value: "168", label: "7 days" },
] as const;
type Hours = (typeof DURATIONS)[number]["value"];
const VOTES = [{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "3", label: "3" }, { value: "5", label: "5" }] as const;
type Votes = (typeof VOTES)[number]["value"];

const DECISION_LABELS: Record<Decision, { label: string; hint: string }> = {
  crowd: { label: "Fans decide", hint: "The most-voted entry wins when you close, if it reaches the minimum votes." },
  artist_pick: { label: "I pick", hint: "Fans vote a shortlist of 3; you pick the winner from it." },
  live_final: { label: "Live final", hint: "You start a final on the top 3: one vote each, split hidden until close." },
};

const REWARD_KINDS: { value: Exclude<RewardKind, "royalty">; label: string }[] = [
  { value: "credit", label: "Credit" }, { value: "cash", label: "Cash" }, { value: "tickets", label: "Tickets" },
  { value: "merch", label: "Merch" }, { value: "meet", label: "Meet" }, { value: "custom", label: "Other" },
];

type RewardDraft = { id: string; label: string; kind: Exclude<RewardKind, "royalty">; amount: string; shared: boolean };
type Deal = {
  type: string;
  title: string; brief: string; config: Record<string, unknown>;
  hours: Hours; votes: Votes; decision: Decision; threshold: string; allowed: string;
  rewards: RewardDraft[]; credit: string; remix: boolean;
  /** From the one-sentence draft. */
  aiNote: string | null; unofficial: boolean;
};

const field = "w-full rounded-field bg-sunken px-4 text-body text-ink shadow-[inset_0_0_0_1px_var(--line)]";
const sparkKey = "inline-flex h-11 select-none items-center justify-center gap-2 rounded-pill bg-ink px-4 font-display text-[1.0625rem] uppercase leading-none tracking-[0.04em] text-paper transition-transform duration-[120ms] ease-drop active:scale-[0.97] disabled:bg-sunken disabled:text-ink-2";
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()));
const defaultReward = (): RewardDraft => ({ id: newId(), label: "Credit + the Moment", kind: "credit", amount: "", shared: true });

function snapHours(hours: number): Hours {
  const options = DURATIONS.map((d) => Number(d.value));
  const best = options.reduce((a, b) => (Math.abs(b - hours) < Math.abs(a - hours) ? b : a));
  return String(best) as Hours;
}
function snapVotes(votes: number): Votes {
  return (votes >= 5 ? "5" : votes <= 1 ? "1" : votes === 2 ? "2" : "3") as Votes;
}

function rewardsFrom(rules: Partial<DropRules>): RewardDraft[] {
  const list = (rules.rewards ?? [])
    .filter((r) => r.kind !== "royalty")
    .map((r) => ({ id: newId(), label: r.label, kind: r.kind as RewardDraft["kind"], amount: r.amount === undefined ? "" : String(r.amount), shared: r.shared_along_chain }));
  return list.length > 0 ? list : [defaultReward()];
}

function dealFromSuggestion(type: RegisteredDropType, s: DropSuggestion<Record<string, unknown>>, ownerKind: string): Deal {
  return {
    type: type.key, title: s.title, brief: s.brief, config: s.config, hours: "72",
    votes: snapVotes(s.rules.votes_per_user ?? 3), decision: s.rules.decision ?? defaultDecision(ownerKind),
    threshold: String(s.rules.vote_threshold ?? DEFAULT_RULES.vote_threshold), allowed: s.rules.allowed ?? "",
    rewards: rewardsFrom(s.rules), credit: s.rules.credit ?? DEFAULT_RULES.credit, remix: s.rules.remix_allowed ?? true,
    aiNote: null, unofficial: false,
  };
}

function dealFromDraft(type: RegisteredDropType, draft: DropDraft): Deal {
  // The AI's settings must pass the type's own schema; otherwise its keys fill in the
  // type's first ready-made idea, and failing that the idea is used as is.
  const example = type.suggestions[0]?.config ?? {};
  const direct = type.configSchema.safeParse(draft.config ?? {});
  const merged = type.configSchema.safeParse({ ...example, ...(draft.config ?? {}) });
  const config = direct.success ? direct.data : merged.success ? merged.data : example;
  const rewards = draft.rewards.length > 0
    ? draft.rewards.map((r) => ({ id: newId(), label: r.label, kind: r.kind, amount: r.amount ?? "", shared: r.shared_along_chain }))
    : [defaultReward()];
  return {
    type: type.key, title: draft.title,
    brief: draft.names_real_people && !/unofficial/i.test(draft.brief) ? `Unofficial fan Drop. ${draft.brief}` : draft.brief,
    config, hours: snapHours(draft.open_hours), votes: snapVotes(draft.votes_per_user), decision: draft.decision,
    threshold: String(draft.vote_threshold), allowed: draft.allowed, rewards,
    credit: draft.credit || DEFAULT_RULES.credit, remix: true, aiNote: draft.why || null, unofficial: draft.names_real_people,
  };
}

function rulesOf(deal: Deal): Partial<DropRules> {
  const threshold = Number.parseInt(deal.threshold, 10);
  return {
    decision: deal.decision,
    votes_per_user: Number(deal.votes),
    vote_threshold: Number.isFinite(threshold) && threshold >= 0 ? threshold : DEFAULT_RULES.vote_threshold,
    shortlist_size: 3,
    remix_allowed: deal.remix,
    allowed: deal.allowed.trim(),
    credit: deal.credit.trim() === "" ? DEFAULT_RULES.credit : deal.credit.trim(),
    rewards: deal.rewards
      .filter((r) => r.label.trim() !== "")
      .map((r) => ({
        label: r.label.trim(), kind: r.kind, shared_along_chain: r.shared,
        ...(r.amount.trim() !== "" && r.kind !== "credit" ? { amount: r.amount.trim() } : {}),
      })),
  };
}

// --- the sheet frame -------------------------------------------------------------------------------

/** The Night create-sheet frame: surface, radius-28 top, round close, Display title, step tag. */
function SheetFrame({ title, caption, step, onClose, closeLabel, children, testId, bar }: {
  title: string; caption: string; step: string; onClose: () => void; closeLabel: string;
  children: ReactNode; testId?: string; bar?: ReactNode;
}) {
  return (
    <div data-testid={testId} className={clsx("mt-2 min-h-[calc(100dvh-var(--nav-h)-8px)] rounded-t-sheet border-t border-line-2 bg-surface shadow-sheet", bar ? "pb-28" : "pb-6")}>
      <header className="flex items-start gap-3 px-gutter pb-4 pt-4">
        <button type="button" aria-label={closeLabel} onClick={onClose} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-sunken text-ink shadow-1">
          {closeLabel === "Close" ? <X size={20} strokeWidth={1.75} aria-hidden /> : <ArrowLeft size={20} strokeWidth={1.75} aria-hidden />}
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-title uppercase">{title}</h1>
          <p className="text-caption text-ink-2">{caption}</p>
        </div>
        <span className="mt-1 shrink-0 rounded-tag px-2 py-1 font-mono text-mono text-ink-2 shadow-[inset_0_0_0_1.5px_var(--line-2)]">{step}</span>
      </header>
      <div className="flex flex-col gap-5 px-gutter">{children}</div>
      {bar ? <StickyBar>{bar}</StickyBar> : null}
    </div>
  );
}

/** A big field in the style of "YOUR LINE": micro label in Volt while focused, mono counter. */
function BigField({ label, value, max, onChange, multiline = false, testId }: {
  label: string; value: string; max: number; onChange: (value: string) => void; multiline?: boolean; testId: string;
}) {
  return (
    <label className="group flex flex-col gap-1.5 rounded-field bg-sunken p-3 shadow-[inset_0_0_0_1px_var(--line)] focus-within:shadow-ring-volt">
      <span className="flex items-center justify-between">
        <span className="text-micro uppercase text-ink-2 group-focus-within:text-volt">{label}</span>
        <span className="font-mono text-mono text-ink-2">{value.length} / {max}</span>
      </span>
      {multiline ? (
        <textarea rows={4} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId}
          style={{ outline: "none" }} className="resize-none bg-transparent text-body text-ink [field-sizing:content]" />
      ) : (
        <input value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} data-testid={testId}
          style={{ outline: "none" }} className="bg-transparent text-input text-ink" />
      )}
    </label>
  );
}

function SectionHead({ children }: { children: ReactNode }) {
  return <h2 className="font-serif text-heading uppercase">{children}</h2>;
}

// --- the screen ------------------------------------------------------------------------------------

export function OpenDropScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { profile } = useSession();
  const ownerKind = profile?.kind ?? "fan";
  const type = getDropType(params.get("type")) ?? null;
  const [deal, setDeal] = useState<Deal | null>(null);
  const [stage, setStage] = useState<"edit" | "preview">("edit");

  const pickType = (key: string | null) => {
    setDeal(null);
    setStage("edit");
    router.push(key ? `/open?type=${encodeURIComponent(key)}` : "/open");
  };

  if (dropTypes.length === 0) {
    return <div className="px-gutter py-6"><EmptyState title="No Drop types are available yet" body="They are added one by one. Check back in a moment." /></div>;
  }

  if (!type) {
    return <StartStep ownerKind={ownerKind} onClose={() => router.push("/create")} onPick={(key) => pickType(key)} onDrafted={(draft) => {
      const drafted = getDropType(draft.type);
      if (!drafted) return;
      setDeal(dealFromDraft(drafted, draft));
      setStage("edit");
      router.push(`/open?type=${encodeURIComponent(drafted.key)}`);
    }} />;
  }

  if (!deal || deal.type !== type.key) {
    return (
      <SheetFrame testId="open-ideas" title={type.label} caption="Start from an idea. You can change every word." step="1 / 3" onClose={() => pickType(null)} closeLabel="Back">
        <ul className="flex flex-col gap-3">
          {type.suggestions.map((s) => (
            <li key={s.title}>
              <button type="button" data-testid="open-suggestion" onClick={() => setDeal(dealFromSuggestion(type, s, ownerKind))}
                className="flex w-full items-center gap-3 rounded-field bg-paper p-4 text-left shadow-1">
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-heading uppercase">{s.title}</span>
                  <span className="mt-1 block text-body text-ink-2">{s.brief}</span>
                </span>
                <ChevronRight size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-ink-2" />
              </button>
            </li>
          ))}
        </ul>
      </SheetFrame>
    );
  }

  if (stage === "preview") {
    return <PreviewStep type={type} deal={deal} onEdit={() => setStage("edit")} />;
  }
  return <DealStep type={type} deal={deal} onChange={setDeal} onBack={() => setDeal(null)} onPreview={() => setStage("preview")} />;
}

// --- step 1: describe or pick ------------------------------------------------------------------

function StartStep({ onPick, onDrafted, onClose, ownerKind }: { onPick: (key: string) => void; onDrafted: (draft: DropDraft) => void; onClose: () => void; ownerKind: string }) {
  const [sentence, setSentence] = useState("");
  const draft = useDraftDrop();
  const error = draft.error instanceof AiRouteError ? draft.error.friendly : draft.error ? "The drafting helper is resting — pick a type below and fill it in yourself." : null;
  const ready = sentence.trim().length >= 8;

  const submit = () => {
    if (!ready || draft.isPending) return;
    draft.mutate(
      {
        sentence: sentence.trim(),
        types: dropTypes.map((t) => ({ key: t.key, label: t.label, blurb: t.blurb, example: t.suggestions[0]?.config ?? {} })),
      },
      { onSuccess: onDrafted },
    );
  };

  return (
    <SheetFrame title="Open a Drop" caption="Ask your fans to make something with you. Anyone can open one." step="1 / 3" onClose={onClose} closeLabel="Close">
      <section className="spark-border flex flex-col gap-3 rounded-card p-4" aria-label="Describe it in one sentence">
        <span className="flex items-center justify-between">
          <span className="text-micro uppercase text-ink">Describe it in one sentence</span>
          <span className="text-micro uppercase text-ink-2">AI-drafted</span>
        </span>
        <textarea rows={3} maxLength={400} value={sentence} onChange={(e) => setSentence(e.target.value)} data-testid="open-describe"
          aria-label="Describe your Drop in one sentence"
          className={clsx(field, "resize-none py-3 text-quote")}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} />
        <span className="text-caption text-ink-2">
          {ownerKind === "fan"
            ? "For example: “Let my followers name the mixtape I drop in March; the winner gets a shout-out.”"
            : "For example: “Fans write the last line of verse 2 of my new ballad; I pick from the top 3.”"}
        </span>
        {error ? <p role="alert" className="flex items-start gap-2 text-caption text-warn"><AlertTriangle size={16} aria-hidden className="mt-px shrink-0" />{error}</p> : null}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={sparkKey} disabled={!ready || draft.isPending} onClick={submit} data-testid="open-draft" aria-busy={draft.isPending || undefined}>
            {draft.isPending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Sparkles size={16} aria-hidden />}
            {draft.isPending ? "Drafting" : "Draft it"}
          </button>
          <span className="min-w-0 flex-1 text-caption text-ink-2">Only your sentence goes to Claude. You edit everything before it goes live.</span>
        </div>
      </section>

      <section className="flex flex-col gap-3" aria-label="Pick what fans make">
        <SectionHead>Or pick what fans make</SectionHead>
        <ul className="flex flex-col gap-2">
          {dropTypes.map((t) => (
            <li key={t.key}>
              <button type="button" data-testid="open-type" data-type={t.key} onClick={() => onPick(t.key)}
                className="flex min-h-[72px] w-full items-center gap-3 rounded-field bg-paper p-3 text-left shadow-1">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-well bg-raised"><t.icon size={22} strokeWidth={1.75} aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-heading uppercase">{t.label}</span>
                  <span className="block text-caption text-ink-2">{t.blurb}</span>
                </span>
                <ChevronRight size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-ink-2" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </SheetFrame>
  );
}

// --- step 2: the deal ----------------------------------------------------------------------------

function DealStep({ type, deal, onChange, onBack, onPreview }: {
  type: RegisteredDropType; deal: Deal; onChange: (deal: Deal) => void; onBack: () => void; onPreview: () => void;
}) {
  const set = (patch: Partial<Deal>) => onChange({ ...deal, ...patch });
  const setReward = (id: string, patch: Partial<RewardDraft>) => set({ rewards: deal.rewards.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const config = type.configSchema.safeParse(deal.config);
  const threshold = Number.parseInt(deal.threshold, 10);
  const problems = [
    deal.title.trim().length < 3 ? "Give it a title (3 characters or more)." : null,
    deal.brief.trim().length < 10 ? "Say what you're asking for in the brief." : null,
    !config.success ? `Finish the ${type.label.toLowerCase()} settings.` : null,
    !Number.isFinite(threshold) || threshold < 0 ? "Minimum votes must be a number." : null,
  ].filter((p): p is string => p !== null);

  return (
    <SheetFrame testId="open-form" title="Set the deal" caption={`${type.label} · everyone sees this before they enter`} step="2 / 3" onClose={onBack} closeLabel="Back"
      bar={<Button block disabled={problems.length > 0} onClick={onPreview} data-testid="open-preview">Preview the Drop</Button>}>
      {deal.aiNote ? (
        <p data-testid="open-ai-note" className="spark-border flex items-start gap-2 rounded-field p-3 text-caption text-ink-2">
          <Sparkles size={16} aria-hidden className="mt-px shrink-0 text-ink" />
          <span><span className="font-semibold text-ink">Drafted by AI, yours to edit.</span> {deal.aiNote}</span>
        </p>
      ) : null}
      {deal.unofficial ? (
        <p className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">It names real people or brands, so it is labelled &ldquo;Unofficial fan Drop&rdquo;. Keep it respectful: no claims on their behalf.</p>
      ) : null}

      <BigField label="Title" value={deal.title} max={80} onChange={(title) => set({ title })} testId="open-title" />
      <BigField label="The ask" value={deal.brief} max={400} onChange={(brief) => set({ brief })} multiline testId="open-brief" />

      <section className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-1" aria-label={`${type.label} settings`}>
        <SectionHead>{type.label}</SectionHead>
        <type.ConfigEditor value={deal.config} onChange={(next) => set({ config: next })} />
      </section>

      <section className="flex flex-col gap-4 rounded-card bg-paper p-4 shadow-1" aria-label="Rules">
        <SectionHead>Rules</SectionHead>
        <div className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Open for</span>
          <Segmented label="Open for" value={deal.hours} onChange={(hours) => set({ hours })} options={DURATIONS.map((d) => ({ value: d.value, label: d.label, testId: `open-hours-${d.value}` }))} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Votes per fan</span>
          <Segmented label="Votes per fan" value={deal.votes} onChange={(votes) => set({ votes })} options={VOTES.map((v) => ({ value: v.value, label: v.label, testId: `open-votes-${v.value}` }))} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Who decides</span>
          <Segmented label="Who decides" value={deal.decision} onChange={(decision) => set({ decision })} options={(Object.keys(DECISION_LABELS) as Decision[]).map((d) => ({ value: d, label: DECISION_LABELS[d].label, testId: `open-decision-${d}` }))} />
          <span className="text-caption text-ink-2">{DECISION_LABELS[deal.decision].hint}</span>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Minimum votes for a winner</span>
          <input inputMode="numeric" pattern="[0-9]*" value={deal.threshold} onChange={(e) => set({ threshold: e.target.value.replace(/[^0-9]/g, "").slice(0, 6) })}
            data-testid="open-threshold" className={clsx(field, "h-12 font-mono")} />
          <span className="text-caption text-ink-2">Below this, the Drop closes without a winner and says so.</span>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">What&rsquo;s allowed (optional)</span>
          <input value={deal.allowed} maxLength={300} onChange={(e) => set({ allowed: e.target.value })} data-testid="open-allowed" className={clsx(field, "h-12")} />
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={deal.remix} onChange={(e) => set({ remix: e.target.checked })} className="h-6 w-6 shrink-0 accent-[var(--volt)]" data-testid="open-remix" />
          <span className="text-body">Fans may remix each other (credit follows the chain)</span>
        </label>
      </section>

      <section className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-1" aria-label="Rewards">
        <SectionHead>What the winner gets</SectionHead>
        <ul className="flex flex-col gap-3">
          {deal.rewards.map((r, index) => (
            <li key={r.id} data-testid="open-reward-row" className="flex flex-col gap-2 rounded-field bg-surface p-3 shadow-1">
              <div className="flex items-center gap-2">
                <input value={r.label} maxLength={120} aria-label={`Reward ${index + 1}`} onChange={(e) => setReward(r.id, { label: e.target.value })}
                  data-testid="open-reward" className={clsx(field, "h-12 min-w-0 flex-1")} />
                <button type="button" aria-label={`Remove reward ${index + 1}`} onClick={() => set({ rewards: deal.rewards.filter((x) => x.id !== r.id) })}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-sunken text-ink">
                  <X size={18} strokeWidth={1.75} aria-hidden />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select value={r.kind} aria-label={`Reward ${index + 1} kind`} onChange={(e) => setReward(r.id, { kind: e.target.value as RewardDraft["kind"] })}
                  className="h-11 rounded-pill bg-sunken px-3 text-chip text-ink shadow-[inset_0_0_0_1px_var(--line)]">
                  {REWARD_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
                {r.kind !== "credit" ? (
                  <input value={r.amount} maxLength={30} aria-label={`Reward ${index + 1} amount`} placeholder="Amount, e.g. €400"
                    onChange={(e) => setReward(r.id, { amount: e.target.value })} className={clsx(field, "h-11 w-40")} />
                ) : null}
                <label className="flex min-h-11 items-center gap-2 text-caption text-ink-2">
                  <input type="checkbox" checked={r.shared} onChange={(e) => setReward(r.id, { shared: e.target.checked })} className="h-5 w-5 accent-[var(--volt)]" />
                  Shared along the remix chain
                </label>
              </div>
            </li>
          ))}
        </ul>
        {deal.rewards.length === 0 ? <p className="text-caption text-ink-2">No prize: the winner gets the credit and the Moment.</p> : null}
        {deal.rewards.length < 4 ? (
          <button type="button" onClick={() => set({ rewards: [...deal.rewards, { id: newId(), label: "", kind: "custom", amount: "", shared: false }] })}
            data-testid="open-reward-add" className="inline-flex h-11 items-center gap-2 self-start rounded-pill bg-sunken px-4 text-chip text-ink shadow-[inset_0_0_0_1px_var(--line-2)]">
            <Plus size={16} aria-hidden /> Add a reward
          </button>
        ) : null}
        <p className="text-caption text-ink-2">You fund and deliver rewards; Drops never holds money. A credit split along a remix chain is not a songwriting share.</p>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">The credit line (use @handle for the winner)</span>
          <input value={deal.credit} maxLength={200} onChange={(e) => set({ credit: e.target.value })} data-testid="open-credit" className={clsx(field, "h-12")} />
        </label>
      </section>

      {problems.length > 0 ? (
        <ul className="flex flex-col gap-1" aria-label="Still to do">
          {problems.map((p) => <li key={p} className="flex items-start gap-2 text-caption text-warn"><AlertTriangle size={16} aria-hidden className="mt-px shrink-0" />{p}</li>)}
        </ul>
      ) : null}
    </SheetFrame>
  );
}

// --- step 3: preview, terms, publish -------------------------------------------------------------

/** Rewards that promise something to a person (anything but the credit). */
function hasPrize(rules: Partial<DropRules>): boolean {
  return (rules.rewards ?? []).some((r) => r.kind !== "credit");
}

function PreviewStep({ type, deal, onEdit }: { type: RegisteredDropType; deal: Deal; onEdit: () => void }) {
  const router = useRouter();
  const { profile, isGuest } = useSession();
  const sheet = useAuthSheet();
  const { toast, toastError } = useToast();
  const publish = usePublishDrop();
  const [ownerTerms, setOwnerTerms] = useState(false);
  // null = not held; "blocklist" = words Drops never publishes (the database refuses even a draft).
  const [held, setHeld] = useState<string | null>(null);
  const draftable = held !== null && held !== "blocklist";
  const rules = rulesOf(deal);
  const fullRules: DropRules = { ...DEFAULT_RULES, ...rules };
  const ownerName = profile?.display_name ?? "You";
  const duration = DURATIONS.find((d) => d.value === deal.hours)?.label ?? "3 days";
  const terms = buildTerms({ ownerName, context: "the result of this Drop", rules: fullRules });
  const config = type.configSchema.safeParse(deal.config);
  // Cash, tickets, merch and meet-ups are promises to people: a guest account can't make them.
  const needsFullAccount = isGuest && hasPrize(rules);
  const ready = config.success && ownerTerms && !needsFullAccount;

  const go = (asDraft: boolean) => {
    if (!config.success || !ready) return;
    publish.mutate(
      { type: type.key, title: deal.title.trim(), brief: deal.brief.trim(), config: config.data, rules, closesInHours: Number(deal.hours), asDraft, ownerTerms },
      {
        onSuccess: (result) => {
          if (result.held) { setHeld(result.category ?? "hold"); return; }
          if (asDraft) { toast("Saved as a private draft. It needs a quick check before it can go live."); router.push("/"); return; }
          toast("Your Drop is live.");
          router.push(`/d/${result.drop.id}`);
        },
        onError: toastError,
      },
    );
  };

  return (
    <SheetFrame testId="open-preview-step" title="Preview" caption="This is what fans see before they enter." step="3 / 3" onClose={onEdit} closeLabel="Back"
      bar={
        <div className="flex items-center gap-3">
          {draftable ? (
            <button type="button" aria-label="Save as a private draft" onClick={() => go(true)} disabled={publish.isPending || !ready} data-testid="open-save-draft"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-pill bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--line)]">
              <Bookmark size={22} strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
          <Button block loading={publish.isPending} disabled={!ready || held !== null} onClick={() => go(false)} data-testid="open-publish">Publish Drop</Button>
        </div>
      }>
      <article data-type={type.key} className="overflow-hidden rounded-card shadow-1">
        <header className="art flex min-h-[240px] flex-col justify-between">
          <div className="flex justify-end px-4 pt-3"><Chip tone="art">{type.label}</Chip></div>
          <div className="scrim-b px-4 pb-5 pt-12">
            <span className="mb-2 flex items-center gap-2">
              <Avatar name={ownerName} avatar={profile?.avatar} size={32} />
              <span className="text-label">{ownerName}</span>
            </span>
            <h2 data-testid="open-preview-title" className="font-serif text-display uppercase [text-wrap:balance]">{deal.title.trim()}</h2>
            <p className="mt-2 text-body">{deal.brief.trim()}</p>
          </div>
        </header>
        <div className="flex flex-col gap-3 bg-paper p-4">
          <p className="font-mono text-mono text-ink-2">
            {duration} · {fullRules.votes_per_user} {fullRules.votes_per_user === 1 ? "vote" : "votes"} each · {DECISION_LABELS[fullRules.decision].label.toLowerCase()} · min {fullRules.vote_threshold} votes{fullRules.remix_allowed ? " · remixes on" : ""}
          </p>
          <section aria-label="What you get" className="flex flex-col gap-2">
            <h3 className="font-serif text-heading uppercase">What you get</h3>
            <div data-testid="open-preview-rewards" className="flex flex-col divide-y divide-line rounded-field bg-surface shadow-1">
              <Row icon={<Gift size={18} strokeWidth={1.75} aria-hidden />} caption="Reward">
                {fullRules.rewards.length === 0 ? "Credit and the Moment" : fullRules.rewards.map((r) => (r.amount ? `${r.label} (${r.amount})` : r.label)).join(" · ")}
              </Row>
              <Row icon={<PenLine size={18} strokeWidth={1.75} aria-hidden />} caption="Credit">
                &ldquo;{fullRules.credit}&rdquo;
              </Row>
              <Row icon={<FileText size={18} strokeWidth={1.75} aria-hidden />} caption="Terms">
                Fans stay named as authors; you get a non-exclusive licence for the winner.
              </Row>
            </div>
          </section>
          {fullRules.allowed ? <p className="text-caption text-ink-2"><span className="font-semibold text-ink">Allowed:</span> {fullRules.allowed}</p> : null}
          <details className="rounded-field bg-sunken px-4 py-3" open>
            <summary className="cursor-pointer text-chip">The terms fans accept</summary>
            <p data-testid="open-terms" className="mt-2 text-caption text-ink-2">{terms}</p>
          </details>
        </div>
      </article>

      <section aria-label="Owner terms" className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-1">
        <h3 className="font-serif text-heading uppercase">Your side of the deal</h3>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-caption text-ink-2">
          <li>You fund and deliver every reward listed above to the winner{fullRules.rewards.some((r) => r.shared_along_chain) ? " and, where marked, along the remix chain" : ""}. Drops never holds money.</li>
          <li>You credit the winner exactly as promised: &ldquo;{fullRules.credit}&rdquo;.</li>
          <li>You use the winning entry only within the licence fans grant, and you speak only for yourself: no claims on behalf of artists or brands you don&rsquo;t represent.</li>
          <li>You read entries for offence and hide what breaks the rules; you never pick against the rules you set.</li>
        </ul>
        <label className="flex min-h-11 items-start gap-3">
          <input type="checkbox" checked={ownerTerms} onChange={(e) => setOwnerTerms(e.target.checked)} data-testid="open-owner-terms"
            className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--volt)]" />
          <span className="text-body">I&rsquo;ll fund and deliver these rewards and keep to these owner terms.</span>
        </label>
      </section>

      {needsFullAccount ? (
        <div role="status" data-testid="open-needs-account" className="flex flex-col gap-3 rounded-card bg-warn-soft p-4">
          <p className="flex items-start gap-2 text-body text-warn"><AlertTriangle size={18} aria-hidden className="mt-0.5 shrink-0" />
            Prizes like cash, tickets or merch need a full account, so winners know who to ask. Secure your account with an email and password, or keep only the credit.</p>
          <Button size="sm" variant="secondary" className="self-start" onClick={() => sheet.open("secure")} data-testid="open-secure">Secure my account</Button>
        </div>
      ) : null}

      {held !== null ? (
        <div role="status" data-testid="open-held" className="flex flex-col gap-3 rounded-card bg-warn-soft p-4">
          <p className="flex items-start gap-2 text-body text-warn"><AlertTriangle size={18} aria-hidden className="mt-0.5 shrink-0" />
            {draftable
              ? "Some of this wording needs a quick check before it can go live. Edit it, or keep it as a private draft (the bookmark)."
              : "Some words here can\u2019t go on Drops. Edit the wording to continue."}</p>
          <Button size="sm" variant="secondary" className="self-start" onClick={onEdit}>Edit the wording</Button>
        </div>
      ) : null}
      <p className="text-caption text-ink-2">
        {profile ? `Publishing as @${profile.handle}.` : "Publishing creates your account in one tap."} The text gets a quick safety check before it goes live.
      </p>
    </SheetFrame>
  );
}

function Row({ icon, caption, children }: { icon: ReactNode; caption: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 p-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-well bg-raised">{icon}</span>
      <span className="min-w-0">
        <span className="block text-caption text-ink-2">{caption}</span>
        <span className="block text-label">{children}</span>
      </span>
    </div>
  );
}
