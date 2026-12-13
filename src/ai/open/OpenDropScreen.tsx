"use client";

import clsx from "clsx";
import { AlertTriangle, ArrowLeft, ArrowRight, Bookmark, Check, ChevronDown, Gift, Plus, Sparkles, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { StickyBar } from "@/components/shell/AppFrame";
import { useAuthSheet } from "@/components/shell/AuthSheet";
import { Segmented } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { EmptyState, ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { winnerGets } from "@/drops/clarity";
import { RETIRED_TYPES, dropTypes, getDropType } from "@/drops/registry";
import { QUALITY_BARS, QUALITY_COPY } from "@/drops/quality";
import { DEFAULT_RULES, buildTerms, parseRules, type Decision } from "@/drops/rules";
import type { RegisteredDropType } from "@/drops/types/types";
import { AiRouteError, useDraftDrop } from "@/lib/api/ai";
import { usePublishOpenDrop } from "@/lib/api/open";
import { useSession } from "@/lib/auth/session";
import type { Profile } from "@/lib/types";
import { useNow } from "@/lib/useNow";
import { chosenSound, suggestMood } from "@/sound/model";
import { SoundPicker, defaultSound, soundSummary } from "@/sound/SoundPicker";
import { CoverSlot } from "./CoverSlot";
import { DoneStep } from "./DoneStep";
import {
  BRIEF_MAX, CREDIT_OPTIONS, FORMAT_ORDER, PEOPLE, REWARD_CHIPS, STEPS, TITLE_MAX, VOTES, askProblems, audienceOf, dealFor, dealFromDraft,
  dealServerSnapshot, dealSnapshot, endLabel, formatExample, formatName, fromLocalInput, hasPrize, hoursFrom, newId, prizeProblems, rulesOf, rulesProblems,
  saveDeal, stepIndex, subscribeDeal, toLocalInput, withSuggestion, type Audience, type Deal, type DraftRewardKind, type StepKey,
} from "./model";
import { ForYouPreview, PreviewDropTop, previewOwner, type PreviewOwner } from "./Preview";
import { preparePhoto, uploadCoverPhoto, useDealArt } from "./art";
import type { CoverArt } from "@/drops/cover-art";
import "./open.css";

/**
 * Open a Drop (PRODUCT_MODEL §5, COMPREHENSION #2 #11 #18 #23): a six-step wizard a brand,
 * festival or artist reads in 10 seconds, with named steps and a live preview of the card.
 * AI is optional help ("Help me write it"); the type and the step come from the URL; the draft
 * survives a sign-up in the middle (sessionStorage). Publishing runs the moderation check, then
 * open_drop; a hold offers "Save as draft". Then: share link, QR, stage, "View your Drop".
 */

const field = "w-full rounded-field bg-sunken px-4 text-body text-ink shadow-[inset_0_0_0_1px_var(--line)] focus:shadow-ring-focus";

const DECISION_LABELS: Record<Decision, { label: string; hint: string }> = {
  crowd: { label: "Fans decide", hint: "The most-voted entry wins when it ends, if it reaches the minimum votes." },
  artist_pick: { label: "I pick", hint: "Fans vote a shortlist of 3; you pick the winner from it." },
  live_final: { label: "Live final", hint: "You start a final on the top 3, on a stage or in the app: one vote each." },
};

const KIND_CHOICES: { value: Audience; label: string }[] = [
  { value: "artist", label: "Artist" }, { value: "brand", label: "Brand" }, { value: "event", label: "Festival" }, { value: "club", label: "Club" },
];
const kindFor = (a: Audience) => (a === "artist" ? "artist" : a === "event" ? "festival" : a === "club" ? "club" : a === "fan" ? "fan" : "brand");

/** Formats in the brief's order; a type this build lacks has no card. */
function formats(): RegisteredDropType[] {
  const known = FORMAT_ORDER.filter((k) => !RETIRED_TYPES.has(k)).map((k) => getDropType(k)).filter((t): t is RegisteredDropType => Boolean(t));
  return [...known, ...dropTypes.filter((t) => !FORMAT_ORDER.includes(t.key))];
}

export function OpenDropScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { profile, status } = useSession();
  const stepParam = params.get("step");
  const typeParam = getDropType(params.get("type")) ?? null;
  const doneId = params.get("id");
  const asParam = KIND_CHOICES.find((k) => k.value === params.get("as"))?.value ?? null;
  // Who is asking: the account's kind; signed out, what they picked on step 1.
  const audience: Audience = profile ? audienceOf(profile.kind) : (asParam ?? "brand");
  const ownerKind = profile?.kind ?? kindFor(audience);

  // The draft lives in this tab's session storage, so it survives a sign-up in the middle.
  const stored = useSyncExternalStore(subscribeDeal, dealSnapshot, dealServerSnapshot);
  const loaded = stored !== undefined;
  const deal = stored ?? null;
  const setDeal = saveDeal;

  const done = stepParam === "done" && doneId !== null;
  const step: StepKey = typeParam ? ((STEPS.find((s) => s.key === stepParam)?.key ?? "ask") as StepKey) : "format";
  const active = typeParam && deal && deal.type === typeParam.key ? deal : null;

  const href = useCallback((nextStep: StepKey, typeKey?: string | null) => {
    const q = new URLSearchParams();
    if (typeKey) q.set("type", typeKey);
    if (nextStep !== "format") q.set("step", nextStep);
    if (asParam && !profile) q.set("as", asParam);
    const s = q.toString();
    return s ? `/open?${s}` : "/open";
  }, [asParam, profile]);
  const go = useCallback((nextStep: StepKey, typeKey?: string | null) => router.push(href(nextStep, typeKey ?? typeParam?.key ?? null)), [router, href, typeParam]);

  // Each step starts at the top, with focus on its heading (desktop audit #17).
  const heading = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    // Not on arrival: only a step change moves focus (screen readers announce the new step).
    if (firstStep.current) { firstStep.current = false; return; }
    heading.current?.focus({ preventScroll: true });
  }, [step, done, typeParam?.key]);

  // A format in the URL but no draft for it (a shared link, a new tab): start one.
  useEffect(() => {
    if (!loaded || done || !typeParam || active) return;
    setDeal(dealFor(typeParam, ownerKind, Date.now()));
  }, [loaded, done, typeParam, active, ownerKind, setDeal]);

  if (dropTypes.length === 0) {
    return <div className="px-gutter py-6"><EmptyState title="No Drop formats are available yet" body="They are added one by one. Check back in a moment." /></div>;
  }
  if (done && doneId) return <DoneStep dropId={doneId} />;
  if (!loaded || status === "loading" || (step !== "format" && !active)) return <ScreenSkeleton />;

  const index = stepIndex(step);
  const meta = STEPS[index];
  const type = typeParam;
  const close = () => router.push("/create");

  return (
    <div data-testid="open-wizard" data-step={step} className="pb-36 lg:px-6 lg:pb-10">
      <WizardHeader index={index} heading={heading} onClose={close}
        onStep={(i) => { if (type && i < index) go(STEPS[i].key); else if (i === 0) go("format", null); }} />
      <div className={clsx("lg:grid lg:items-start lg:gap-8", step !== "format" && step !== "preview" && "lg:grid-cols-[minmax(0,1fr)_360px]")}>
        <div className="flex min-w-0 flex-col gap-5 px-gutter lg:px-0">
          {step === "format" ? (
            <FormatStep audience={audience} signedIn={Boolean(profile)} asParam={asParam} selected={deal?.type ?? null}
              onAs={(a) => router.replace(`/open?as=${a}`, { scroll: false })}
              onPick={(t) => {
                if (!deal || deal.type !== t.key) setDeal(dealFor(t, ownerKind, Date.now()));
                go("ask", t.key);
              }}
              onDrafted={(t, d) => { setDeal(dealFromDraft(t, d, Date.now())); go("ask", t.key); }} />
          ) : null}
          {type && active ? (
            <StepBody step={step} type={type} deal={active} setDeal={setDeal} audience={audience} profile={profile} meta={meta.title}
              onBack={() => (index <= 1 ? go("format", null) : go(STEPS[index - 1].key))}
              onNext={() => go(STEPS[Math.min(index + 1, STEPS.length - 1)].key)}
              onEdit={(s) => go(s)}
              onPublished={(id) => { setDeal(null); router.replace(`/open?step=done&id=${encodeURIComponent(id)}`); }} />
          ) : null}
        </div>
        {type && active && step !== "format" && step !== "preview" ? (
          <aside aria-label="Live preview" className="hidden lg:sticky lg:top-6 lg:block lg:max-h-[calc(100dvh-48px)] lg:overflow-y-auto lg:[scrollbar-width:thin]">
            <LivePreview deal={active} profile={profile} audience={audience} />
          </aside>
        ) : null}
      </div>
    </div>
  );
}

