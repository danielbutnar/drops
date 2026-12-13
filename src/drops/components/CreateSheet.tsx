"use client";

import { FitError } from "@/ai/precheck";
import { QUALITY_COPY, qualityBar } from "@/drops/quality";
import clsx from "clsx";
import { AlertTriangle, Check, ChevronDown, Coffee, Loader2, Sparkles, Undo2 } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { DESKTOP, useMedia } from "@/components/shell/useMedia";
import { parseEntry } from "@/drops/registry";
import { ConfirmDialog } from "@/drops/components/ConfirmDialog";
import { fillHandle } from "@/drops/components/credit";
import { buildTerms } from "@/drops/rules";
import { askSpark, type SparkResult } from "@/drops/spark";
import { AiTag, Checklist } from "@/drops/types/shared/ui";
import type { RegisteredDropType } from "@/drops/types/types";
import { useCreateEntry } from "@/lib/api/drops";
import { useSession } from "@/lib/auth/session";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";

/** The desktop stage keeps an object's own shape where it has one (a poster is 4:5), centred in the left column. */
const DESK_STAGE: Record<string, string> = {
  lineup: "lg:mx-auto lg:aspect-[4/5] lg:w-auto lg:max-w-full",
};

type SavedDraft = { draft: Record<string, unknown>; aiAssisted: boolean; spark: SparkResult | null };
function readDraft(key: string): SavedDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = JSON.parse(sessionStorage.getItem(key) ?? "null") as SavedDraft | null;
    return raw && typeof raw === "object" && raw.draft && typeof raw.draft === "object" ? raw : null;
  } catch {
    return null;
  }
}

/**
 * The create sheet, the same for every type (DESIGN §8): header, live preview, the type's
 * Create, deterministic feedback chips, Spark, the terms tick, then Post.
 * `drop.config` has already been validated for `type` by the caller (typedDrop).
 */
