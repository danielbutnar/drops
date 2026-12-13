"use client";

import clsx from "clsx";
import { Check, Droplet } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { HeaderAvatar } from "@/components/auth/HeaderAvatar";
import { useAuthSheet } from "@/components/shell/AuthSheet";
import { SourceBadge, formatCount } from "@/components/ui/Bits";
import { Button, LinkButton } from "@/components/ui/Button";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, ErrorState, ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { entryText } from "@/drops/registry";
import { useIsParticipant } from "@/lib/api/drops";
import { keepWanted, useKeepRoomVote, useRoomVote, useRoomVotes, type RoomPhase } from "@/lib/api/roomVote";
import { rememberArrival } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import { qk } from "@/lib/query/keys";
import { useDropState } from "@/lib/realtime/useDropState";
import { getSupabase } from "@/lib/supabase/browser";
import type { DropState, StateEntry } from "@/lib/types";
import { resultNote } from "@/lib/resultNote";

// The card renderer loads only when there is something to celebrate: /live stays light.
const HelpedCardButton = dynamic(() => import("@/clip/HelpedCardButton"), {
  ssr: false,
  loading: () => <Button block loading>Share my card</Button>,
});

/**
 * /live/[id]: the light vote page a room opens from the QR. No feed, no nav, no realtime
 * connection, no images or grain: it polls the cached state every 1.5 s, and everything it shows
 * (ballot, counts, track, result) comes from that one cached read. Voting needs no account: a
 * tap is one device vote (POST /api/live/<id>/vote; one per phase, the first stands). After close
 * it shows the result and its credits right here (no app shell: one realtime socket per phone
 * would pass the room's cap); when the owner makes it real, the celebration with the "I helped
 * make this" card.
 */
