"use client";

import { QUALITY_COPY, qualityBar } from "@/drops/quality";
import clsx from "clsx";
import { Check, Coffee, CornerLeftUp, MessageSquareQuote, PenLine, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { parseEntry } from "@/drops/registry";
import { ChecksPanel } from "@/drops/components/Checks";
import { ConfirmDialog } from "@/drops/components/ConfirmDialog";
import { fillHandle } from "@/drops/components/credit";
import { buildTerms } from "@/drops/rules";
import { askSpark, type SparkResult } from "@/drops/spark";
import type { RegisteredDropType } from "@/drops/types/types";
import { useCreateEntry } from "@/lib/api/drops";
import { useSession } from "@/lib/auth/session";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";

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
  // Spark never overwrites the fan's own words for good: their draft stays one tap away.
  const [ownDraft, setOwnDraft] = useState<{ draft: Record<string, unknown>; ai: boolean } | null>(null);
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

  return (
    <Sheet tall testId="create-sheet" onClose={requestClose}
      title={parent ? `Remix @${parent.author.handle}` : type.label}
      caption={`${drop.owner.display_name} · ${drop.title}`}
      footer={
        <div className="flex flex-col gap-3">
          <p className="flex items-start gap-2 text-caption text-ink-2">
            <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-valid" />
            <span>Rules accepted. Credit if it wins: <span className="font-semibold text-ink">&ldquo;{credit}&rdquo;</span></span>
          </p>
          <Button block loading={create.isPending} disabled={!ready || !termsAccepted} onClick={onPost} data-testid="create-submit">
            Post {type.noun}
          </Button>
        </div>
      }>
      <div className="flex flex-col gap-4">
        <div data-testid="create-preview" className={clsx(type.createPreviewClass ?? "h-56", "overflow-hidden rounded-card")}>
          <type.Preview drop={drop} payload={draft} author={profile} live />
        </div>

        <type.Create drop={drop} value={draft} onChange={setDraft} parent={parentPayload} />

        <ChecksPanel checks={feedback.checks} started={started} />

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button variant="secondary" size="sm" loading={spark.loading} onClick={onSpark} icon={<Sparkles size={16} aria-hidden />} data-testid="spark-button">
              {spark.result?.ok ? "Spark again" : "Spark an idea"}
            </Button>
            <span className="text-caption text-ink-2">Stuck? Get starting points, then make them yours.</span>
          </div>
          {spark.result ? (
            <div data-testid="spark-result" className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line)]">
              {spark.result.ok ? (
                <>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="flex items-center gap-2 text-micro uppercase text-ink-2">
                      Starting points
                      <span className="inline-flex items-center gap-1 rounded-pill bg-ai-soft px-1.5 py-0.5 text-[0.6875rem] font-bold leading-4 text-ai"><Sparkles size={12} aria-hidden /> AI</span>
                    </span>
                    <span className="text-caption text-ink-3">Edit before you post</span>
                  </div>
                  <ol className="flex flex-col gap-2">
                    {spark.result.ideas.map((idea, i) => {
                      const payload = parseEntry(type, idea.payload);
                      const inDraft = payload !== null && JSON.stringify(payload) === JSON.stringify(draft);
                      return (
                        <li key={idea.text} data-testid="spark-idea" data-in-draft={inDraft || undefined}
                          className={clsx("flex flex-col gap-2 rounded-field bg-surface p-3", inDraft ? "shadow-[inset_0_0_0_1.5px_var(--ink-3)]" : "shadow-[inset_0_0_0_1px_var(--line)]")}>
                          <span className="flex items-start gap-2.5">
                            <span aria-hidden className="nums mt-0.5 font-mono text-mono text-ink-3">{String(i + 1).padStart(2, "0")}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block break-words font-serif text-quote">{idea.text}</span>
                              {idea.note ? <span className="mt-0.5 block text-caption text-ink-2">{idea.note}</span> : null}
                            </span>
                          </span>
                          {payload ? (
                            inDraft ? (
                              <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 self-end">
                                <span className="flex items-center gap-1.5 text-caption text-ink-2"><PenLine size={14} aria-hidden /> In your draft: now make it yours</span>
                                {ownDraft ? (
                                  <Button size="sm" variant="secondary" data-testid="spark-back"
                                    onClick={() => { setDraft(ownDraft.draft); setAiAssisted(ownDraft.ai); setOwnDraft(null); }}>Back to my draft</Button>
                                ) : null}
                              </span>
                            ) : (
                              <Button size="sm" className="self-end" icon={<CornerLeftUp size={16} aria-hidden />}
                                onClick={() => {
                                  // Keep the fan's own draft (not an earlier idea) to go back to.
                                  if (started && ownDraft === null) setOwnDraft({ draft, ai: aiAssisted });
                                  setDraft(payload); setAiAssisted(true);
                                  // Back to the maker, where the idea is now the draft to rework.
                                  document.querySelector('[data-testid="create-sheet"] [data-testid="create-preview"]')?.scrollIntoView({ behavior: "smooth", block: "start" });
                                }}>Start from this</Button>
                            )
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                  {spark.result.critique ? (
                    <div data-testid="spark-critique" className="flex items-start gap-2.5 rounded-field bg-sunken p-3">
                      <MessageSquareQuote size={18} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-ink-2" />
                      <div className="min-w-0">
                        <p className="text-micro uppercase text-ink-2">On your draft</p>
                        <p className="text-body">{spark.result.critique}</p>
                      </div>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="flex items-start gap-2 text-body text-ink-2" data-testid="spark-resting">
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
        </div>

        {qualityBar(drop.config) !== "open" ? <p data-testid="create-quality-bar" className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">{QUALITY_COPY[qualityBar(drop.config)].rule}.</p> : null}
        <details className="rounded-field bg-sunken px-4 py-3">
          <summary className="cursor-pointer text-chip">Read the terms</summary>
          <p data-testid="drop-terms-text" className="mt-2 text-caption text-ink-2">{terms}</p>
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
