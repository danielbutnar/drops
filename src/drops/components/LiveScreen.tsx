"use client";

import clsx from "clsx";
import { Check, Droplet, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { JoinOneTap } from "@/components/auth/JoinOneTap";
import { Chip, SourceBadge, formatCount } from "@/components/ui/Bits";
import { LinkButton } from "@/components/ui/Button";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, ErrorState, ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { entryText } from "@/drops/registry";
import { useDropEntries, useIsParticipant, useMyVotes, useVote } from "@/lib/api/drops";
import { rememberArrival } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import { useDropState } from "@/lib/realtime/useDropState";
import { getSupabase } from "@/lib/supabase/browser";

/**
 * /live/[id]: the light vote page a room opens from the QR. No feed, no nav, no realtime
 * connection: it polls the cached state every 1.5 s and says so. Signed out, "Join and vote"
 * (JoinOneTap) makes the guest in one explicit tap; a vote tap opens the join sheet.
 */
export function LiveScreen({ dropId }: { dropId: string }) {
  const { userId, profile, isGuest } = useSession();
  const { toast, toastError } = useToast();
  const { state, notFound, isLoading, fresh, failed, refetch } = useDropState(dropId);
  const status = state?.status;
  const inOpen = status === "live" && state?.phase === "open";
  const inFinal = status === "finalists" && state?.phase === "final";
  const top = useDropEntries(dropId, "top");
  const myVotes = useMyVotes(dropId);
  const vote = useVote(dropId);
  const participant = useIsParticipant(dropId, status === "made_real");

  useEffect(() => {
    rememberArrival(`drop:${dropId}`);
  }, [dropId]);

  // The made-real moment reached this phone: record it so the stage can count "N phones got it".
  const isParticipant = participant.data === true;
  useEffect(() => {
    if (status !== "made_real" || !userId || !isParticipant) return;
    void (async () => {
      const supabase = getSupabase();
      const { data } = await supabase.from("notifications").select("id").eq("user_id", userId).eq("drop_id", dropId).eq("kind", "made_real").is("seen_at", null).limit(5);
      const ids = (data ?? []).map((row) => row.id);
      if (ids.length > 0) await supabase.rpc("mark_notifications_seen", { p_ids: ids });
    })();
  }, [status, userId, isParticipant, dropId]);

  if (isLoading) return <ScreenSkeleton />;
  if (failed) return <div className="px-gutter py-6"><ErrorState message="Couldn't reach the Drop. Check your connection." onRetry={() => void refetch()} /></div>;
  if (notFound || !state) {
    return <div className="px-gutter py-6"><EmptyState title="This Drop isn't here" body="Scan the code again, or ask for the link." /></div>;
  }

  const mine = myVotes.data ?? { open: [], final: null };
  const total = inFinal ? state.final_votes_count : state.votes_count;

  const cast = (entryId: string, phase: "open" | "final") => {
    const already = phase === "final" ? mine.final === entryId : mine.open.includes(entryId);
    if (phase === "final" && already) return;
    vote.mutate({ entryId, action: already ? "unvote" : "vote", phase }, {
      onSuccess: (result) => {
        navigator.vibrate?.(10);
        const joined = result.joinedAs ? `You're @${result.joinedAs}. ` : "";
        toast(phase === "final" ? `${joined}Final vote counted.` : result.voted ? `${joined}Vote counted. ${result.votes_left} left.` : `Vote taken back. ${result.votes_left} left.`);
      },
      onError: toastError,
    });
  };

  const row = (entry: { id: string; text: string; handle: string; votes: number | null; mineEntry: boolean }, phase: "open" | "final") => {
    const pressed = phase === "final" ? mine.final === entry.id : mine.open.includes(entry.id);
    const disabled = vote.isPending || entry.mineEntry || (phase === "final" && mine.final !== null && !pressed);
    return (
      <li key={entry.id} data-testid="live-entry" data-entry-id={entry.id}>
        <button type="button" data-testid={phase === "final" ? "final-vote" : "vote-button"} aria-pressed={pressed} disabled={disabled} onClick={() => cast(entry.id, phase)}
          className={clsx("flex min-h-[72px] w-full items-center gap-3 rounded-field p-4 text-left transition-transform duration-[120ms] ease-drop active:scale-[0.98]", pressed ? "bg-ink text-surface" : "bg-surface text-ink shadow-1")}>
          <span className="min-w-0 flex-1">
            <span className="block font-serif text-quote font-semibold">{entry.text}</span>
            <span className={clsx("block text-caption", pressed ? "opacity-80" : "text-ink-2")}>@{entry.handle}{entry.mineEntry ? " · yours" : pressed ? " · your vote" : ""}</span>
          </span>
          {entry.votes !== null ? <span data-testid="vote-count" className="nums font-serif text-numeral">{formatCount(entry.votes)}</span> : null}
          <span className={clsx("flex h-11 w-11 shrink-0 items-center justify-center rounded-pill", pressed ? "bg-surface text-ink" : "shadow-[inset_0_0_0_2px_var(--ink)]")}>
            {pressed ? <Check size={22} strokeWidth={2.25} aria-hidden /> : <Droplet size={22} strokeWidth={1.75} aria-hidden />}
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="flex min-h-dvh flex-col gap-4 px-gutter pb-8 pt-4" data-testid="live-page" data-status={status} data-phase={state.phase}>
      <header className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-serif text-heading">Drops</span>
          <span className="flex items-center gap-1.5">
            <SourceBadge live={state.is_live_real} />
            <span data-testid="live-indicator" data-mode={fresh ? "polling" : "reconnecting"} className="inline-flex h-[30px] items-center gap-1.5 rounded-pill bg-sunken px-3 text-chip text-ink-2">
              <RefreshCw size={14} strokeWidth={1.75} aria-hidden />
              {fresh ? "Polling" : "Reconnecting"}
            </span>
          </span>
        </div>
        {state.owner ? <p className="text-caption text-ink-2">{state.owner.display_name} asks</p> : null}
        <h1 data-testid="drop-title" className="font-serif text-display">{state.title}</h1>
        {profile && isGuest ? <Chip testId="guest-chip">You&rsquo;re @{profile.handle}</Chip> : null}
        <JoinOneTap />
      </header>

      <p className="flex items-baseline gap-2">
        <span data-testid="live-total" className="nums font-serif text-kpi">{formatCount(total)}</span>
        <span className="text-body text-ink-2">{inFinal ? "final votes · split hidden until close" : total === 1 ? "vote" : "votes"} &middot; {formatCount(state.participants_count)} in</span>
      </p>

      {status === "made_real" ? (
        <section data-testid={isParticipant ? "celebration" : "made-real-note"} className="flex flex-col items-center gap-3 rounded-card bg-seal-soft p-6 text-center">
          <Stamp size={120} animate />
          <h2 className="font-serif text-display">{isParticipant ? "You helped make this. It's real now." : "The fans made this. It's real now."}</h2>
          {state.winner ? <p className="font-serif text-title">{entryText(state.type, state.winner.payload)}</p> : null}
          <p className="animate-write font-hand text-hand text-seal">we did that</p>
          {state.made_real?.text ? <p className="text-body">{state.made_real.text}</p> : null}
          <LinkButton href={`/d/${dropId}`} variant="secondary" size="sm">See the credits</LinkButton>
        </section>
      ) : status === "closed" ? (
        <section data-testid="live-result" className="flex flex-col gap-2 rounded-card bg-surface p-5 shadow-1">
          <span className="text-micro uppercase text-ink-2">{state.winner ? "The winner" : "Closed"}</span>
          {state.winner ? (
            <>
              <h2 className="font-serif text-display">{entryText(state.type, state.winner.payload)}</h2>
              <p className="text-body text-ink-2">by @{state.winner.author_handle}</p>
            </>
          ) : <h2 className="font-serif text-title">No winner this time</h2>}
          {state.result_note ? <p className="text-body">{state.result_note}</p> : null}
        </section>
      ) : inFinal ? (
        <section aria-label="Final vote" className="flex flex-col gap-3">
          <h2 className="font-serif text-title">{mine.final ? "Your final vote is in" : "The final: pick one"}</h2>
          <ul className="flex flex-col gap-2">
            {state.shortlist_entries.map((e) => row({ id: e.id, text: entryText(state.type, e.payload), handle: e.author_handle, votes: null, mineEntry: profile?.handle === e.author_handle }, "final"))}
          </ul>
          <p className="text-caption text-ink-2">One vote each. The split stays hidden until the owner closes.</p>
        </section>
      ) : status === "finalists" ? (
        <section className="rounded-card bg-surface p-5 shadow-1">
          <h2 className="font-serif text-title">Voting is closed</h2>
          <p className="text-body text-ink-2">{state.owner?.display_name ?? "The owner"} is picking from the finalists.</p>
        </section>
      ) : (
        <section aria-label="Vote" className="flex flex-col gap-3">
          <div className="flex items-end justify-between">
            <h2 className="font-serif text-title">Vote for your favourites</h2>
            <span data-testid="votes-used" className="text-chip text-ink-2">{mine.open.length} used</span>
          </div>
          {top.isLoading ? <ScreenSkeleton /> : top.isError ? <ErrorState error={top.error} onRetry={() => void top.refetch()} /> : (top.data ?? []).length === 0 ? (
            <EmptyState title="No entries yet. Be the first." action={<LinkButton href={`/d/${dropId}`} variant="secondary" size="sm">Enter the Drop</LinkButton>} />
          ) : (
            <ul className="flex flex-col gap-2">
              {(top.data ?? []).slice(0, 12).map((e) => row({ id: e.id, text: entryText(state.type, e.payload), handle: e.author.handle, votes: e.votes_count, mineEntry: e.author_id === userId }, "open"))}
            </ul>
          )}
        </section>
      )}

      <footer className="mt-auto flex flex-col items-center gap-2 pt-4 text-center">
        {inOpen ? <Link href={`/d/${dropId}`} className="flex h-11 items-center text-chip underline">Write your own entry</Link> : null}
        <p className="text-caption text-ink-2">Numbers refresh every second or two.</p>
      </footer>
    </div>
  );
}
