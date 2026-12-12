"use client";

import clsx from "clsx";
import { AlertCircle, ArrowLeft, ChevronRight, FileText, Gift, PenLine, Plus, Sparkles, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ScreenHeader } from "@/components/shell/AppFrame";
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
 * Open a Drop (SPEC §7, R266, C3-28). Two ways in, one form:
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

const field = "w-full rounded-field bg-surface px-4 text-body shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none";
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

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" aria-label="Back" onClick={onClick} className="mx-gutter mt-2 flex h-10 w-10 items-center justify-center rounded-pill bg-surface shadow-1">
      <ArrowLeft size={22} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-caption text-ink-2">{label}</span>
      {children}
      {hint ? <span className="text-caption text-ink-2">{hint}</span> : null}
    </label>
  );
}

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
    return <StartStep onPick={(key) => pickType(key)} onDrafted={(draft) => {
      const drafted = getDropType(draft.type);
      if (!drafted) return;
      setDeal(dealFromDraft(drafted, draft));
      setStage("edit");
      router.push(`/open?type=${encodeURIComponent(drafted.key)}`);
    }} ownerKind={ownerKind} />;
  }

  if (!deal || deal.type !== type.key) {
    return (
      <div className="flex flex-col gap-4 pb-6" data-testid="open-ideas">
        <BackButton onClick={() => pickType(null)} />
        <ScreenHeader title={type.label} caption="Start from an idea. You can change every word." />
        <ul className="flex flex-col gap-2 px-gutter">
          {type.suggestions.map((s) => (
            <li key={s.title}>
              <button type="button" data-testid="open-suggestion" onClick={() => setDeal(dealFromSuggestion(type, s, ownerKind))} className="flex w-full flex-col gap-1 rounded-field bg-surface p-4 text-left shadow-1">
                <span className="font-serif text-heading">{s.title}</span>
                <span className="text-body text-ink-2">{s.brief}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (stage === "preview") {
    return <PreviewStep type={type} deal={deal} onEdit={() => setStage("edit")} />;
  }
  return <DealStep type={type} deal={deal} onChange={setDeal} onBack={() => setDeal(null)} onPreview={() => setStage("preview")} />;
}

// --- step 1: describe or pick ------------------------------------------------------------------

function StartStep({ onPick, onDrafted, ownerKind }: { onPick: (key: string) => void; onDrafted: (draft: DropDraft) => void; ownerKind: string }) {
  const [sentence, setSentence] = useState("");
  const draft = useDraftDrop();
  const error = draft.error instanceof AiRouteError ? draft.error.friendly : draft.error ? "The drafting helper is resting — pick a type below and fill it in yourself." : null;

  const submit = () => {
    const text = sentence.trim();
    if (text.length < 8) return;
    draft.mutate(
      {
        sentence: text,
        types: dropTypes.map((t) => ({ key: t.key, label: t.label, blurb: t.blurb, example: t.suggestions[0]?.config ?? {} })),
      },
      { onSuccess: onDrafted },
    );
  };

  return (
    <div className="flex flex-col gap-5 pb-6">
      <ScreenHeader title="Open a Drop" caption="Ask your fans to make something with you. Anyone can open one." />
      <section className="mx-gutter flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1" aria-label="Describe it in one sentence">
        <span className="flex items-center gap-2 text-label"><Sparkles size={18} strokeWidth={1.75} aria-hidden /> Describe it in one sentence</span>
        <textarea rows={3} maxLength={400} value={sentence} onChange={(e) => setSentence(e.target.value)} data-testid="open-describe"
          aria-label="Describe your Drop in one sentence"
          className={clsx(field, "resize-none py-3 font-serif text-quote")}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} />
        <span className="text-caption text-ink-2">
          {ownerKind === "fan" ? "Like: “Let my followers name the mixtape I drop in March, winner gets a shout-out.”" : "Like: “Fans write the last line of verse 2 of my new ballad; I pick from the top 3.”"}
        </span>
        {error ? <p role="alert" className="flex items-start gap-2 text-caption text-warn"><AlertCircle size={16} aria-hidden className="mt-px shrink-0" />{error}</p> : null}
        <Button variant="secondary" size="sm" className="self-start" loading={draft.isPending} disabled={sentence.trim().length < 8} onClick={submit}
          icon={<Sparkles size={16} aria-hidden />} data-testid="open-draft">
          {draft.isPending ? "Drafting your Drop" : "Draft it for me"}
        </Button>
        <span className="text-caption text-ink-2">AI-drafted with Claude; only your sentence is sent. You edit everything before it goes live.</span>
      </section>

      <div className="flex flex-col gap-2">
        <h2 className="px-gutter text-micro uppercase text-ink-2">Or pick what fans make</h2>
        <ul className="flex flex-col gap-2 px-gutter">
          {dropTypes.map((t) => (
            <li key={t.key}>
              <button type="button" data-testid="open-type" data-type={t.key} onClick={() => onPick(t.key)} className="flex min-h-[72px] w-full items-center gap-3 rounded-field bg-surface p-3 text-left shadow-1">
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
    </div>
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
    <div className="flex flex-col gap-4 pb-6" data-testid="open-form">
      <BackButton onClick={onBack} />
      <ScreenHeader title="Set the deal" caption="Everyone sees this before they enter." />
      <div className="flex flex-col gap-5 px-gutter">
        {deal.aiNote ? (
          <p data-testid="open-ai-note" className="slot flex items-start gap-2 bg-paper p-3 text-caption text-ink-2">
            <Sparkles size={16} aria-hidden className="mt-px shrink-0 text-ink" />
            <span><span className="font-semibold text-ink">Drafted by AI, yours to edit.</span> {deal.aiNote}</span>
          </p>
        ) : null}
        {deal.unofficial ? (
          <p className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">It names real people or brands, so it is labelled &ldquo;Unofficial fan Drop&rdquo;. Keep it respectful: no claims on their behalf.</p>
        ) : null}

        <Field label="Title">
          <input value={deal.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} data-testid="open-title" className={clsx(field, "h-14 font-serif text-quote")} />
        </Field>
        <Field label="The ask">
          <textarea rows={3} maxLength={400} value={deal.brief} onChange={(e) => set({ brief: e.target.value })} data-testid="open-brief" className={clsx(field, "resize-none py-3")} />
        </Field>

        <section className="flex flex-col gap-3" aria-label={`${type.label} settings`}>
          <h2 className="text-micro uppercase text-ink-2">{type.label}</h2>
          <type.ConfigEditor value={deal.config} onChange={(next) => set({ config: next })} />
        </section>

        <section className="flex flex-col gap-4" aria-label="Rules">
          <h2 className="text-micro uppercase text-ink-2">Rules</h2>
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
          <Field label="Minimum votes for a winner" hint="Below this, the Drop closes without a winner and says so.">
            <input inputMode="numeric" pattern="[0-9]*" value={deal.threshold} onChange={(e) => set({ threshold: e.target.value.replace(/[^0-9]/g, "").slice(0, 6) })} data-testid="open-threshold" className={clsx(field, "h-12 nums")} />
          </Field>
          <Field label="What's allowed (optional)">
            <input value={deal.allowed} maxLength={300} onChange={(e) => set({ allowed: e.target.value })} data-testid="open-allowed" className={clsx(field, "h-12")} />
          </Field>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={deal.remix} onChange={(e) => set({ remix: e.target.checked })} className="h-6 w-6 accent-[var(--ink)]" data-testid="open-remix" />
            <span className="text-body">Fans may remix each other (credit follows the chain)</span>
          </label>
        </section>

        <section className="flex flex-col gap-3" aria-label="Rewards">
          <h2 className="text-micro uppercase text-ink-2">What the winner gets</h2>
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
                    className="h-11 rounded-pill bg-sunken px-3 text-chip">
                    {REWARD_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                  </select>
                  {r.kind !== "credit" ? (
                    <input value={r.amount} maxLength={30} aria-label={`Reward ${index + 1} amount`} placeholder="Amount, e.g. €400"
                      onChange={(e) => setReward(r.id, { amount: e.target.value })} className={clsx(field, "h-11 w-36")} />
                  ) : null}
                  <label className="flex min-h-11 items-center gap-2 text-caption">
                    <input type="checkbox" checked={r.shared} onChange={(e) => setReward(r.id, { shared: e.target.checked })} className="h-5 w-5 accent-[var(--ink)]" />
                    Shared along the remix chain
                  </label>
                </div>
              </li>
            ))}
          </ul>
          {deal.rewards.length === 0 ? <p className="text-caption text-ink-2">No prize: the winner gets the credit and the Moment.</p> : null}
          {deal.rewards.length < 4 ? (
            <button type="button" onClick={() => set({ rewards: [...deal.rewards, { id: newId(), label: "", kind: "custom", amount: "", shared: false }] })}
              data-testid="open-reward-add" className="inline-flex h-11 items-center gap-2 self-start rounded-pill bg-sunken px-4 text-chip text-ink">
              <Plus size={16} aria-hidden /> Add a reward
            </button>
          ) : null}
          <p className="text-caption text-ink-2">You fund and deliver rewards; Drops never holds money. Credit split along a remix chain is not a songwriting share.</p>
          <Field label="The credit line" hint="Use @handle where the winner's name goes.">
            <input value={deal.credit} maxLength={200} onChange={(e) => set({ credit: e.target.value })} data-testid="open-credit" className={clsx(field, "h-12")} />
          </Field>
        </section>

        {problems.length > 0 ? (
          <ul className="flex flex-col gap-1" aria-label="Still to do">
            {problems.map((p) => <li key={p} className="flex items-start gap-2 text-caption text-warn"><AlertCircle size={16} aria-hidden className="mt-px shrink-0" />{p}</li>)}
          </ul>
        ) : null}
        <Button block disabled={problems.length > 0} onClick={onPreview} data-testid="open-preview">Preview the Drop</Button>
      </div>
    </div>
  );
}

// --- step 3: preview, terms, publish -------------------------------------------------------------

function PreviewStep({ type, deal, onEdit }: { type: RegisteredDropType; deal: Deal; onEdit: () => void }) {
  const router = useRouter();
  const { profile } = useSession();
  const { toast, toastError } = useToast();
  const publish = usePublishDrop();
  const [held, setHeld] = useState(false);
  const rules = rulesOf(deal);
  const fullRules: DropRules = { ...DEFAULT_RULES, ...rules };
  const ownerName = profile?.display_name ?? "You";
  const duration = DURATIONS.find((d) => d.value === deal.hours)?.label ?? "3 days";
  const terms = buildTerms({ ownerName, context: "the result of this Drop", rules: fullRules });
  const config = type.configSchema.safeParse(deal.config);

  const go = (asDraft: boolean) => {
    if (!config.success) return;
    publish.mutate(
      { type: type.key, title: deal.title.trim(), brief: deal.brief.trim(), config: config.data, rules, closesInHours: Number(deal.hours), asDraft },
      {
        onSuccess: (result) => {
          if (result.held) { setHeld(true); return; }
          if (asDraft) { toast("Saved as a draft. It stays private until a quick check clears it."); router.push("/"); return; }
          toast("Your Drop is live.");
          router.push(`/d/${result.drop.id}`);
        },
        onError: toastError,
      },
    );
  };

  return (
    <div className="flex flex-col gap-4 pb-6" data-testid="open-preview-step">
      <BackButton onClick={onEdit} />
      <ScreenHeader title="Preview" caption="This is what fans see before they enter." />
      <article data-type={type.key} className="mx-gutter overflow-hidden rounded-card shadow-1">
        <header className="art flex min-h-[220px] flex-col justify-between">
          <div className="flex justify-end px-4 pt-3"><Chip tone="art">{type.label}</Chip></div>
          <div className="scrim-b px-4 pb-5 pt-12">
            <span className="mb-2 flex items-center gap-2">
              <Avatar name={ownerName} avatar={profile?.avatar} size={32} />
              <span className="text-label">{ownerName}</span>
            </span>
            <h1 data-testid="open-preview-title" className="font-serif text-display">{deal.title.trim()}</h1>
            <p className="mt-2 text-body">{deal.brief.trim()}</p>
          </div>
        </header>
        <div className="flex flex-col gap-3 bg-paper p-4">
          <p className="text-caption text-ink-2">
            Open for {duration.toLowerCase()} · {fullRules.votes_per_user} {fullRules.votes_per_user === 1 ? "vote" : "votes"} per fan · {DECISION_LABELS[fullRules.decision].label.toLowerCase()} · at least {fullRules.vote_threshold} votes to win{fullRules.remix_allowed ? " · remixes on" : ""}
          </p>
          <div data-testid="open-preview-rewards" className="flex flex-col divide-y divide-line rounded-card bg-surface shadow-1">
            <Row icon={<Gift size={18} strokeWidth={1.75} aria-hidden />} caption="Reward">
              {fullRules.rewards.length === 0 ? "Credit and the Moment" : fullRules.rewards.map((r) => (r.amount ? `${r.label} (${r.amount})` : r.label)).join(" · ")}
            </Row>
            <Row icon={<PenLine size={18} strokeWidth={1.75} aria-hidden className="text-seal" />} caption="Credit" tint>
              &ldquo;{fullRules.credit}&rdquo;
            </Row>
            <Row icon={<FileText size={18} strokeWidth={1.75} aria-hidden />} caption="Terms">
              Fans keep the right to be named; you get a non-exclusive licence for the winner.
            </Row>
          </div>
          {fullRules.allowed ? <p className="text-caption text-ink-2"><span className="font-semibold text-ink">Allowed:</span> {fullRules.allowed}</p> : null}
          <details className="rounded-field bg-sunken px-4 py-3" open>
            <summary className="cursor-pointer text-chip">The terms fans accept</summary>
            <p data-testid="open-terms" className="mt-2 text-caption text-ink-2">{terms}</p>
          </details>
        </div>
      </article>

      <div className="flex flex-col gap-3 px-gutter">
        {held ? (
          <div role="status" data-testid="open-held" className="flex flex-col gap-3 rounded-card bg-warn-soft p-4">
            <p className="flex items-start gap-2 text-body text-warn"><AlertCircle size={18} aria-hidden className="mt-0.5 shrink-0" />
              Some of this wording needs a quick check before it can go live. Edit it, or save the Drop as a private draft.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={onEdit}>Edit the wording</Button>
              <Button size="sm" variant="tertiary" loading={publish.isPending} onClick={() => go(true)} data-testid="open-save-draft">Save as draft</Button>
            </div>
          </div>
        ) : null}
        <p className="text-caption text-ink-2">
          {profile ? `Publishing as @${profile.handle}.` : "Publishing creates your account in one tap."} Text is checked for safety before it goes live.
        </p>
        <Button block loading={publish.isPending} disabled={!config.success || held} onClick={() => go(false)} data-testid="open-publish">Publish Drop</Button>
      </div>
    </div>
  );
}

function Row({ icon, caption, children, tint = false }: { icon: ReactNode; caption: string; children: ReactNode; tint?: boolean }) {
  return (
    <div className={clsx("flex items-start gap-3 p-3", tint && "bg-seal-soft first:rounded-t-card last:rounded-b-card")}>
      <span className={clsx("flex h-9 w-9 shrink-0 items-center justify-center rounded-well", tint ? "bg-surface" : "bg-sunken")}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-caption text-ink-2">{caption}</span>
        <span className="block text-label">{children}</span>
      </span>
    </div>
  );
}