export function LiveScreen({ dropId, initialState = null }: { dropId: string; initialState?: DropState | null }) {
  // The server read the state for the first HTML: seed the poll with it (once, before it runs).
  const queryClient = useQueryClient();
  useState(() => {
    if (initialState && queryClient.getQueryData(qk.dropState(dropId)) === undefined) queryClient.setQueryData(qk.dropState(dropId), initialState);
    return null;
  });
  const { userId, profile, isGuest } = useSession();
  const sheet = useAuthSheet();
  const { toast, toastError } = useToast();
  const { state, notFound, isLoading, fresh, failed, refetch } = useDropState(dropId);
  const status = state?.status;
  const inOpen = status === "live" && state?.phase === "open";
  const inFinal = status === "finalists" && state?.phase === "final";
  const roomVotes = useRoomVotes(dropId);
  const vote = useRoomVote(dropId);
  const keep = useKeepRoomVote(dropId);
  const participant = useIsParticipant(dropId, status === "made_real" && !!userId);

  useEffect(() => {
    rememberArrival(`drop:${dropId}`);
  }, [dropId]);

  // "You moved it": the pick's count before this phone's vote; once the count shown is higher, this
  // phone's own counted vote is in it, so the row says so once (never for anyone else's votes).
  const [votedFrom, setVotedFrom] = useState<{ entryId: string; votes: number } | null>(null);
  const pickVotes = votedFrom ? state?.entries?.find((e) => e.id === votedFrom.entryId)?.votes_count ?? null : null;
  const moved = votedFrom && pickVotes !== null && pickVotes > votedFrom.votes ? votedFrom.entryId : null;
  useEffect(() => {
    if (!moved) return;
    const id = window.setTimeout(() => setVotedFrom(null), 2400);
    return () => window.clearTimeout(id);
  }, [moved]);

  // Real artists' Drops are a demo concept: never shown as made real (DESIGN rule 8).
  // The Drop's official track, credited here; phones stay silent (the stage speakers carry it).
  const trackCredit = state?.track ? [state.track.title, state.track.artist].filter(Boolean).join(" · ") : null;
  const demoConcept = state?.demo_concept === true;
  const mine = roomVotes.data ?? { open: null, final: null };
  const hasRoomVote = mine.open !== null || mine.final !== null;

  // "Keep it on your profile" was tapped, then the sign-up reloaded the page: finish the claim now.
  const keepNow = keep.mutate;
  const keepBusy = keep.isPending || keep.isSuccess || keep.isError;
  useEffect(() => {
    if (!userId || !hasRoomVote || mine.kept || keepBusy || !keepWanted(dropId)) return;
    keepNow();
  }, [userId, hasRoomVote, mine.kept, keepBusy, dropId, keepNow]);

  // The made-real moment reached this phone: record it so the stage can count "N phones got it".
  const isParticipant = participant.data === true || mine.open !== null || mine.final !== null;
  const celebrating = status === "made_real" && isParticipant && !demoConcept;
  useEffect(() => {
    if (status !== "made_real" || !userId || !isParticipant) return;
    void (async () => {
      const supabase = getSupabase();
      const { data } = await supabase.from("notifications").select("id").eq("user_id", userId).eq("drop_id", dropId).eq("kind", "made_real").is("seen_at", null).limit(5);
      const ids = (data ?? []).map((row) => row.id);
      if (ids.length > 0) await supabase.rpc("mark_notifications_seen", { p_ids: ids });
    })();
  }, [status, userId, isParticipant, dropId]);
  useEffect(() => {
    if (!celebrating) return;
    // Only after a tap on this page: browsers refuse (and log) vibrate before one.
    const id = window.setTimeout(() => {
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(30);
    }, 440);
    return () => window.clearTimeout(id);
  }, [celebrating]);

  if (isLoading) return <ScreenSkeleton />;
  if (failed) return <div className="px-gutter py-6"><ErrorState message="Couldn't reach the Drop. Check your connection." onRetry={() => void refetch()} /></div>;
  if (notFound || !state) {
    return <div className="px-gutter py-6"><EmptyState title="This Drop isn't here" body="Scan the code again, or ask for the link." /></div>;
  }

  const total = inFinal ? state.final_votes_count : state.votes_count;
  const phaseLabel =
    status === "live" ? "Voting open"
    : status === "finalists" ? (inFinal ? "Final vote" : "Finalists")
    : status === "made_real" && !demoConcept ? "Made real"
    : status === "closed" || status === "made_real" ? "Results"
    : "Not open yet";
  // Honest counts (ops/quality/demo/BAR.md D6): people who voted, not everyone who took part.
  const voters = state.voters_count ?? null;
  const others = Math.max((voters ?? 0) - 1, 0);
  const ballot = state.entries ?? [];
  // The stage's wall shows the newest handles (StageScreen JoinedWall); the first dozen always fit.
  const onScreen = !!profile?.handle && (state.joined ?? []).slice(0, 12).includes(profile.handle);

  // One tap, one vote: no account, no join step. The first vote of the phase stands.
  const cast = (entryId: string, phase: RoomPhase) => {
    if (mine[phase] !== null) return;
    const before = phase === "open" ? raceOf(ballot, entryId) : null;
    vote.mutate({ entryId, phase }, {
      onSuccess: (result) => {
        if (result.counted && before) setVotedFrom({ entryId, votes: before.votes });
        // Read the race at once rather than at the next 1.5 s poll: the vote shows where it landed.
        if (result.counted) void refetch();
        navigator.vibrate?.(10);
        toast(!result.counted ? "You already voted." : phase === "final" ? "Final vote counted." : "Vote counted.");
      },
      onError: toastError,
    });
  };

  const row = (entry: { id: string; text: string; handle: string; votes: number | null; mineEntry: boolean }, phase: RoomPhase) => {
    const pressed = mine[phase] === entry.id;
    // A vote still in flight from the open round never blocks the final.
    const disabled = (vote.isPending && vote.variables?.phase === phase) || entry.mineEntry || (mine[phase] !== null && !pressed);
    return (
      <li key={entry.id} data-testid="live-entry" data-entry-id={entry.id}>
        <button type="button" data-testid={phase === "final" ? "final-vote" : "vote-button"} aria-pressed={pressed} disabled={disabled} onClick={() => cast(entry.id, phase)}
          className={clsx("flex min-h-16 w-full items-center gap-3 rounded-field bg-surface py-3 pl-4 pr-3 text-left transition-transform duration-[120ms] ease-drop active:scale-[0.98] disabled:opacity-100", pressed ? "shadow-[inset_0_0_0_1.5px_var(--action)]" : "shadow-1")}>
          <span className="min-w-0 flex-1">
            <span className="block font-serif text-quote font-semibold">{entry.text}</span>
            <span className="block text-caption text-ink-2">@{entry.handle}{entry.mineEntry ? " · yours" : pressed ? " · your vote" : ""}</span>
            {pressed && phase === "open" ? <RaceLine race={raceOf(ballot, entry.id)} /> : null}
            {pressed && moved === entry.id ? (
              <span data-testid="live-moved" className="mt-1 inline-block animate-rise rounded-pill bg-action px-2 py-0.5 text-caption font-semibold text-action-ink">+1 · you moved it</span>
            ) : null}
          </span>
          {entry.votes !== null ? <RollingNumber value={entry.votes} testId="vote-count" className="nums font-mono text-label text-ink-2" /> : null}
          <span className={clsx("flex size-11 shrink-0 items-center justify-center rounded-pill", pressed ? "animate-vote bg-action text-action-ink" : entry.mineEntry ? "bg-sunken text-ink-3" : "text-ink shadow-[inset_0_0_0_2px_var(--ink-3)]")}>
            {pressed ? <Check size={22} strokeWidth={2.5} aria-hidden /> : <Droplet size={22} strokeWidth={1.75} aria-hidden />}
          </span>
        </button>
      </li>
    );
  };

  return (
    // Phone: one column. Laptop (lg): the Drop and its total stay on the left, the ballot on the
    // right (two columns of rows from xl), the footer right under it (desktop audit #16).
    <div className="flex min-h-dvh flex-col lg:grid lg:min-h-0 lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-8" data-testid="live-page" data-status={status} data-phase={state.phase} data-type={state.type}>
      <div className="lg:sticky lg:top-8 lg:flex lg:flex-col lg:gap-4">
      {/* One flat type-gradient band: no grain, no images, no blur (DESIGN §8 /live). */}
      <header className="relative bg-[linear-gradient(160deg,var(--art-a),var(--art-b))] text-cream lg:overflow-hidden lg:rounded-card">
        <div className="flex min-h-[120px] flex-col justify-between gap-3 px-gutter pb-3 pt-3 scrim-b">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 font-serif text-heading"><Droplet size={20} strokeWidth={1.75} className="fill-current" aria-hidden />Drops</span>
            <span className="flex flex-wrap items-center justify-end gap-1.5">
              {demoConcept ? <span data-testid="demo-concept" className="inline-flex h-[30px] items-center rounded-pill bg-art-chip px-3 text-chip">Demo concept</span> : null}
              <SourceBadge live={state.is_live_real} />
              {/* Plain status, with the connection as a tiny dot; words only when it is degraded (UX audit #18). */}
              <span data-testid="live-status" className="inline-flex h-[30px] items-center gap-2 rounded-pill bg-art-chip px-3 text-chip">
                <span data-testid="live-indicator" data-mode={fresh ? "polling" : "reconnecting"} role="img" aria-label={fresh ? "Connected" : "Reconnecting"}
                  className={clsx("size-2 shrink-0 rounded-pill", fresh ? "bg-ok" : "animate-live bg-warn")} />
                {fresh ? phaseLabel : "Reconnecting…"}
              </span>
              <HeaderAvatar size={30} className="-my-2 -mr-2" />
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            {state.owner ? <p className="text-caption">{state.owner.display_name} asks</p> : null}
            <h1 data-testid="drop-title" className="font-serif text-display-m [text-wrap:balance]">{state.title}</h1>
            {trackCredit ? <p data-testid="live-track" className="truncate text-caption">&#9834; {trackCredit}</p> : null}
          </div>
        </div>
      </header>

        <p className="flex items-baseline gap-2 px-gutter pt-4 lg:px-0 lg:pt-0">
          <span key={total} data-testid="live-total" className="nums animate-tick font-serif text-kpi">{formatCount(total)}</span>
          <span className="text-body text-ink-2">{inFinal ? "final votes · split hidden until close" : total === 1 ? "vote" : "votes"} {voters != null ? <> &middot; {formatCount(voters)} {voters === 1 ? "voter" : "voters"}</> : null}</span>
        </p>
      </div>

      <div className="flex flex-1 flex-col gap-4 px-gutter pb-8 pt-4 lg:px-0 lg:pt-0">

        {celebrating ? (
          <section data-testid="celebration" className="relative flex flex-col items-center gap-3 overflow-hidden rounded-card bg-paper px-2 py-6 text-center">
            <div aria-hidden className="pointer-events-none absolute inset-0 animate-flash bg-seal opacity-0 motion-reduce:hidden" />
            <div className="relative size-40">
              <span aria-hidden className="absolute inset-0 animate-ripple rounded-pill border-4 border-seal opacity-0 motion-reduce:hidden" />
              <Stamp size={160} animate />
            </div>
            <h2 className="font-serif text-display [text-wrap:balance]">{"You helped make this. It's real now."}</h2>
            {state.winner ? <p className="font-serif text-display-m leading-[1.08] text-ink-2 [text-wrap:balance]">{entryText(state.type, state.winner.payload)}</p> : null}
            <p className="animate-write font-hand text-hand text-seal">we did that</p>
            <p data-testid="room-count" className="animate-rise text-label" style={{ animationDelay: "1100ms" }}>
              {others > 0 ? `you + ${formatCount(others)} ${others === 1 ? "other" : "others"} voted` : "you voted"}
            </p>
            {state.made_real?.text ? <p className="text-body text-ink-2">{creditText(state.made_real.text, state.voters_count)}</p> : null}
            <div className="mt-2 flex w-full flex-col gap-2">
              {state.winner ? (
                <HelpedCardButton winnerId={state.winner.id} dropId={dropId} status={state.status} participants={state.participants_count} madeRealText={creditText(state.made_real?.text, state.voters_count)} />
              ) : null}
              {isGuest ? (
                <Button block variant="secondary" data-testid="celebration-secure" onClick={() => sheet.open("secure")}>Secure account</Button>
              ) : null}
            </div>
          </section>
        ) : status === "made_real" && !demoConcept ? (
          <section data-testid="made-real-note" className="flex flex-col items-center gap-3 rounded-card bg-surface p-6 text-center shadow-1">
            <Stamp size={96} animate />
            <h2 className="font-serif text-display [text-wrap:balance]">The fans made this. It&rsquo;s real now.</h2>
            {state.winner ? <p className="font-serif text-display-m leading-[1.08] text-ink-2">{entryText(state.type, state.winner.payload)}</p> : null}
            {state.made_real?.text ? <p className="text-body">{creditText(state.made_real.text, state.voters_count)}</p> : null}
            <Credits state={state} />
          </section>
        ) : status === "closed" || status === "made_real" ? (
          <section data-testid="live-result" className="flex flex-col gap-2 rounded-card bg-surface p-5 shadow-1">
            <span className="text-micro uppercase text-ink-2">{state.winner ? (demoConcept ? "The fans' pick" : "The winner") : "Closed"}</span>
            {state.winner ? (
              <>
                <h2 className="font-serif text-display leading-[1.08] [text-wrap:balance]">{entryText(state.type, state.winner.payload)}</h2>
              </>
            ) : <h2 className="font-serif text-title">No winner this time</h2>}
            {resultNote(state.result, state.result_note) ? <p data-testid="live-result-note" className="text-body">{resultNote(state.result, state.result_note)}</p> : null}
            {demoConcept ? <p className="text-caption text-ink-2">A demo concept: the fans&rsquo; pick, not a release.</p> : null}
            <Credits state={state} />
          </section>
        ) : inFinal ? (
          <section aria-label="Final vote" className="flex flex-col gap-3">
            <h2 className="font-serif text-title">{mine.final ? "Your final vote is in" : "The final: pick one"}</h2>
            <ul className="flex flex-col gap-2">
              {state.shortlist_entries.map((e) => row({ id: e.id, text: entryText(state.type, e.payload), handle: e.author_handle, votes: null, mineEntry: !!profile && profile.handle === e.author_handle }, "final"))}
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
            <div className="flex items-end justify-between gap-2">
              <span className="flex flex-col">
                <h2 className="font-serif text-title">{mine.open ? "Your vote is in" : "Tap your favourite"}</h2>
                {mine.open && onScreen ? <span data-testid="live-on-screen" className="text-caption font-semibold">You&rsquo;re on the screen</span> : null}
              </span>
              <span data-testid="votes-left" className="nums shrink-0 rounded-pill bg-sunken px-3 py-1 text-chip">{mine.open ? "Voted" : "1 vote, no sign-up"}</span>
            </div>
            {ballot.length === 0 ? (
              <EmptyState title="No entries yet. Be the first." action={<LinkButton href={`/d/${dropId}`} variant="secondary" size="sm">Enter the Drop</LinkButton>} />
            ) : (
              <ul className="flex flex-col gap-2 xl:grid xl:grid-cols-2">
                {ballot.map((e) => row({ id: e.id, text: entryText(state.type, e.payload), handle: e.author_handle, votes: e.votes_count, mineEntry: !!profile && profile.handle === e.author_handle }, "open"))}
              </ul>
            )}
          </section>
        )}

        {hasRoomVote ? (
          mine.kept || keep.isSuccess ? (
            <p data-testid="room-kept" className="text-center text-caption text-ink-2">Kept on your profile.</p>
          ) : (
            <div className="flex flex-col items-center gap-1">
              <Button block variant="secondary" data-testid="room-keep" loading={keep.isPending} onClick={() => keep.mutate(undefined, { onError: (e) => toastError(e) })}>Keep it on your profile</Button>
              <p className="text-caption text-ink-2">Your vote and the result, on your Drops profile.</p>
            </div>
          )
        ) : null}

        <footer className="mt-auto flex flex-col items-center gap-2 pt-4 text-center lg:mt-0">
          {inOpen ? <Link href={`/d/${dropId}`} className="flex h-11 items-center text-chip underline">Write your own entry</Link> : null}
          <p className="text-caption text-ink-2">Numbers refresh every second or two.</p>
        </footer>
      </div>
    </div>
  );
}

/**
 * The stored credit sentence was written with the people count of its day ("…from 695 fans");
 * the page counts voters live. One source on the page: the sentence's fan count becomes the live
 * voters_count the rest of /live shows.
 */
function creditText(text: string | null | undefined, voters: number | null | undefined): string | null {
  if (!text) return null;
  if (!voters) return text;
  return text.replace(/\b\d[\d,.]*(\s+)(fans|people|voters)\b/g, (_m, space: string, noun: string) => `${voters.toLocaleString("en-US")}${space}${voters === 1 ? (noun === "people" ? "person" : noun.replace(/s$/, "")) : noun}`);
}

/** The credits, right on /live (no hop into the app: the room stays on this light page). */
function Credits({ state }: { state: DropState }) {
  if (!state.winner) return null;
  return (
    <ul data-testid="live-credits" className="flex flex-col gap-0.5 text-body">
      <li className="font-semibold">by @{state.winner.author_handle}</li>
      {state.voters_count ? <li className="text-ink-2">voted by {formatCount(state.voters_count)} {state.voters_count === 1 ? "person" : "people"}</li> : null}
    </ul>
  );
}

/** Where an entry stands, from the same counts the stage shows (account and room votes). */
function raceOf(entries: StateEntry[], entryId: string) {
  const me = entries.find((e) => e.id === entryId);
  if (!me) return null;
  const votes = me.votes_count ?? 0;
  const others = entries.filter((e) => e.id !== entryId).map((e) => e.votes_count ?? 0);
  const rank = others.filter((v) => v > votes).length + 1;
  const best = Math.max(0, ...others);
  return { rank, votes, tied: others.includes(votes), gap: rank === 1 ? votes - best : best - votes };
}

/** "#2 · 12 behind #1" or "#1 · leads by 4": the pick's race, rolling with the real counts. */
function RaceLine({ race }: { race: ReturnType<typeof raceOf> }) {
  if (!race) return null;
  return (
    <span data-testid="live-race" data-rank={race.rank} data-gap={race.gap} className="nums block text-caption font-semibold text-ink">
      {race.rank === 1 && race.gap === 0 ? "Tied for #1" : (
        <>
          #{race.rank}{race.tied ? " (tied)" : ""} · {race.rank === 1 ? "leads by " : ""}<RollingNumber value={race.gap} className="align-baseline" />{race.rank === 1 ? "" : " behind #1"}
        </>
      )}
    </span>
  );
}
