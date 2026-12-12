"use client";

import clsx from "clsx";
import { Heart } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CommentMenu } from "@/components/social/ContentMenu";
import { useLikeState } from "@/components/social/likes";
import { langOf } from "@/components/social/social-utils";
import { Avatar, formatCount, timeAgo } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useAddComment, useComments, useSearch } from "@/lib/api/social";
import { useSession } from "@/lib/auth/session";
import type { CommentTarget, CommentWithAuthor } from "@/lib/types";
import { useNow } from "@/lib/useNow";

/**
 * Comments on an entry or a Drop (UX audit #15, TikTok/Instagram convention): top comments first
 * (or newest), a heart per comment, a Creator/Author badge, and the composer with your avatar
 * and an "Add a comment…" prompt at the bottom (pinned in the sheet). Posting goes through
 * add_comment, which runs the moderation check in the database: held comments say so.
 */
type Roles = { ownerId?: string | null; authorId?: string | null };
type Sort = "top" | "new";

function CommentLike({ comment }: { comment: CommentWithAuthor }) {
  const like = useLikeState("comment", comment.id, comment.likes_count ?? 0);
  if (comment.status !== "published") return null;
  return (
    <button type="button" onClick={like.toggle} disabled={like.pending} aria-pressed={like.liked} data-testid="comment-like"
      aria-label={like.liked ? "Unlike comment" : "Like comment"}
      className={clsx("flex h-11 min-w-11 shrink-0 flex-col items-center justify-center rounded-pill", like.liked ? "text-heat" : "text-ink-2")}>
      <Heart size={16} strokeWidth={1.75} fill={like.liked ? "currentColor" : "none"} aria-hidden />
      <span className="nums text-[11px] leading-3">{like.count > 0 ? formatCount(like.count, { compact: true }) : ""}</span>
    </button>
  );
}

function Badge({ comment, roles }: { comment: CommentWithAuthor; roles: Roles }) {
  if (roles.ownerId && comment.author_id === roles.ownerId) {
    const label = comment.author.kind === "artist" ? "Artist" : "Creator";
    return <span className="ml-1.5 rounded-tag bg-volt px-1.5 py-0.5 text-[11px] font-semibold uppercase leading-3 text-volt-ink">{label}</span>;
  }
  if (roles.authorId && comment.author_id === roles.authorId) {
    return <span className="ml-1.5 rounded-tag px-1.5 py-0.5 text-[11px] font-semibold uppercase leading-3 text-ink shadow-[inset_0_0_0_1px_var(--line-2)]">Author</span>;
  }
  return null;
}