export function CreateSheet({ drop, type, parent, others, termsAccepted, onClose, onPosted }: {
  drop: DropWithOwner;
  type: RegisteredDropType;
  /** The entry being remixed, if any. */
  parent: EntryWithAuthor | null;
  /** Published entries of the Drop, for uniqueness checks. */
  others: EntryWithAuthor[];
  /** The viewer accepted the Drop's rules on the full-page rules screen (RulesScreen). */
  termsAccepted: boolean;
  onClose: () => void;
  /** After Post: the caller turns the post into a stake ("You're in", PRODUCT_MODEL §5). */
  onPosted?: (entry: { id: string; status: string }) => void;
}) {
  const { profile } = useSession();
  const { toast, toastError } = useToast();
  const create = useCreateEntry(drop.id);

  const parentPayload = useMemo(() => (parent ? parseEntry(type, parent.payload) : null), [parent, type]);
  // Drafts survive (UX audit #9): the draft and the Spark ideas live in sessionStorage per Drop
  // and parent, so Back, a reload or a closed sheet never loses them.
  const storeKey = `drops:draft:${drop.id}:${parent?.id ?? "new"}`;
  const [start] = useState(() => (parentPayload ? type.remix(parentPayload) : type.emptyEntry(drop)));
  const [saved] = useState(() => readDraft(storeKey));
  const [draft, setDraft] = useState<Record<string, unknown>>(() => saved?.draft ?? start);
  const [aiAssisted, setAiAssisted] = useState(() => saved?.aiAssisted ?? false);
  const [termsOpen, setTermsOpen] = useState(false);
  // Spark never overwrites the fan's own words for good: their draft stays one tap away.
  const [ownDraft, setOwnDraft] = useState<{ draft: Record<string, unknown>; ai: boolean } | null>(null);
  const tryIdea = (payload: Record<string, unknown>) => {
    if (ownDraft === null) setOwnDraft({ draft, ai: aiAssisted });
    setDraft(payload);
    setAiAssisted(true);
    // Back to the editor, where the idea is now the draft to rework. A studio's stage is pinned
    // in view already: the fan stays at the ideas to compare the next one.
    if (type.studio !== true) requestAnimationFrame(() => (document.querySelector('[data-testid="create-sheet"] [data-testid="line-input"]')
      ?? document.querySelector('[data-testid="create-sheet"] [data-testid="create-preview"]'))?.scrollIntoView({ block: "center", behavior: "smooth" }));
  };
  const backToMine = () => {
    if (!ownDraft) return;
    setDraft(ownDraft.draft);
    setAiAssisted(ownDraft.ai);
    setOwnDraft(null);
  };
  const [spark, setSpark] = useState<{ loading: boolean; result: SparkResult | null }>(() => ({ loading: false, result: saved?.spark ?? null }));
  const [askDiscard, setAskDiscard] = useState(false);
  const started = JSON.stringify(draft) !== JSON.stringify(start);
  const dirty = started || spark.result !== null;
  useEffect(() => {
    try {
      if (dirty) sessionStorage.setItem(storeKey, JSON.stringify({ draft, aiAssisted, spark: spark.result }));
      else sessionStorage.removeItem(storeKey);
    } catch { /* private mode: drafts just don't persist */ }
  }, [storeKey, dirty, draft, aiAssisted, spark.result]);
  const discard = useCallback(() => {
    try { sessionStorage.removeItem(storeKey); } catch { /* ignore */ }
    onClose();
  }, [storeKey, onClose]);
  const requestClose = useCallback(() => { if (dirty) setAskDiscard(true); else onClose(); }, [dirty, onClose]);

  const otherPayloads = useMemo(
    () => others.map((e) => parseEntry(type, e.payload)).filter((p): p is Record<string, unknown> => p !== null),
    [others, type],
  );
  const feedback = useMemo(() => type.feedback(draft, drop, { others: otherPayloads, parent: parentPayload }), [type, draft, drop, otherPayloads, parentPayload]);

  const valid = type.entrySchema.safeParse(draft);
  const differs = !parentPayload || type.differs(parentPayload, draft);
  const ready = valid.success && differs;
  const rootAuthor = parent ? (parent.root_id && parent.root_id !== parent.id ? others.find((e) => e.id === parent.root_id)?.author.handle : parent.author.handle) : null;
  const credit = fillHandle(drop.rules.credit, profile?.handle, { parent: parent?.author.handle, root: rootAuthor });
  const terms = buildTerms({ ownerName: drop.owner.display_name, context: type.termsContext(drop), rules: { ...drop.rules, credit } });

  const onSpark = async () => {
    setSpark({ loading: true, result: null });
    setSpark({ loading: false, result: await askSpark({ dropId: drop.id, type: type.key, draft, parent: parentPayload }) });
  };

  const onPost = () => {
    if (!termsAccepted || !valid.success) return;
    create.mutate(
      { payload: valid.data, parentId: parent?.id ?? null, termsAccepted, aiAssisted },
      {
        onSuccess: (entry) => {
          if (onPosted) onPosted({ id: entry.id, status: entry.status });
          else toast(entry.status === "published" ? "Posted. It's open to votes and remixes."
            : (entry.moderation as { held_by?: string } | null)?.held_by === "owner_review" ? `Waiting for @${drop.owner.handle}'s review. Only you can see it until then.`
            : "Held for a quick check before it goes live.");
          discard();
        },
        onError: toastError,
      },
    );
  };

  // Studio types (a 3D object): the stage is pinned above the editor on a phone. From 1024 px every type
  // opens as the same desktop studio (Daniel 13 Dec 02:30): the preview is the hero on the left, full height,
  // and the controls scroll on their own in the right column.
  // On a phone the work area comes first (Daniel 13 Dec 07:47): the preview is a 96 px live strip, collapsed
  // by default, and one tap opens it to the type's full stage. It stays mounted either way (one render, the
  // same live draft); only its box changes, and the type's container queries lay it out for that box.
  const studio = type.studio === true;
  const desk = useMedia(DESKTOP);
  const [stageOpen, setStageOpen] = useState(false);
  // The preview draws the draft a beat behind the keys: typing stays urgent, the cover (SVG, grain, fit) follows.
  const shown = useDeferredValue(draft);
  let shownText = "";
  try { shownText = type.entryText(shown).trim(); } catch { /* a draft mid-edit */ }
  // Open, the chevron sits on the stage's right edge at mid-height: the stages keep that band clear
  // (chips top, player and time bottom; the bottom-right corner held the song's "-2:16").
  const toggle = (
    <button type="button" data-testid="preview-toggle" aria-expanded={stageOpen} onClick={() => setStageOpen((v) => !v)}
      aria-label={stageOpen ? "Make the preview small" : "Show the full preview"}
      className={clsx("grid size-11 shrink-0 place-items-center", stageOpen && "absolute right-1 top-1/2 -translate-y-1/2")}>
      <span className="grid size-8 place-items-center rounded-pill bg-art-chip text-cream shadow-1">
        <ChevronDown size={18} strokeWidth={2.25} aria-hidden className={clsx("transition-transform", stageOpen && "rotate-180")} />
      </span>
    </button>
  );
  const preview = desk || stageOpen ? (
    <div data-testid="create-preview" data-open={desk ? undefined : true}
      className={clsx(studio ? clsx(type.createPreviewClass ?? "h-[clamp(200px,36dvh,380px)]") : clsx(type.createPreviewClass ?? "h-56", "rounded-card"),
        "relative overflow-hidden lg:h-full lg:rounded-card", DESK_STAGE[type.key])}>
      <type.Preview drop={drop} payload={shown} author={profile} live />
      {desk ? null : toggle}
    </div>
  ) : (
    // Phone: one compact live row, the thumbnail beside the words; the type's tile layout (its ≤220 px
    // container branch) draws the thumbnail.
    <div data-testid="create-preview" data-compact className={clsx("flex items-center gap-3", studio && "px-gutter pb-2")}>
      {/* The thumbnail opens the stage too (the chevron is the control for keyboards and readers). It draws the
          type's still tile (live off): no 3D stage or its drag hints squeezed into 80 px, and no WebGL while typing. */}
      <div aria-hidden onClick={() => setStageOpen(true)} className="relative size-20 shrink-0 cursor-pointer overflow-hidden rounded-card shadow-1 *:min-h-0! *:h-full">
        <type.Preview drop={drop} payload={shown} author={profile} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-micro uppercase text-ink-2">Live preview</p>
        <p data-testid="create-preview-text" className={clsx("line-clamp-2 text-label font-semibold leading-5", !shownText && "text-ink-3")}>{shownText || `Your ${type.noun} shows here`}</p>
      </div>
      {toggle}
    </div>
  );
  const first = feedback.checks.find((c) => !c.ok);
  const creditLine = (
    <p className="flex items-start gap-2 text-caption text-ink-2">
      <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-valid" />
      <span>Rules accepted. Credit if it wins: <span className="font-semibold text-ink">&ldquo;{credit}&rdquo;</span></span>
    </p>
  );

  return (
    <Sheet tall testId="create-sheet" onClose={requestClose}
      title={parent ? `Remix @${parent.author.handle}` : studio ? drop.title : type.label}
      caption={studio ? `${type.label} · ${drop.owner.display_name}` : `${drop.owner.display_name} · ${drop.title}`}
      hero={preview} wide heroInBody={!studio} heroAfter={!studio && type.previewAfter === true}
      footer={studio ? (
        <div className="flex items-center gap-3">
          <p aria-live="polite" data-testid="create-status" className="flex min-w-0 flex-1 items-center gap-2 text-[0.875rem] leading-5">
            {!first ? <span className="grid size-[18px] shrink-0 place-items-center rounded-pill bg-ok text-paper"><Check size={12} strokeWidth={3} aria-hidden /></span>
              : first.warn ? <AlertTriangle size={18} className="shrink-0 text-warn" aria-hidden />
              : <span aria-hidden className="size-[18px] shrink-0 rounded-pill border-[1.5px] border-dashed border-ink-3" />}
            <span className="min-w-0 truncate font-semibold text-ink">{first ? (first.short ?? first.hint) : `${feedback.checks.length} of ${feedback.checks.length} checks pass`}</span>
          </p>
          <Button loading={create.isPending} disabled={!ready || !termsAccepted} onClick={onPost} data-testid="create-submit" className="shrink-0">Post {type.noun}</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {creditLine}
          <Button block loading={create.isPending} disabled={!ready || !termsAccepted} onClick={onPost} data-testid="create-submit">
            Post {type.noun}
          </Button>
        </div>
      )}>
      <div className="flex flex-col gap-4">
<type.Create drop={drop} value={draft} onChange={setDraft} parent={parentPayload}
          assist={{ tryIdea, back: ownDraft ? backToMine : null }} onAiAssist={() => setAiAssisted(true)}
          ai={{ assisted: aiAssisted, set: setAiAssisted }} />

        <Checklist checks={feedback.checks} />
        {studio ? creditLine : null}

        {type.ownAi || type.spark === false ? null : <div className="flex flex-col gap-3">
          {/* Spark: a quiet row, not a button that competes with Post. */}
          <button type="button" data-testid="spark-button" disabled={spark.loading} onClick={onSpark}
            className="flex min-h-12 w-full items-center gap-2.5 rounded-field bg-paper px-3.5 text-left shadow-1 transition-colors hover:bg-sunken disabled:opacity-70">
            {spark.loading ? <Loader2 size={16} aria-hidden className="shrink-0 animate-spin text-ai" /> : <Sparkles size={16} aria-hidden className="shrink-0 text-ai" />}
            <span className="min-w-0 flex-1 text-[0.9375rem] font-semibold">{spark.result?.ok ? "Ask Spark again" : "Stuck? Ask Spark for 3 ideas"}</span>
            <AiTag>AI</AiTag>
          </button>
          {spark.result ? (
            <div data-testid="spark-result" className="overflow-hidden rounded-card bg-paper shadow-1">
              {spark.result.ok ? (
                <>
                  <div className="flex items-center gap-2 px-3.5 pb-2 pt-3">
                    <Sparkles size={14} aria-hidden className="text-ai" />
                    <span className="text-micro uppercase text-ink-2">Spark ideas</span>
                    <span className="ml-auto"><AiTag>AI-assisted if used</AiTag></span>
                  </div>
                  {spark.result.critique ? (
                    <div data-testid="spark-critique" className="border-t border-line px-3.5 py-3 shadow-[inset_2px_0_0_var(--ai)]">
                      <p className="text-micro uppercase text-ai">On your draft</p>
                      <p className="mt-1 text-body text-ink">{spark.result.critique}</p>
                    </div>
                  ) : null}
                  {spark.result.ideas.map((idea) => {
                    const payload = parseEntry(type, idea.payload);
                    // The AI is held to the fan's rules: each idea is scored by the type's own checks.
                    const scored = payload ? type.feedback(payload, drop, { others: otherPayloads, parent: parentPayload }) : null;
                    const passing = scored ? scored.checks.filter((c) => c.ok).length : 0;
                    const inDraft = payload !== null && JSON.stringify(payload) === JSON.stringify(draft);
                    return (
                      <div key={idea.text} data-testid="spark-idea" data-in-draft={inDraft || undefined}
                        className="flex items-start gap-3 border-t border-line px-3.5 py-3 shadow-[inset_2px_0_0_var(--ai)]">
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-[1rem] font-semibold leading-6 text-ink">{idea.text}</p>
                          {idea.note ? <p className="mt-0.5 text-caption text-ink-2">{idea.note}</p> : null}
                          {scored ? (
                            <p data-testid="spark-idea-checks" className={clsx("nums mt-1 font-mono text-mono", passing === scored.checks.length ? "text-ok" : "text-ink-3")}>
                              {passing}/{scored.checks.length} CHECKS
                            </p>
                          ) : null}
                        </div>
                        {payload ? (
                          inDraft
                            ? <span className="shrink-0 self-center font-mono text-mono text-ink-3">IN YOUR DRAFT</span>
                            : <Button size="sm" variant="secondary" className="shrink-0" data-testid="spark-try" onClick={() => tryIdea(payload)}>Try</Button>
                        ) : null}
                      </div>
                    );
                  })}
                  {ownDraft ? (
                    <button type="button" data-testid="spark-back" onClick={backToMine}
                      className="flex min-h-11 w-full items-center gap-2 border-t border-line px-3.5 text-[0.875rem] font-semibold text-ink-2 hover:text-ink">
                      <Undo2 size={16} aria-hidden /> Back to my draft
                    </button>
                  ) : null}
                  <p className="border-t border-line px-3.5 py-2.5 text-caption text-ink-3">Try puts it in your draft to edit. Posting it tags your entry AI-assisted.</p>
                </>
              ) : (
                <p className="flex items-start gap-2 px-3.5 py-3 text-body text-ink-2" data-testid="spark-resting">
                  <Coffee size={18} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0" />
                  {spark.result.reason === "busy"
                    ? "Spark needs a breather. Try again in a minute; you can keep creating."
                    : spark.result.reason === "signin"
                      ? "Spark ideas come with an account: join in one tap, or keep creating on your own."
                      : spark.result.message ?? "Spark is resting. You can keep creating."}
                </p>
              )}
            </div>
          ) : null}
        </div>}

        {qualityBar(drop.config) !== "open" ? <p data-testid="create-quality-bar" className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">{QUALITY_COPY[qualityBar(drop.config)].rule}.</p> : null}
        {create.error instanceof FitError ? <p role="alert" data-testid="create-fit" className="rounded-field bg-sunken px-4 py-3 text-body shadow-[inset_0_0_0_1.5px_var(--warn)]">{create.error.friendly}</p> : null}
        {/* The terms render only while open: a closed <details> still lays its text out (content-visibility), under the line below. */}
        <details className="rounded-field bg-sunken px-4 py-3" onToggle={(e) => setTermsOpen(e.currentTarget.open)}>
          <summary className="cursor-pointer text-chip">Read the terms</summary>
          {termsOpen ? <p data-testid="drop-terms-text" className="mt-2 text-caption text-ink-2">{terms}</p> : null}
        </details>

        <p className="text-caption text-ink-2">
          {profile ? `Posting as @${profile.handle}` : "Posting creates your account in one tap"}
          {drop.rules.remix_allowed ? " · open to remix" : ""} &middot; credited if it&rsquo;s made real
          {aiAssisted ? " · tagged AI-assisted" : ""}
        </p>
      </div>
      {askDiscard ? (
        <ConfirmDialog title={`Discard your ${type.noun}?`} body={`What you made${spark.result ? " and the Spark ideas" : ""} will be gone.`}
          confirmLabel="Discard" cancelLabel="Keep editing" danger irreversible={false}
          onConfirm={discard} onCancel={() => setAskDiscard(false)} testId="discard-dialog" />
      ) : null}
    </Sheet>
  );
}
