"use client";

import { useState, type FormEvent } from "react";
import { CommentMenu } from "@/components/social/ContentMenu";
import { Avatar, timeAgo } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useAddComment, useComments } from "@/lib/api/social";
import type { CommentTarget } from "@/lib/types";
import { useNow } from "@/lib/useNow";

/**
 * Comments on an entry or a Drop: the form, then the list (newest first). Posting goes through
 * add_comment, which runs the moderation check in the database: held comments say so.
 */
export function Comments({ kind, targetId, emptyBody }: { kind: CommentTarget; targetId: string; emptyBody?: string }) {
  const now = useNow(60_000);
  const { toast, toastError } = useToast();
  const comments = useComments(kind, targetId);
  const addComment = useAddComment(kind, targetId);
  const [body, setBody] = useState("");

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (text === "") return;
    addComment.mutate(text, {
      onSuccess: (result) => { setBody(""); toast(result.held ? "Held for a quick check before it shows." : "Comment posted."); },
      onError: toastError,
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={onSubmit} className="flex items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Add a comment</span>
          <textarea rows={1} maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} data-testid="comment-input" aria-label="Add a comment"
            className="block min-h-12 w-full resize-none rounded-field bg-surface px-4 py-3 text-body shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none" />
        </label>
        <Button type="submit" variant="secondary" size="sm" className="h-12" loading={addComment.isPending} disabled={body.trim() === ""} data-testid="comment-submit">Post</Button>
      </form>
      {comments.isLoading ? <SkeletonRows rows={2} /> : comments.isError ? <ErrorState error={comments.error} onRetry={() => void comments.refetch()} /> : (comments.data ?? []).length === 0 ? (
        <EmptyState title="No comments yet" body={emptyBody ?? "Say what you'd change, or why it should win."} />
      ) : (
        <ul className="flex flex-col gap-3">
          {(comments.data ?? []).map((comment) => (
            <li key={comment.id} data-testid="comment-item" className="flex gap-3">
              <Avatar name={comment.author.display_name} avatar={comment.author.avatar} size={32} />
              <div className="min-w-0 flex-1">
                <p className="text-caption text-ink-2">
                  <span className="font-semibold text-ink">@{comment.author.handle}</span>
                  {now ? ` · ${timeAgo(comment.created_at, now)}` : ""}
                  {comment.status === "pending" ? " · held for a quick check, only you see it for now" : ""}
                </p>
                <p className="break-words text-body">{comment.body}</p>
              </div>
              <CommentMenu comment={comment} kind={kind} targetId={targetId} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The rail's comment button opens this: the same list in a bottom sheet over the feed. */
export function CommentsSheet({ kind, targetId, title, onClose }: { kind: CommentTarget; targetId: string; title: string; onClose: () => void }) {
  return (
    <Sheet title="Comments" caption={title} onClose={onClose} testId="comments-sheet">
      <Comments kind={kind} targetId={targetId} />
    </Sheet>
  );
}