// --- the frame ---------------------------------------------------------------------------------------

/** Title, close, "Step 2 of 6", and the named progress bar (tap a done step to go back). */
function WizardHeader({ index, heading, onClose, onStep }: {
  index: number; heading: React.RefObject<HTMLHeadingElement | null>; onClose: () => void; onStep: (i: number) => void;
}) {
  const meta = STEPS[index];
  return (
    <header className="flex flex-col gap-3 px-gutter pb-5 pt-3 lg:px-0 lg:pt-6">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-micro uppercase text-ink-2">Open a Drop · step {index + 1} of {STEPS.length}</p>
          <h1 ref={heading} tabIndex={-1} data-testid="open-step-title" style={{ outline: "none" }} className="mt-1 font-display text-[2rem] font-black uppercase leading-[0.95] [text-wrap:balance]">{meta.title}</h1>
        </div>
        <button type="button" aria-label="Close" title="Close" onClick={onClose}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-sunken text-ink shadow-1 hover:bg-raised">
          <X size={20} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      <ol data-testid="open-progress" aria-label="Steps" className="grid grid-cols-6 gap-1.5">
        {STEPS.map((s, i) => {
          const done = i < index;
          const now = i === index;
          return (
            <li key={s.key}>
              <button type="button" disabled={!done} onClick={() => onStep(i)} aria-current={now ? "step" : undefined}
                aria-label={`Step ${i + 1}: ${s.title}${done ? " (done, go back)" : ""}`}
                className="flex w-full flex-col gap-1.5 text-left disabled:cursor-default">
                <span className={clsx("h-1.5 w-full rounded-pill", done ? "bg-ink/70" : now ? "bg-ink" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-2)]")} />
                <span className={clsx("truncate text-[0.625rem] font-bold uppercase leading-3 tracking-[0.03em]", now ? "text-ink" : done ? "text-ink-2" : "text-ink-3")}>{s.short}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </header>
  );
}

function Section({ title, hint, children, testId }: { title: string; hint?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} aria-label={title} className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1">
      <div>
        <h2 className="font-display text-[1.375rem] font-black uppercase leading-6">{title}</h2>
        {hint ? <p className="mt-1 text-caption text-ink-2">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Problems({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <ul data-testid="open-problems" className="flex flex-col gap-1" aria-label="Still to do">
      {items.map((p) => <li key={p} className="flex items-start gap-2 text-caption text-warn"><AlertTriangle size={16} aria-hidden className="mt-px shrink-0" />{p}</li>)}
    </ul>
  );
}

/** Back + "Next: <step>" in the sticky bar. Keeps focused fields clear of it (desktop audit #20). */
function Bar({ onBack, next, children }: { onBack: () => void; next?: { label: string; disabled: boolean; onClick: () => void; testId: string }; children?: ReactNode }) {
  return (
    <StickyBar>
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back" title="Back" data-testid="open-back"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-pill bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)] hover:bg-raised">
          <ArrowLeft size={22} strokeWidth={1.75} aria-hidden />
        </button>
        {children}
        {next ? (
          <Button block disabled={next.disabled} onClick={next.onClick} data-testid={next.testId} icon={<ArrowRight size={20} strokeWidth={2.25} aria-hidden />}>
            {next.label}
          </Button>
        ) : null}
      </div>
    </StickyBar>
  );
}

/** Scroll a focused field clear of the sticky bar and the nav (WCAG 2.4.11, desktop audit #20). */
function useFocusClear() {
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!el || !el.closest("[data-testid='open-wizard']") || !el.matches("input, textarea, select, [contenteditable], button") || el.closest("[data-slot='sticky-bar']")) return;
      const bar = document.querySelector<HTMLElement>("[data-slot='sticky-bar']");
      // Fixed on phones, sticky at the bottom on desktop: either way nothing below its top shows.
      const barTop = bar ? Math.min(bar.getBoundingClientRect().top, window.innerHeight) : window.innerHeight;
      const rect = el.getBoundingClientRect();
      if (rect.bottom > barTop - 12) window.scrollBy({ top: rect.bottom - barTop + 24 });
      else if (rect.top < 8) window.scrollBy({ top: rect.top - 24 });
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);
}

// --- step 1: what fans make ----------------------------------------------------------------------

function FormatStep({ audience, signedIn, asParam, selected, onAs, onPick, onDrafted }: {
  audience: Audience; signedIn: boolean; asParam: Audience | null; selected: string | null;
  onAs: (a: Audience) => void; onPick: (t: RegisteredDropType) => void;
  onDrafted: (t: RegisteredDropType, draft: Parameters<typeof dealFromDraft>[1]) => void;
}) {
  const list = formats();
  return (
    <>
      <p className="text-body text-ink-2">
        Pick what {PEOPLE[audience]} make for you. Next you write the ask, choose how you post it, set the prize and the end date, and see the card before it goes live.
      </p>
      {!signedIn ? (
        <div className="flex flex-col gap-2">
          <span className="text-caption text-ink-2">You&rsquo;re opening it as</span>
          <Segmented label="You're opening it as" value={asParam ?? "brand"} onChange={onAs}
            options={KIND_CHOICES.map((k) => ({ value: k.value, label: k.label, testId: `open-as-${k.value}` }))} />
        </div>
      ) : null}
      <ul data-testid="open-formats" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {list.map((t) => (
          <li key={t.key} className="[&:last-child:nth-child(odd)]:col-span-2 lg:[&:last-child:nth-child(odd)]:col-span-1">
            <button type="button" data-testid="open-type" data-type={t.key} onClick={() => onPick(t)} aria-pressed={selected === t.key}
              className={clsx("flex h-full min-h-[132px] w-full flex-col gap-2 rounded-card bg-surface p-3.5 text-left shadow-1 transition-[transform,box-shadow] duration-[120ms] ease-drop active:scale-[0.98] hover:bg-raised",
                selected === t.key && "shadow-[inset_0_0_0_1.5px_var(--ink)]")}>
              <span data-type={t.key} className="art flex h-10 w-10 items-center justify-center rounded-well"><t.icon size={20} strokeWidth={2} aria-hidden /></span>
              <span className="font-display text-[1.25rem] font-black uppercase leading-5">{formatName(t)}</span>
              <span className="text-caption text-ink-2">e.g. &ldquo;{formatExample(t, audience)}&rdquo;</span>
            </button>
          </li>
        ))}
      </ul>
      <HelpMeWrite onDrafted={onDrafted} audience={audience} />
      <ForBrands signedIn={signedIn} />
    </>
  );
}

/** The optional AI helper: one sentence in, the whole form drafted (every word stays editable). */
function HelpMeWrite({ onDrafted, audience }: { onDrafted: (t: RegisteredDropType, draft: Parameters<typeof dealFromDraft>[1]) => void; audience: Audience }) {
  const [open, setOpen] = useState(false);
  const [sentence, setSentence] = useState("");
  const draft = useDraftDrop();
  const error = draft.error instanceof AiRouteError ? draft.error.friendly : draft.error ? "The helper is resting. Pick a format above and fill it in yourself." : null;
  const ready = sentence.trim().length >= 8;
  const example = audience === "artist" ? "Fans name my next single; I pick from the top 3."
    : audience === "event" ? "Our crowd picks who closes Sunday on the main stage; the winner gets 2 VIP passes."
    : audience === "club" ? "Supporters design the derby banner; the winner's name goes on it."
    : "Fans design our limited-edition summer can; the winner's name is printed on the first batch.";
  const submit = () => {
    if (!ready || draft.isPending) return;
    draft.mutate(
      { sentence: sentence.trim(), types: dropTypes.map((t) => ({ key: t.key, label: t.label, blurb: t.blurb, example: t.suggestions[0]?.config ?? {} })) },
      { onSuccess: (d) => { const t = getDropType(d.type); if (t) onDrafted(t, d); } },
    );
  };
  return (
    <section aria-label="Help me write it" className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="open-help"
        className="flex min-h-11 items-center gap-3 text-left">
        <Sparkles size={20} aria-hidden className="shrink-0 text-ink" />
        <span className="min-w-0 flex-1">
          <span className="block text-label">Help me write it</span>
          <span className="block text-caption text-ink-2">Optional. Describe your idea in one sentence and get a first draft of every step.</span>
        </span>
        <ChevronDown size={20} aria-hidden className={clsx("shrink-0 text-ink-2 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <>
          <textarea rows={3} maxLength={400} value={sentence} onChange={(e) => setSentence(e.target.value)} data-testid="open-describe"
            aria-label="Your idea in one sentence" placeholder={example}
            className={clsx(field, "resize-none py-3")}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} />
          {error ? <p role="alert" className="flex items-start gap-2 text-caption text-warn"><AlertTriangle size={16} aria-hidden className="mt-px shrink-0" />{error}</p> : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" variant="secondary" disabled={!ready} loading={draft.isPending} onClick={submit} data-testid="open-draft" icon={<Sparkles size={16} aria-hidden />}>
              {draft.isPending ? "Drafting" : "Draft it"}
            </Button>
            <span className="min-w-0 flex-1 text-caption text-ink-2">Only this sentence goes to our AI helper. You check and edit every word.</span>
          </div>
        </>
      ) : null}
    </section>
  );
}

/** COMPREHENSION #18 and #23: the terms of business, and the promise that the draft is kept. */
function ForBrands({ signedIn }: { signedIn: boolean }) {
  return (
    <section aria-label="For artists and brands" data-testid="open-for-brands" className="flex flex-col gap-2 rounded-card p-4 shadow-[inset_0_0_0_1px_var(--line-2)]">
      <h2 className="text-micro uppercase text-ink-2">For artists, brands and festivals</h2>
      <ul className="flex flex-col gap-1.5 text-caption text-ink-2">
        <li className="flex gap-2"><Check size={16} aria-hidden className="mt-px shrink-0 text-valid" /><span><b className="text-ink">Free</b> during the beta. You fund and deliver the prize; Drops never holds money.</span></li>
        <li className="flex gap-2"><Check size={16} aria-hidden className="mt-px shrink-0 text-valid" /><span><b className="text-ink">Everyone</b> sees it in the feed; anyone can take part and vote.</span></li>
        <li className="flex gap-2"><Check size={16} aria-hidden className="mt-px shrink-0 text-valid" /><span><b className="text-ink">The winner</b> stays the author; you get a licence to use it, with credit.</span></li>
        <li className="flex gap-2"><Check size={16} aria-hidden className="mt-px shrink-0 text-valid" /><span><b className="text-ink">Every entry</b> gets a safety check, and you can hide what breaks your rules.</span></li>
      </ul>
      {!signedIn ? <p className="text-caption text-ink">No account needed to start: you sign in at the end, and your draft is kept.</p> : null}
    </section>
  );
}

// --- steps 2 to 6 -------------------------------------------------------------------------------------

type BodyProps = {
  step: StepKey; type: RegisteredDropType; deal: Deal; setDeal: (d: Deal) => void; audience: Audience; profile: Profile | null; meta: string;
  onBack: () => void; onNext: () => void; onEdit: (s: StepKey) => void; onPublished: (id: string) => void;
};

function StepBody(props: BodyProps) {
  useFocusClear();
  switch (props.step) {
    case "ask": return <AskStep {...props} />;
    case "post": return <PostStep {...props} />;
    case "prize": return <PrizeStep {...props} />;
    case "rules": return <RulesStep {...props} />;
    case "preview": return <PreviewStep {...props} />;
    default: return null;
  }
}

/** A field with its label, a live counter and an optional hint (counter turns warn past max). */
function CountedField({ label, hint, value, max, onChange, multiline = false, testId, placeholder }: {
  label: string; hint?: string; value: string; max: number; onChange: (v: string) => void; multiline?: boolean; testId: string; placeholder?: string;
}) {
  const over = value.length > max;
  return (
    <label className="group flex flex-col gap-1.5 rounded-field bg-sunken p-3 shadow-[inset_0_0_0_1px_var(--line)] focus-within:shadow-ring-focus">
      <span className="flex items-center justify-between gap-3">
        <span className="text-micro uppercase text-ink-2 group-focus-within:text-ink">{label}</span>
        <span data-testid={`${testId}-count`} className={clsx("nums font-mono text-mono", over ? "text-warn" : "text-ink-2")}>{value.length} / {max}</span>
      </span>
      <textarea rows={multiline ? 4 : 1} maxLength={multiline ? max : max + 40} value={value} placeholder={placeholder}
        onChange={(e) => onChange(multiline ? e.target.value : e.target.value.replace(/\n/g, " "))}
        onKeyDown={multiline ? undefined : (e) => { if (e.key === "Enter") e.preventDefault(); }}
        data-testid={testId} style={{ outline: "none" }}
        className={clsx("resize-none bg-transparent text-ink [field-sizing:content] placeholder:text-ink-3", multiline ? "min-h-24 text-body" : "font-display text-[1.5rem] font-black uppercase leading-7")} />
      {hint ? <span className="text-caption text-ink-2">{hint}</span> : null}
    </label>
  );
}

function AskStep({ type, deal, setDeal, audience, onBack, onNext }: BodyProps) {
  const set = (patch: Partial<Deal>) => setDeal({ ...deal, ...patch });
  const problems = askProblems(deal, type);
  const example = formatExample(type, audience);
  return (
    <div data-testid="open-form" className="flex flex-col gap-5">
      <p className="text-body text-ink-2">
        <b className="text-ink">{formatName(type)}.</b> Say in a few words what {PEOPLE[audience]} should do. It&rsquo;s the headline of your card.
      </p>
      {deal.aiNote ? (
        <p data-testid="open-ai-note" className="flex items-start gap-2 rounded-field bg-surface p-3 text-caption text-ink-2 shadow-1">
          <Sparkles size={16} aria-hidden className="mt-px shrink-0 text-ink" />
          <span><span className="font-semibold text-ink">A first draft from the helper. Change anything.</span> {deal.aiNote}</span>
        </p>
      ) : null}
      {deal.unofficial ? (
        <p className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">It names real people or brands, so it is labelled &ldquo;Unofficial fan Drop&rdquo;. Keep it respectful: no claims on their behalf.</p>
      ) : null}
      <div className="flex flex-col gap-2" data-testid="open-ideas">
        <span className="text-caption text-ink-2">Start from an example</span>
        <div className="-mx-gutter flex gap-2 overflow-x-auto px-gutter pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
          {type.suggestions.map((s) => (
            <button key={s.title} type="button" data-testid="open-suggestion" onClick={() => setDeal(withSuggestion(deal, s))}
              className={clsx("h-10 shrink-0 rounded-pill px-4 text-chip shadow-[inset_0_0_0_1px_var(--line-2)] hover:bg-raised", deal.title === s.title ? "bg-raised text-ink" : "bg-surface text-ink")}>
              {s.title}
            </button>
          ))}
        </div>
      </div>
      <CountedField label="The ask" value={deal.title} max={TITLE_MAX} onChange={(title) => set({ title })} testId="open-title"
        placeholder={example} hint={`Start with a verb, like “${example}”.`} />
      <CountedField label={`Tell ${PEOPLE[audience]} more`} value={deal.brief} max={BRIEF_MAX} onChange={(brief) => set({ brief })} multiline testId="open-brief"
        placeholder={audience === "brand" ? "What it's for, what a great entry looks like, and where the winner will be used." : "The story behind it, what a great entry looks like, and what happens to the winner."} />
      <Section title={`${formatName(type)}: the details`} hint="What fans see while they make their entry." testId="open-config">
        <type.ConfigEditor value={deal.config} onChange={(next) => set({ config: next })} />
      </Section>
      <Problems items={problems} />
      <Bar onBack={onBack} next={{ label: "Next: Post", disabled: problems.length > 0, onClick: onNext, testId: "open-next" }} />
    </div>
  );
}

function PostStep({ deal, setDeal, profile, audience, onBack, onNext }: BodyProps) {
  const [busy, setBusy] = useState(false);
  const owner = previewOwner(profile, kindFor(audience));
  const art = useDealArt(deal, profile);
  const audio = deal.config.audio as { title?: unknown; artist?: unknown } | undefined;
  const track = audio && typeof audio.title === "string" ? { title: audio.title, artist: typeof audio.artist === "string" ? audio.artist : "" } : null;
  return (
    <div data-testid="open-post" className="flex flex-col gap-5">
      <p className="text-body text-ink-2">Your Drop goes in the feed as a post, like this. Your ask, the prize and the end date are on it, in your colours.</p>
      <CoverSlot value={deal.cover} onChange={(cover) => setDeal({ ...deal, cover })} track={track} texts={[deal.title, deal.brief]}
        onBusyChange={setBusy} initialMode={deal.cover.kind}
        postPreview={<CardArt deal={deal} setDeal={setDeal} owner={owner} art={art} signedIn={profile !== null} onBusy={setBusy} />} />
      <Section title="Sound" hint="What plays while fans scroll past your Drop in the feed." testId="open-sound">
        <SoundPicker value={chosenSound(deal.config)} suggested={dealMood(deal)} onChange={(sound) => setDeal({ ...deal, config: { ...deal.config, sound } })} />
      </Section>
      <Bar onBack={onBack} next={{ label: busy ? "Uploading…" : "Next: Prize", disabled: busy, onClick: onNext, testId: "open-next" }} />
    </div>
  );
}

/** The beat a new Drop gets unless the owner picks another (or none): from its format and words. */
function dealMood(deal: Deal) {
  return suggestMood({ type: deal.type, title: deal.title, brief: deal.brief, palette: (deal.cover as { palette?: unknown }).palette });
}

function PrizeStep({ deal, setDeal, audience, profile, onBack, onNext }: BodyProps) {
  const now = useNow(30_000);
  const set = (patch: Partial<Deal>) => setDeal({ ...deal, ...patch });
  const setReward = (id: string, patch: Partial<Deal["rewards"][number]>) => set({ rewards: deal.rewards.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const addReward = (kind: DraftRewardKind, label: string) => {
    if (deal.rewards.length >= 4) return;
    set({ rewards: [...deal.rewards, { id: newId(), kind, label, amount: "", shared: false }] });
  };
  const problems = prizeProblems(deal, now);
  const closes = Date.parse(deal.closesAt);
  const days = now !== null && Number.isFinite(closes) ? Math.max(0, Math.round((closes - now) / 3_600_000)) : null;
  const span = days === null ? "" : days < 24 ? `open for ${days} h` : `open for ${Math.round(days / 24)} ${Math.round(days / 24) === 1 ? "day" : "days"}`;
  const quick = [{ h: 1, label: "1 hour (live event)" }, { h: 24, label: "1 day" }, { h: 72, label: "3 days" }, { h: 168, label: "1 week" }];
  const card = winnerGets({ rules: parseRules(rulesOf(deal)) });
  return (
    <div data-testid="open-prize" className="flex flex-col gap-5">
      <Section title="What the winner gets" hint="Tap one or more. It's the first thing fans look for." testId="open-rewards">
        <div className="flex flex-wrap gap-2">
          {REWARD_CHIPS.map((c) => {
            const on = deal.rewards.some((r) => r.kind === c.kind);
            return (
              <button key={c.kind} type="button" data-testid={`open-reward-chip-${c.kind}`} aria-pressed={on}
                onClick={() => (on ? set({ rewards: deal.rewards.filter((r) => r.kind !== c.kind) }) : addReward(c.kind, c.label[audience]))}
                className={clsx("inline-flex h-11 items-center gap-1.5 rounded-pill px-4 text-chip hover:bg-raised", on ? "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--ink-3)]" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                {on ? <Check size={16} strokeWidth={2.5} aria-hidden /> : null}{c.chip}
              </button>
            );
          })}
          <button type="button" data-testid="open-reward-add" onClick={() => addReward("custom", "")} disabled={deal.rewards.length >= 4}
            className="inline-flex h-11 items-center gap-1.5 rounded-pill bg-sunken px-4 text-chip text-ink shadow-[inset_0_0_0_1px_var(--line-2)] hover:bg-raised disabled:text-ink-3">
            <Plus size={16} aria-hidden /> Something else
          </button>
        </div>
        {deal.rewards.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {deal.rewards.map((r, i) => (
              <li key={r.id} data-testid="open-reward-row" className="flex flex-col gap-2 rounded-field bg-paper p-2.5 shadow-[inset_0_0_0_1px_var(--line)]">
                <div className="flex items-center gap-2">
                  <Gift size={18} aria-hidden className="ml-1 shrink-0 text-ink-2" />
                  <input value={r.label} maxLength={80} aria-label={`Reward ${i + 1}`} placeholder="e.g. Your name on the poster"
                    onChange={(e) => setReward(r.id, { label: e.target.value })} data-testid="open-reward"
                    className={clsx(field, "h-11 min-w-0 flex-1")} autoFocus={r.label === ""} />
                  <button type="button" aria-label={`Remove reward ${i + 1}`} title="Remove" onClick={() => set({ rewards: deal.rewards.filter((x) => x.id !== r.id) })}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-sunken text-ink hover:bg-raised">
                    <X size={18} strokeWidth={1.75} aria-hidden />
                  </button>
                </div>
                {r.kind === "cash" ? (
                  <input value={r.amount} maxLength={20} aria-label="Amount" placeholder="Amount, e.g. €500" inputMode="text"
                    onChange={(e) => setReward(r.id, { amount: e.target.value })} data-testid="open-reward-amount" className={clsx(field, "h-11")} />
                ) : null}
                <label className="flex min-h-9 items-center gap-2 px-1 text-caption text-ink-2">
                  <input type="checkbox" checked={r.shared} onChange={(e) => setReward(r.id, { shared: e.target.checked })} className="h-5 w-5 accent-[var(--ink)]" />
                  Share it with the fans whose entries the winner remixed
                </label>
              </li>
            ))}
          </ul>
        ) : null}
        <p data-testid="open-winner-gets" className="rounded-field bg-paper px-3 py-2 text-caption text-ink-2 shadow-[inset_0_0_0_1px_var(--line)]">
          On the card: <b className="text-ink">Winner gets · {card}</b>
        </p>
      </Section>

      <Section title="How the winner is credited" hint="Write @handle where the winner's name goes." testId="open-credit-section">
        <div className="flex flex-wrap gap-2">
          {CREDIT_OPTIONS[audience].map((c) => (
            <button key={c} type="button" onClick={() => set({ credit: c })} aria-pressed={deal.credit === c}
              className={clsx("h-10 rounded-pill px-3.5 text-chip hover:bg-raised", deal.credit === c ? "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--ink-3)]" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>
              {c}
            </button>
          ))}
        </div>
        <input value={deal.credit} maxLength={200} aria-label="The credit line" onChange={(e) => set({ credit: e.target.value })} data-testid="open-credit" className={clsx(field, "h-12")} />
      </Section>

      <Section title="When it ends" hint="Entries and votes close then. Pick a time before your show or launch." testId="open-ends-section">
        <div className="flex flex-wrap gap-2">
          {quick.map((q) => (
            <button key={q.h} type="button" data-testid={`open-hours-${q.h}`} onClick={() => set({ closesAt: hoursFrom(Date.now(), q.h) })}
              className="h-10 rounded-pill bg-sunken px-4 text-chip text-ink shadow-[inset_0_0_0_1px_var(--line-2)] hover:bg-raised">{q.label}</button>
          ))}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Ends on</span>
          <input type="datetime-local" data-testid="open-ends" value={toLocalInput(deal.closesAt)}
            onChange={(e) => { const iso = fromLocalInput(e.target.value); if (iso) set({ closesAt: iso }); }}
            className={clsx(field, "h-12 font-mono [color-scheme:dark]")} />
        </label>
        <p data-testid="open-ends-label" className="text-label">{endLabel(deal.closesAt)} <span className="text-caption text-ink-2">Bucharest time{span ? ` · ${span}` : ""}</span></p>
      </Section>
      <FullAccountNote deal={deal} profile={profile} />
      <Problems items={problems} />
      <Bar onBack={onBack} next={{ label: "Next: Rules", disabled: problems.length > 0, onClick: onNext, testId: "open-next" }} />
    </div>
  );
}

/** Prizes are promises to people: a guest account can't make them (open_drop enforces it). */
function FullAccountNote({ deal, profile }: { deal: Deal; profile: Profile | null }) {
  const sheet = useAuthSheet();
  if (!hasPrize(deal) || (profile && !profile.is_guest)) return null;
  return (
    <div role="status" data-testid="open-needs-account" className="flex flex-col gap-3 rounded-card bg-warn-soft p-4">
      <p className="flex items-start gap-2 text-body text-warn"><AlertTriangle size={18} aria-hidden className="mt-0.5 shrink-0" />
        {profile ? "Prizes like tickets, merch or cash need a full account, so the winner knows who to ask. Add an email and password, or keep only the credit."
          : "Prizes like tickets, merch or cash need a full account, so the winner knows who to ask. You'll sign up when you publish; your draft is kept."}</p>
      {profile ? <Button size="sm" variant="secondary" className="self-start" onClick={() => sheet.open("secure")} data-testid="open-secure">Secure my account</Button> : null}
    </div>
  );
}

function RulesStep({ deal, setDeal, profile, onBack, onNext }: BodyProps) {
  const set = (patch: Partial<Deal>) => setDeal({ ...deal, ...patch });
  const problems = rulesProblems(deal);
  const rules = { ...DEFAULT_RULES, ...rulesOf(deal) };
  const ownerName = profile?.display_name ?? "the owner";
  const terms = buildTerms({ ownerName, context: "the result of this Drop", rules });
  return (
    <div data-testid="open-rules" className="flex flex-col gap-5">
      <Section title="Quality bar" hint="What it takes for an entry to go live. You can switch it later in the Run panel; a switch applies to new entries." testId="open-quality-section">
        <div role="radiogroup" aria-label="Quality bar" className="flex flex-col gap-2">
          {QUALITY_BARS.map((q) => {
            const on = (deal.quality ?? "checked") === q;
            return (
              <button key={q} type="button" role="radio" aria-checked={on} data-testid={`open-quality-${q}`} onClick={() => set({ quality: q })}
                className={clsx("flex min-h-12 items-center gap-3 rounded-field px-3 py-2 text-left hover:bg-raised", on ? "bg-raised shadow-[inset_0_0_0_1.5px_var(--ink-2)]" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                <span aria-hidden className={clsx("flex h-5 w-5 shrink-0 items-center justify-center rounded-pill shadow-[inset_0_0_0_1.5px_var(--ink-2)]")}>
                  {on ? <span className="h-2.5 w-2.5 rounded-pill bg-ink" /> : null}
                </span>
                <span className="min-w-0">
                  <span className="block text-label">{QUALITY_COPY[q].label}</span>
                  <span className="block text-caption text-ink-2">{QUALITY_COPY[q].explainer}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="How the winner is chosen" testId="open-decision-section">
        <Segmented label="Who decides" value={deal.decision} onChange={(decision) => set({ decision })}
          options={(Object.keys(DECISION_LABELS) as Decision[]).map((d) => ({ value: d, label: DECISION_LABELS[d].label, testId: `open-decision-${d}` }))} />
        <p className="text-caption text-ink-2">{DECISION_LABELS[deal.decision].hint}</p>
        <div className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Votes per fan</span>
          <Segmented label="Votes per fan" value={deal.votes} onChange={(votes) => set({ votes })} options={VOTES.map((v) => ({ value: v, label: v, testId: `open-votes-${v}` }))} />
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Minimum votes for a winner</span>
          <input inputMode="numeric" pattern="[0-9]*" value={deal.threshold} onChange={(e) => set({ threshold: e.target.value.replace(/[^0-9]/g, "").slice(0, 6) })}
            data-testid="open-threshold" className={clsx(field, "h-12 font-mono")} />
          <span className="text-caption text-ink-2">Below this, the Drop ends without a winner and says so.</span>
        </label>
      </Section>
      <Section title="What's allowed" testId="open-allowed-section">
        <input value={deal.allowed} maxLength={300} onChange={(e) => set({ allowed: e.target.value })} data-testid="open-allowed" aria-label="What's allowed (optional)"
          placeholder="Optional, e.g. Romanian or English, no brand names" className={clsx(field, "h-12")} />
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={deal.remix} onChange={(e) => set({ remix: e.target.checked })} className="h-6 w-6 shrink-0 accent-[var(--ink)]" data-testid="open-remix" />
          <span className="text-body">Fans may remix each other&rsquo;s entries (the credit follows the chain)</span>
        </label>
        <details className="rounded-field bg-paper px-4 py-3 shadow-[inset_0_0_0_1px_var(--line)]">
          <summary className="cursor-pointer text-chip">The terms fans accept before they enter</summary>
          <p data-testid="open-terms" className="mt-2 text-caption text-ink-2">{terms}</p>
        </details>
      </Section>
      <Section title="Your side of the deal" testId="open-owner-section">
        <ul className="flex list-disc flex-col gap-1 pl-5 text-caption text-ink-2">
          <li>You fund and deliver every reward you listed{rules.rewards.some((r) => r.shared_along_chain) ? ", to the winner and, where marked, along the remix chain" : " to the winner"}. Drops never holds money.</li>
          <li>You credit the winner exactly as promised: &ldquo;{rules.credit}&rdquo;.</li>
          <li>You use the winning entry only within the licence fans grant, and you speak only for yourself: no claims on behalf of artists or brands you don&rsquo;t represent.</li>
          <li>You hide entries that break your rules, and you never pick against the rules you set.</li>
        </ul>
        <label className="flex min-h-11 items-start gap-3">
          <input type="checkbox" checked={deal.ownerTerms} onChange={(e) => set({ ownerTerms: e.target.checked })} data-testid="open-owner-terms"
            className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--ink)]" />
          <span className="text-body">I&rsquo;ll fund and deliver these rewards and keep to these owner terms.</span>
        </label>
      </Section>
      <FullAccountNote deal={deal} profile={profile} />
      <Problems items={problems} />
      <Bar onBack={onBack} next={{ label: "Next: Preview", disabled: problems.length > 0, onClick: onNext, testId: "open-preview" }} />
    </div>
  );
}

function PreviewStep({ type, deal, profile, audience, onBack, onEdit, onPublished }: BodyProps) {
  const now = useNow(30_000);
  const { isGuest } = useSession();
  const { toast, toastError } = useToast();
  const publish = usePublishOpenDrop();
  // null = not held; "blocklist" = words Drops never publishes (the database refuses even a draft).
  const [held, setHeld] = useState<string | null>(null);
  const draftable = held !== null && held !== "blocklist";
  const owner = previewOwner(profile, kindFor(audience));
  const art = useDealArt(deal, profile);
  const rules = rulesOf(deal);
  const full = parseRules(rules);
  const config = type.configSchema.safeParse(deal.config);
  const needsFullAccount = isGuest && hasPrize(deal);
  const blockers = [...askProblems(deal, type), ...prizeProblems(deal, now), ...rulesProblems(deal)];
  const ready = config.success && blockers.length === 0 && !needsFullAccount;

  const go = (asDraft: boolean) => {
    if (!config.success || !ready) return;
    const artCover = { kind: "post" };
    publish.mutate(
      {
        type: type.key, title: deal.title.trim(), brief: deal.brief.trim(), rules,
        config: { ...(config.data as Record<string, unknown>), ...(deal.quality ? { quality_bar: deal.quality } : {}), sound: chosenSound(deal.config) ?? defaultSound(dealMood(deal)) },
        // The For You art made for this Drop (src/drops/cover-art.ts): every card draws it.
        cover: deal.cover.kind === "video" ? { ...artCover, ...deal.cover, art } : { ...artCover, art },
        closesAt: deal.closesAt, ownerTerms: deal.ownerTerms, asDraft,
      },
      {
        onSuccess: (result) => {
          if (result.held) { setHeld(result.category ?? "hold"); return; }
          if (asDraft) { toast("Saved as a private draft. It needs a quick check before it can go live."); return; }
          onPublished(result.drop.id);
        },
        onError: toastError,
      },
    );
  };

  const summary: { k: string; v: string; step: StepKey; testId?: string }[] = [
    { k: "Fans make", v: formatName(type), step: "ask" },
    { k: "Posted as", v: deal.cover.kind === "video" ? "A short video" : "A post (art card)", step: "post" },
    { k: "Sound", v: soundSummary(chosenSound(deal.config), dealMood(deal)), step: "post", testId: "open-preview-sound" },
    { k: "Winner gets", v: full.rewards.length === 0 ? "Credit in the clip" : full.rewards.map((r) => r.label).join(" · "), step: "prize", testId: "open-preview-rewards" },
    { k: "Credit", v: full.credit, step: "prize" },
    { k: "Ends", v: `${endLabel(deal.closesAt)} · Bucharest time`, step: "prize" },
    { k: "Quality bar", v: `${QUALITY_COPY[deal.quality ?? "checked"].label} · ${QUALITY_COPY[deal.quality ?? "checked"].explainer}`, step: "rules", testId: "open-preview-quality" },
    { k: "Winner chosen by", v: `${DECISION_LABELS[full.decision].label} · ${full.votes_per_user} ${full.votes_per_user === 1 ? "vote" : "votes"} each`, step: "rules" },
  ];

  return (
    <div data-testid="open-preview-step" className="flex flex-col gap-5">
      <p className="text-body text-ink-2">This is exactly what fans see: the card in the feed, and the top of your Drop page.</p>
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-2">
          <span className="text-micro uppercase text-ink-2">In the feed</span>
          <ForYouPreview deal={deal} owner={owner} art={art} className="mx-auto max-w-[400px]" />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-micro uppercase text-ink-2">On your Drop page</span>
          <PreviewDropTop deal={deal} owner={owner} now={now} />
        </div>
      </div>
      <section aria-label="Summary" className="flex flex-col divide-y divide-line rounded-card bg-surface shadow-1">
        {summary.map((row) => (
          <div key={row.k} data-testid={row.testId} className="flex items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block text-caption text-ink-2">{row.k}</span>
              <span className="block break-words text-label">{row.v}</span>
            </span>
            <button type="button" onClick={() => onEdit(row.step)} className="h-11 shrink-0 rounded-pill px-3 text-chip text-ink-2 underline underline-offset-4 hover:text-ink">Edit</button>
          </div>
        ))}
      </section>
      <FullAccountNote deal={deal} profile={profile} />
      <Problems items={blockers} />
      {held !== null ? (
        <div role="status" data-testid="open-held" className="flex flex-col gap-3 rounded-card bg-warn-soft p-4">
          <p className="flex items-start gap-2 text-body text-warn"><AlertTriangle size={18} aria-hidden className="mt-0.5 shrink-0" />
            {draftable
              ? "Some of this wording needs a quick check before it can go live. Edit it, or keep it as a private draft (the bookmark)."
              : "Some words here can’t go on Drops. Edit the wording to continue."}</p>
          <Button size="sm" variant="secondary" className="self-start" onClick={() => onEdit("ask")}>Edit the wording</Button>
        </div>
      ) : null}
      <p className="text-caption text-ink-2">
        {profile ? `Publishing as ${profile.display_name} (@${profile.handle}).` : "When you publish, you sign up, log in or continue as a guest. Your draft is kept."} Every Drop gets a quick safety check before it goes live.
      </p>
      <Bar onBack={onBack}>
        {draftable ? (
          <button type="button" aria-label="Save as a private draft" title="Save as a private draft" onClick={() => go(true)} disabled={publish.isPending || !ready} data-testid="open-save-draft"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-pill bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--line)]">
            <Bookmark size={22} strokeWidth={1.75} aria-hidden />
          </button>
        ) : null}
        <Button block loading={publish.isPending} disabled={!ready || held !== null} onClick={() => go(false)} data-testid="open-publish">Publish Drop</Button>
      </Bar>
    </div>
  );
}

const ART_FROM: Record<CoverArt["from"], string> = {
  mark: "your logo's colours",
  photo: "your photo's colours",
  ask: "your ask and the format",
};
const PHOTO_ERRORS: Record<string, string> = {
  photo_held: "That photo needs a second look, so it isn't used. Try another one.",
  photo_too_big: "That photo is too big. Try a smaller one.",
  photo_type: "Use a JPEG, PNG or WebP photo.",
  not_authenticated: "Sign in to add a photo.",
  rate_limited: "Too many photos at once. Try again in a minute.",
};

/**
 * Step 3, the art (Daniel 13 Dec): the For You card exactly as it will look, made automatically
 * from the owner's mark, the format and the ask; an optional photo is shrunk, checked and focused
 * on its subject. Nothing to design.
 */
function CardArt({ deal, setDeal, owner, art, signedIn, onBusy }: {
  deal: Deal; setDeal: (d: Deal) => void; owner: PreviewOwner; art: CoverArt; signedIn: boolean; onBusy: (busy: boolean) => void;
}) {
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const input = useRef<HTMLInputElement>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setState({ busy: true, error: null });
    onBusy(true);
    try {
      const ready = await preparePhoto(file);
      const up = await uploadCoverPhoto(ready.blob);
      if (!up.ok) { setState({ busy: false, error: PHOTO_ERRORS[up.error] ?? "The photo didn't upload. Try again." }); return; }
      setDeal({ ...deal, photo: { path: up.path, focus: ready.focus, colors: ready.colors } });
      setState({ busy: false, error: null });
    } catch {
      setState({ busy: false, error: "That photo can't be read. Try a JPEG or PNG." });
    } finally {
      onBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div data-testid="open-card-art" className="flex flex-col gap-3">
      <ForYouPreview deal={deal} owner={owner} art={art} className="mx-auto max-w-[380px] lg:hidden" />
      <div className="flex flex-col gap-2 rounded-card bg-surface p-4 shadow-1">
        <p data-testid="open-art-made" className="flex flex-wrap items-center gap-2 text-caption text-ink-2">
          <span className="flex overflow-hidden rounded-pill shadow-[inset_0_0_0_1px_var(--line-2)]" aria-hidden>
            {[art.a, art.b, art.glow].map((c) => <span key={c} className="h-4 w-4" style={{ background: c }} />)}
          </span>
          <span><b className="text-ink">Your card&rsquo;s art is made for you</b> from {ART_FROM[art.from]}{art.motion === "still" ? "" : art.motion === "pulse" ? ", with a slow pulse" : ", with a slow drift"}{art.wordmark ? ", and your name as the mark" : ""}.</span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" data-testid="open-photo-input" aria-label="Add a photo to your card"
            onChange={(e) => void pick(e.target.files?.[0])} disabled={!signedIn || state.busy} />
          <Button size="sm" variant="secondary" loading={state.busy} disabled={!signedIn} onClick={() => input.current?.click()} data-testid="open-photo">
            {deal.photo ? "Change photo" : "Add a photo (optional)"}
          </Button>
          {deal.photo ? (
            <Button size="sm" variant="tertiary" onClick={() => setDeal({ ...deal, photo: null })} data-testid="open-photo-remove">Remove photo</Button>
          ) : null}
          <span className="min-w-0 flex-1 text-caption text-ink-3">
            {signedIn ? "We crop it around its subject and take its colours. It's checked before anyone sees it." : "Sign in to add a photo."}
          </span>
        </div>
        {state.error ? <p role="alert" data-testid="open-photo-error" className="text-caption text-warn">{state.error}</p> : null}
      </div>
    </div>
  );
}

/** Desktop: the card and the Drop page top beside the form, updating as you type (audit #24). */
function LivePreview({ deal, profile, audience }: { deal: Deal; profile: Profile | null; audience: Audience }) {
  const now = useNow(30_000);
  const [view, setView] = useState<"card" | "page">("card");
  const owner = previewOwner(profile, kindFor(audience));
  const art = useDealArt(deal, profile);
  return (
    <div data-testid="open-live-preview" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-micro uppercase text-ink-2">Live preview</span>
        <span className="text-caption text-ink-3">updates as you type</span>
      </div>
      <Segmented label="Preview" value={view} onChange={setView} options={[{ value: "card", label: "Feed card" }, { value: "page", label: "Drop page" }]} />
      {view === "card" ? <ForYouPreview deal={deal} owner={owner} art={art} testId="open-live-foryou" /> : <PreviewDropTop deal={deal} owner={owner} now={now} />}
    </div>
  );
}
