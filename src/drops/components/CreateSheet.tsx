"use client";

import { AlertCircle, Check, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { Chip } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { parseEntry } from "@/drops/registry";
import { fillHandle } from "@/drops/components/credit";
import { buildTerms } from "@/drops/rules";
import { askSpark, type SparkResult } from "@/drops/spark";
import type { RegisteredDropType } from "@/drops/types/types";
import { useCreateEntry } from "@/lib/api/drops";
import { useSession } from "@/lib/auth/session";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";

/**
 * The create sheet, the same for every type (DESIGN §8): header, live preview, the type's
 * Create, deterministic feedback chips, Spark, the terms tick, then Post.
 * `drop.config` has already been validated for `type` by the caller (typedDrop).
 */
export function CreateSheet({ drop, type, parent, others, termsAccepted, onTermsChange, onClose }: {
  drop: DropWithOwner;
  type: RegisteredDropType;
  /** The entry being remixed, if any. */
  parent: EntryWithAuthor | null;
  /** Published entries of the Drop, for uniqueness checks. */
  others: EntryWithAuthor[];
  termsAccepted: boolean;
  onTermsChange: (accepted: boolean) => void;
  onClose: () => void;
}) {
  const { profile } = useSession();
  const { toast, toastError } = useToast();
  const create = useCreateEntry(drop.id);

  const parentPayload = useMemo(() => (parent ? parseEntry(type, parent.payload) : null), [parent, type]);
  const [draft, setDraft] = useState<Record<string, unknown>>(() => (parentPayload ? type.remix(parentPayload) : type.emptyEntry(drop)));
  const [aiAssisted, setAiAssisted] = useState(false);
  const [spark, setSpark] = useState<{ loading: boolean; result: SparkResult | null }>({ loading: false, result: null });

  const otherPayloads = useMemo(
    () => others.map((e) => parseEntry(type, e.payload)).filter((p): p is Record<string, unknown> => p !== null),
    [others, type],
  );
  const feedback = useMemo(() => type.feedback(draft, drop, { others: otherPayloads, parent: parentPayload }), [type, draft, drop, otherPayloads, parentPayload]);

  const valid = type.entrySchema.safeParse(draft);
  const differs = !parentPayload || type.differs(parentPayload, draft);
  const canPost = valid.success && differs && termsAccepted;
  const credit = fillHandle(drop.rules.credit, profile?.handle);
  const terms = buildTerms({ ownerName: drop.owner.display_name, context: type.termsContext(drop), rules: { ...drop.rules, credit } });

  const onSpark = async () => {
    setSpark({ loading: true, result: null });
    setSpark({ loading: false, result: await askSpark({ dropId: drop.id, type: type.key, draft, parent: parentPayload }) });
  };

  const onPost = () => {
    if (!valid.success) return;
    create.mutate(
      { payload: valid.data, parentId: parent?.id ?? null, termsAccepted, aiAssisted },
      {
        onSuccess: (entry) => {
          toast(entry.status === "published" ? "Posted. It's open to votes and remixes." : "Held for a quick check before it goes live.");
          onClose();
        },
        onError: toastError,
      },
    );
  };

  return (
    <Sheet tall testId="create-sheet" onClose={onClose}
      title={parent ? `Remix @${parent.author.handle}` : type.label}
      caption={`${drop.owner.display_name} · ${drop.title}`}
      footer={
        <div className="flex flex-col gap-3">
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" checked={termsAccepted} onChange={(e) => onTermsChange(e.target.checked)} data-testid="drop-terms-accept" className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--ink)]" />
            <span className="text-caption text-ink-2">
              I accept the terms. Credit if it wins: <span className="font-semibold text-ink">&ldquo;{credit}&rdquo;</span>
            </span>
          </label>
          <Button block loading={create.isPending} disabled={!canPost} onClick={onPost} data-testid="create-submit">
            Post {type.noun}
          </Button>
        </div>
      }>
      <div className="flex flex-col gap-4">
        <div data-testid="create-preview" className="h-56 overflow-hidden rounded-card">
          <type.Preview drop={drop} payload={draft} author={profile} />
        </div>

        <type.Create drop={drop} value={draft} onChange={setDraft} parent={parentPayload} />

        <div className="flex flex-wrap gap-2" aria-label="Checks">
          {feedback.checks.map((check) => (
            <span key={check.label} data-testid="feedback-check" data-ok={check.ok}>
              <Chip tone={check.ok ? "ok" : "warn"} icon={check.ok ? <Check size={14} aria-hidden /> : <AlertCircle size={14} aria-hidden />} className="h-auto min-h-[30px] py-1.5">
                {check.hint}
              </Chip>
            </span>
          ))}
        </div>

        <div className="flex flex-col gap-3">
          <Button variant="secondary" size="sm" className="self-start" loading={spark.loading} onClick={onSpark} icon={<Sparkles size={16} aria-hidden />} data-testid="spark-button">
            Spark an idea
          </Button>
          {spark.result ? (
            <div data-testid="spark-result" className="slot flex flex-col gap-3 bg-paper p-4">
              {spark.result.ok ? (
                <>
                  <span className="text-micro uppercase text-ink-2">Spark &middot; AI-assisted</span>
                  {spark.result.ideas.map((idea) => {
                    const payload = parseEntry(type, idea.payload);
                    return (
                      <div key={idea.text} className="flex items-start justify-between gap-3">
                        <p className="font-serif text-quote">{idea.text}</p>
                        {payload ? (
                          <Button size="sm" variant="tertiary" onClick={() => { setDraft(payload); setAiAssisted(true); }}>Use this</Button>
                        ) : null}
                      </div>
                    );
                  })}
                </>
              ) : (
                <p className="text-body text-ink-2">Spark is offline — you can keep creating.</p>
              )}
            </div>
          ) : null}
        </div>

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
    </Sheet>
  );
}
