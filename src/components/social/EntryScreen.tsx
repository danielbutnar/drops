"use client";

import { ArrowLeft, GitFork, Share2 } from "lucide-react";
import { ClipButton } from "@/clip/ClipButton";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { LikeButton } from "@/components/social/LikeButton";
import { Avatar, Chip, formatCount, plural, timeAgo } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { EmptyState, ErrorState, ScreenSkeleton, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { EntryFull } from "@/drops/components/EntryRender";
import { entryText } from "@/drops/registry";
import { useDrop, useEntry, useEntryChain, useEntryRemixes } from "@/lib/api/drops";
import { useAddComment, useComments } from "@/lib/api/social";
import { rememberArrival } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import { getSupabase } from "@/lib/supabase/browser";
import { useNow } from "@/lib/useNow";

/** Records a share (best effort) and returns the link carrying its ref code. */
async function recordShare(input: { dropId: string; entryId: string; userId: string | null; channel: "web_share" | "link" }): Promise<string> {
  const base = `${window.location.origin}/e/${input.entryId}`;
  try {
    const { data } = await getSupabase().from("shares")
      .insert({ drop_id: input.dropId, entry_id: input.entryId, user_id: input.userId, kind: "entry_clip", channel: input.channel })
      .select("ref_code").single();
    return data?.ref_code ? `${base}?ref=${data.ref_code}` : base;
  } catch {
    return base;
  }
}

/** The entry page: the full render, its remix chain, remixes of it, comments, share. */
export function EntryScreen({ entryId }: { entryId: string }) {
  const router = useRouter();
  const now = useNow(60_000);
  const { userId } = useSession();
  const { toast, toastError } = useToast();
  const entryQuery = useEntry(entryId);
  const entry = entryQuery.data;
  const dropQuery = useDrop(entry?.drop_id ?? "");
  const chain = useEntryChain(entry);
  const remixes = useEntryRemixes(entryId);
  const comments = useComments("entry", entryId);
  const addComment = useAddComment("entry", entryId);
  const [body, setBody] = useState("");

  useEffect(() => {
    rememberArrival(`entry:${entryId}`);
    try {
      // Votes cast after arriving on a shared entry are attributed to it (votes.ref_entry_id).
      if (!window.sessionStorage.getItem("drops.ref_entry")) window.sessionStorage.setItem("drops.ref_entry", entryId);
    } catch {
      // Attribution is best effort.
    }
  }, [entryId]);

  if (entryQuery.isLoading || (entry && dropQuery.isLoading)) return <ScreenSkeleton />;
  if (entryQuery.isError) return <div className="px-gutter py-6"><ErrorState error={entryQuery.error} onRetry={() => void entryQuery.refetch()} /></div>;
  const drop = dropQuery.data;
  if (!entry || !drop) {
    return (
      <div className="px-gutter py-6">
        <EmptyState title="This entry isn't here" body="It may have been removed, or the link is incomplete." action={<LinkButton href="/" variant="secondary" size="sm">See live Drops</LinkButton>} />
      </div>
    );
  }

  const title = entryText(drop.type, entry.payload);
  const canRemix = drop.status === "live" && drop.phase === "open" && drop.rules.remix_allowed && drop.entries_lock_at === null;
  const ancestors = chain.data ?? [];

  const onShare = async () => {
    const text = `${title} · my vote in "${drop.title}" on Drops`;
    const canNative = typeof navigator.share === "function";
    const url = await recordShare({ dropId: drop.id, entryId: entry.id, userId, channel: canNative ? "web_share" : "link" });
    try {
      if (canNative) await navigator.share({ title: drop.title, text, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied.");
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      toast("Couldn't share from this browser. Copy the address bar instead.");
    }
  };

  const onComment = (e: FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (text === "") return;
    addComment.mutate(text, {
      onSuccess: (result) => { setBody(""); toast(result.held ? "Held for a quick check before it shows." : "Comment posted."); },
      onError: toastError,
    });
  };

  return (
    <article className="flex flex-col gap-4 px-gutter pb-6" data-testid="entry-page" data-entry-id={entry.id}>
      <div className="flex items-center justify-between pt-2">
        <button type="button" onClick={() => router.back()} aria-label="Back" className="flex h-10 w-10 items-center justify-center rounded-pill bg-surface shadow-1">
          <ArrowLeft size={22} strokeWidth={1.75} aria-hidden />
        </button>
        <Link href={`/d/${drop.id}`} className="min-w-0 truncate text-chip underline">{drop.title}</Link>
      </div>

      <EntryFull drop={drop} entry={entry} author={entry.author} />

      <header className="flex flex-col gap-2">
        <h1 data-testid="entry-title" className="font-serif text-display">{title}</h1>
        <Link href={`/u/${entry.author.handle}`} className="flex items-center gap-2">
          <Avatar name={entry.author.display_name} avatar={entry.author.avatar} size={32} />
          <span className="text-label">@{entry.author.handle}</span>
          {entry.ai_assisted ? <Chip>AI-assisted</Chip> : null}
        </Link>
        {entry.caption ? <p className="text-body">{entry.caption}</p> : null}
        <p className="text-caption text-ink-2">
          {plural(entry.votes_count, "vote")} &middot; {plural(entry.remixes_count, "remix", "remixes")}{now ? ` · ${timeAgo(entry.created_at, now)}` : ""}
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <LinkButton href={`/d/${drop.id}`} className="flex-1">{drop.status === "live" ? "Vote in the Drop" : "See the Drop"}</LinkButton>
        <LikeButton kind="entry" targetId={entry.id} count={entry.likes_count} />
      </div>
      <div className="flex flex-wrap gap-2">
        {canRemix ? (
          <LinkButton href={`/d/${drop.id}?remix=${entry.id}`} variant="secondary" size="sm" icon={<GitFork size={16} aria-hidden />} data-testid="remix-button">Remix</LinkButton>
        ) : (
          <Button variant="secondary" size="sm" disabled icon={<GitFork size={16} aria-hidden />} data-testid="remix-button">Remix closed</Button>
        )}
        <Button variant="secondary" size="sm" onClick={() => void onShare()} icon={<Share2 size={16} aria-hidden />} data-testid="share-button">Share</Button>
        <ClipButton entryId={entry.id} winner={drop.winner_entry_id === entry.id && (drop.status === "closed" || drop.status === "made_real")} />
      </div>

      <section aria-label="Remix chain" className="flex flex-col gap-2">
        <h2 className="font-serif text-title">Where it came from</h2>
        <ol data-testid="remix-chain" className="flex flex-col gap-2">
          {ancestors.map((link, i) => (
            <li key={link.id}>
              <Link href={`/e/${link.id}`} data-testid="remix-chain-link" className="flex min-h-14 items-center gap-3 rounded-field bg-surface p-3 shadow-1">
                <span className="text-micro uppercase text-ink-2">{i === 0 ? "Original" : `Remix ${i}`}</span>
                <span className="min-w-0 flex-1 truncate font-serif text-[1rem]">{entryText(drop.type, link.payload)}</span>
                <span className="text-caption text-ink-2">@{link.author.handle}</span>
              </Link>
            </li>
          ))}
          <li className="flex min-h-14 items-center gap-3 rounded-field bg-sunken p-3">
            <span className="text-micro uppercase text-ink-2">{ancestors.length === 0 ? "Original" : "This remix"}</span>
            <span className="min-w-0 flex-1 truncate font-serif text-[1rem]">{title}</span>
            <span className="text-caption text-ink-2">@{entry.author.handle}</span>
          </li>
        </ol>
        <p className="text-caption text-ink-2">If this wins, credit splits along the chain: winner 50%, original 25%, in-between 25%.</p>
      </section>

      <section aria-label="Remixes" className="flex flex-col gap-2">
        <h2 className="font-serif text-title">Remixes of this</h2>
        {remixes.isLoading ? <SkeletonRows rows={2} /> : (remixes.data ?? []).length === 0 ? (
          <EmptyState title="No remixes yet" body={canRemix ? "Take it somewhere new. The original author stays in the credits." : "Remixing is closed for this Drop."} />
        ) : (
          <ul className="flex flex-col gap-2">
            {(remixes.data ?? []).map((remix) => (
              <li key={remix.id}>
                <Link href={`/e/${remix.id}`} className="flex min-h-14 items-center gap-3 rounded-field bg-surface p-3 shadow-1">
                  <span className="min-w-0 flex-1 truncate font-serif text-[1rem]">{entryText(drop.type, remix.payload)}</span>
                  <span className="text-caption text-ink-2">@{remix.author.handle} &middot; {formatCount(remix.votes_count)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Comments" className="flex flex-col gap-3">
        <h2 className="font-serif text-title">Comments</h2>
        <form onSubmit={onComment} className="flex items-end gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Add a comment</span>
            <textarea rows={1} maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} data-testid="comment-input"
              className="block min-h-12 w-full resize-none rounded-field bg-surface px-4 py-3 text-body shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none" />
          </label>
          <Button type="submit" variant="secondary" size="sm" className="h-12" loading={addComment.isPending} disabled={body.trim() === ""} data-testid="comment-submit">Post</Button>
        </form>
        {comments.isLoading ? <SkeletonRows rows={2} /> : comments.isError ? <ErrorState error={comments.error} onRetry={() => void comments.refetch()} /> : (comments.data ?? []).length === 0 ? (
          <EmptyState title="No comments yet" body="Say what you'd change, or why it should win." />
        ) : (
          <ul className="flex flex-col gap-3">
            {(comments.data ?? []).map((comment) => (
              <li key={comment.id} data-testid="comment-item" className="flex gap-3">
                <Avatar name={comment.author.display_name} avatar={comment.author.avatar} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="text-caption text-ink-2">@{comment.author.handle}{now ? ` · ${timeAgo(comment.created_at, now)}` : ""}</p>
                  <p className="break-words text-body">{comment.body}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
