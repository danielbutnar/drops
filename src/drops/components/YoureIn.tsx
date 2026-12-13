"use client";

/**
 * "You're in" (PRODUCT_MODEL §5): after Post, the post becomes a stake. Where it stands, when the
 * results come, and the next move: share your clip (votes through your link count), or vote on
 * the others. While the safety check runs, it says only you see it.
 */
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { ClipButton } from "@/clip/ClipButton";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";

export function YoureIn({ entryId, held, reviewBy = null, stake, when, votesLeft, onVote, onClose, reminder }: {
  /** "Remind me when it ends" (a slot, so this sheet does not know about reminders). */
  reminder?: ReactNode;
  entryId: string;
  /** Quality bar "curated": the owner's handle; the hold is their review, not the safety check. */
  reviewBy?: string | null;
  /** The safety check is holding it: only the author sees it for now. */
  held: boolean;
  /** "#38 of 214 · 9 votes behind #3", or null before the ladder has it. */
  stake: string | null;
  /** "2 days left · results Sun 21:00". */
  when: string;
  votesLeft: number;
  onVote: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="You're in" caption={held ? (reviewBy ? "Waiting for review" : "Checking it now") : "Your entry is live"} onClose={onClose} testId="youre-in"
      footer={
        <div className="flex flex-col gap-2">
          {held ? null : <ClipButton entryId={entryId} label="Share your clip" variant="primary" size="lg" block />}
          {votesLeft > 0 ? (
            <Button variant={held ? "primary" : "secondary"} block onClick={onVote} data-testid="youre-in-vote">Vote on others · {votesLeft} left</Button>
          ) : held ? <Button block onClick={onClose}>Done</Button> : null}
        </div>
      }>
      <div className="flex flex-col gap-3 pb-2">
        <p className="flex items-start gap-2 text-body">
          <Check size={20} strokeWidth={2} aria-hidden className="mt-0.5 shrink-0 text-valid" />
          <span data-testid="youre-in-line" className="nums font-semibold">
            {held ? (reviewBy ? `Waiting for @${reviewBy}'s review. Only you can see it until then.` : "Only you see it for now: a quick safety check, then it goes live.") : [stake, when].filter(Boolean).join(" · ")}
          </span>
        </p>
        {held ? null : <p className="text-caption text-ink-2">We&rsquo;ll tell you here when it moves. Votes that come through your clip&rsquo;s link count.</p>}
        {reminder}
      </div>
    </Sheet>
  );
}