export function CommentList({ kind, targetId, emptyBody, ownerId, authorId }: { kind: CommentTarget; targetId: string; emptyBody?: string } & Roles) {
  const now = useNow(60_000);
  const comments = useComments(kind, targetId);
  const [sort, setSort] = useState<Sort>("top");
  const list = [...(comments.data ?? [])];
  if (sort === "top") {
    list.sort((a, b) => (b.likes_count ?? 0) - (a.likes_count ?? 0) || b.created_at.localeCompare(a.created_at));
  }
  if (comments.isLoading) return <SkeletonRows rows={2} />;
  if (comments.isError) return <ErrorState error={comments.error} onRetry={() => void comments.refetch()} />;
  if (list.length === 0) return <EmptyState title="No comments yet" body={emptyBody ?? "Say what you'd change, or why it should win."} />;
  return (
    <div className="flex flex-col gap-2">
      {list.length > 1 ? (
        <div role="tablist" aria-label="Sort comments" className="-ml-3 flex gap-1">
          {(["top", "new"] as const).map((value) => (
            <button key={value} type="button" role="tab" aria-selected={sort === value} onClick={() => setSort(value)} data-testid={`comments-sort-${value}`}
              className={clsx("h-11 rounded-pill px-3 text-chip", sort === value ? "text-ink underline decoration-2 underline-offset-8" : "text-ink-2")}>
              {value === "top" ? "Top" : "Newest"}
            </button>
          ))}
        </div>
      ) : null}
      <ul className="flex flex-col gap-3">
        {list.map((comment) => (
          <li key={comment.id} data-testid="comment-item" className="flex gap-3">
            <Avatar name={comment.author.display_name} avatar={comment.author.avatar} size={32} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center text-caption text-ink-2">
                <span className="font-semibold text-ink">@{comment.author.handle}</span>
                <Badge comment={comment} roles={{ ownerId, authorId }} />
                <span>{now ? ` · ${timeAgo(comment.created_at, now)}` : ""}</span>
                {comment.status === "pending" ? <span>&nbsp;· held for a quick check, only you see it for now</span> : null}
              </p>
              <p lang={langOf(comment.body)} className="break-words text-body">{comment.body}</p>
            </div>
            <CommentLike comment={comment} />
            <CommentMenu comment={comment} kind={kind} targetId={targetId} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CommentComposer({ kind, targetId }: { kind: CommentTarget; targetId: string }) {
  const { profile } = useSession();
  const { toast, toastError } = useToast();
  const addComment = useAddComment(kind, targetId);
  const [body, setBody] = useState("");
  // @-autocomplete: the word being typed at the end, when it starts with @ (UX audit #14).
  const mention = /(^|\s)@([\p{L}\p{N}_.-]{2,30})$/u.exec(body);
  const search = useSearch(mention ? mention[2] : "");
  const people = mention ? (search.data?.profiles ?? []).slice(0, 4) : [];
  const pick = (handle: string) => {
    if (!mention) return;
    setBody(`${body.slice(0, body.length - mention[2].length - 1)}@${handle} `);
  };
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
    <div className="flex flex-col gap-2">
      {people.length > 0 ? (
        <ul aria-label="People to mention" data-testid="mention-suggestions" className="flex flex-col rounded-field bg-surface shadow-1">
          {people.map((person) => (
            <li key={person.id}>
              <button type="button" onClick={() => pick(person.handle)} data-testid="mention-option"
                className="flex min-h-11 w-full items-center gap-3 px-3 py-1.5 text-left active:bg-raised">
                <Avatar name={person.display_name} avatar={person.avatar} size={28} />
                <span className="min-w-0 flex-1 truncate text-body">{person.display_name} <span className="text-ink-2">@{person.handle}</span></span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={onSubmit} className="flex items-end gap-2">
        <Avatar name={profile?.display_name ?? "You"} avatar={profile?.avatar} size={36} className="mb-1.5 shrink-0" />
        <label className="min-w-0 flex-1">
          <span className="sr-only">Add a comment</span>
          <textarea rows={1} maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} data-testid="comment-input" aria-label="Add a comment"
            placeholder="Add a comment…"
            onKeyDown={(e) => {
              // Enter posts, Shift+Enter is a new line; never mid-composition (IME).
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); }
            }}
            className="block min-h-12 w-full resize-none rounded-field bg-sunken px-4 py-3 text-body shadow-[inset_0_0_0_1px_var(--line)] [field-sizing:content] placeholder:text-ink-2 focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none" />
        </label>
        <Button type="submit" variant="secondary" size="sm" className="h-12" loading={addComment.isPending} disabled={body.trim() === ""} data-testid="comment-submit">Post</Button>
      </form>
    </div>
  );
}

/** Inline on the entry page: the list, then the composer under it. */
export function Comments({ kind, targetId, emptyBody, ownerId, authorId }: { kind: CommentTarget; targetId: string; emptyBody?: string } & Roles) {
  return (
    <div className="flex flex-col gap-4">
      <CommentList kind={kind} targetId={targetId} emptyBody={emptyBody} ownerId={ownerId} authorId={authorId} />
      <CommentComposer kind={kind} targetId={targetId} />
    </div>
  );
}

/** The rail's comment button opens this: the list in a bottom sheet, the composer pinned under it. */
export function CommentsSheet({ kind, targetId, title, onClose, ownerId, authorId }: { kind: CommentTarget; targetId: string; title: string; onClose: () => void } & Roles) {
  return (
    <Sheet title="Comments" caption={title} onClose={onClose} testId="comments-sheet" tall footer={<CommentComposer kind={kind} targetId={targetId} />}>
      <CommentList kind={kind} targetId={targetId} ownerId={ownerId} authorId={authorId} />
    </Sheet>
  );
}
