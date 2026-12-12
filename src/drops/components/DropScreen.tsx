"use client";

import clsx from "clsx";
import { ArrowLeft, Check, Droplet, FileText, Gift, PenLine, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ClipButton } from "@/clip/ClipButton";
import { InviteButton } from "@/clip/InviteButton";
import { StickyBar } from "@/components/shell/AppFrame";
import { Avatar, Chip, Segmented, SourceBadge, VerifiedTick, formatCount, plural } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { LiveIndicator } from "@/components/ui/LiveIndicator";
import { Sheet } from "@/components/ui/Sheet";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, ErrorState, ScreenSkeleton, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { Countdown } from "@/drops/components/Countdown";
import { CreateSheet } from "@/drops/components/CreateSheet";
import { EntryPreview, EntryReal } from "@/drops/components/EntryRender";
import { dropVerb, entryText, getDropType, typedDrop } from "@/drops/registry";
import { fillHandle } from "@/drops/components/credit";
import { buildTerms } from "@/drops/rules";
import {
  useDrop, useDropCredits, useDropEntries, useEntry, useIsParticipant, useMyVotes, useOwnerAction, useVote, type EntrySort,
} from "@/lib/api/drops";
import { rememberArrival } from "@/lib/auth/actions";
import { useSession } from "@/lib/auth/session";
import { useDropTally } from "@/lib/realtime/useDropTally";
import { PROOF_KINDS, type DropWithOwner, type EntryWithAuthor, type ProofKind } from "@/lib/types";

const PROOF_LABELS: Record<ProofKind, string> = {
  release: "Released", booking: "Booked", filming: "Filmed", install: "Installed", on_sale: "On sale", announcement: "Announced",
};

function VoteControl({ pressed, disabled, onClick, final = false }: { pressed: boolean; disabled: boolean; onClick: () => void; final?: boolean }) {
  return (
    <button type="button" data-testid={final ? "final-vote" : "vote-button"} aria-pressed={pressed} aria-label={pressed ? "Voted" : "Vote"} disabled={disabled} onClick={onClick}
      className={clsx("flex h-11 w-11 shrink-0 items-center justify-center rounded-pill transition-transform duration-[120ms] ease-drop active:scale-[0.92]",
        pressed ? "animate-vote bg-ink text-surface" : disabled ? "bg-sunken text-ink-2" : "bg-surface text-ink shadow-[inset_0_0_0_2px_var(--ink)]")}>
      {final && pressed ? <Check size={22} strokeWidth={2.25} aria-hidden /> : <Droplet size={22} strokeWidth={1.75} fill={pressed ? "currentColor" : "none"} aria-hidden />}
    </button>
  );
}

/** Row on the Drop page (DESIGN §8 "Entry card"). */
function EntryRow({ drop, entry, rank, votes, voted, canVote, isMine, leading, onVote, parentHandle }: {
  drop: DropWithOwner; entry: EntryWithAuthor; rank: number; votes: number; voted: boolean; canVote: boolean; isMine: boolean; leading: boolean;
  onVote: () => void; parentHandle: string | null;
}) {
  return (
    <li data-testid="entry-card" data-entry-id={entry.id} className={clsx("flex min-h-[72px] items-center gap-3 rounded-field bg-surface p-3 shadow-1", leading && "shadow-[inset_0_0_0_2px_var(--ink)]")}>
      <span className="nums w-6 shrink-0 text-center font-serif text-[1.1875rem] font-semibold">{rank}</span>
      <Link href={`/e/${entry.id}`} className="min-w-0 flex-1">
        {leading ? <span className="text-micro uppercase">Leading</span> : null}
        <span className="block truncate font-serif text-[1rem] leading-[1.375rem]">{entryText(drop.type, entry.payload)}</span>
        <span className="block truncate text-caption text-ink-2">
          @{entry.author.handle}{parentHandle ? ` · remix of @${parentHandle}` : ""}{entry.ai_assisted ? " · AI-assisted" : ""}
        </span>
      </Link>
      <span data-testid="vote-count" className="nums shrink-0 font-serif text-[1.1875rem] font-semibold">{formatCount(votes)}</span>
      {isMine ? <span className="w-11 shrink-0 text-center text-caption text-ink-2">Yours</span> : <VoteControl pressed={voted} disabled={!voted && !canVote} onClick={onVote} />}
    </li>
  );
}

function RewardsCard({ drop, termsContext }: { drop: DropWithOwner; termsContext: string }) {
  const { profile } = useSession();
  const handle = profile?.handle;
  const rules = { ...drop.rules, credit: fillHandle(drop.rules.credit, handle) };
  const terms = buildTerms({ ownerName: drop.owner.display_name, context: termsContext, rules });
  const rewardLine = rules.rewards.length === 0 ? "The credit and the moment" : rules.rewards.map((r) => fillHandle(r.label, handle)).join(" · ");
  const row = "flex items-start gap-3 p-4";
  const tile = "flex h-9 w-9 shrink-0 items-center justify-center rounded-well";
  return (
    <section data-testid="drop-rewards" aria-label="What you get" className="overflow-hidden rounded-card bg-surface shadow-1">
      <div className={row}>
        <span className={clsx(tile, "bg-sunken")}><Gift size={18} strokeWidth={1.75} aria-hidden /></span>
        <div className="min-w-0">
          <p className="text-caption text-ink-2">What you get</p>
          <p className="text-label">{rewardLine}</p>
          {rules.rewards.some((r) => r.shared_along_chain) ? <p className="text-caption text-ink-2">Shared rewards split along the remix chain: winner 50%, original 25%, in-between 25%.</p> : null}
        </div>
      </div>
      <div className={clsx(row, "border-t border-line bg-seal-soft")}>
        <span className={clsx(tile, "bg-surface text-seal")}><PenLine size={18} strokeWidth={1.75} aria-hidden /></span>
        <div className="min-w-0">
          <p className="text-caption text-ink-2">Your credit</p>
          <p className="text-label">&ldquo;{rules.credit}&rdquo;</p>
        </div>
      </div>
      <div className={clsx(row, "border-t border-line")}>
        <span className={clsx(tile, "bg-sunken")}><FileText size={18} strokeWidth={1.75} aria-hidden /></span>
        <div className="min-w-0">
          <p className="text-caption text-ink-2">Terms</p>
          <p className="text-body">You keep authorship; the owner gets a licence only if you win.</p>
          {rules.allowed !== "" ? <p className="text-caption text-ink-2">Allowed: {rules.allowed}</p> : null}
          <details>
            <summary className="flex h-11 cursor-pointer items-center text-chip underline">Read all</summary>
            <p className="pb-2 text-caption text-ink-2">{terms}</p>
          </details>
        </div>
      </div>
    </section>
  );
}

export function MadeRealSheet({ dropId, onClose }: { dropId: string; onClose: () => void }) {
  const owner = useOwnerAction(dropId);
  const { toast, toastError } = useToast();
  const [kind, setKind] = useState<ProofKind>("release");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const urlOk = url.trim() === "" || /^https?:\/\/\S+$/.test(url.trim());
  const submit = () =>
    owner.mutate(
      { kind: "made_real", proof: { kind, text: text.trim(), ...(url.trim() !== "" ? { url: url.trim() } : {}) } },
      { onSuccess: () => { toast("Made real. Everyone who shaped it has been told."); onClose(); }, onError: toastError },
    );
  const field = "rounded-field bg-surface px-4 text-body shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none";
  return (
    <Sheet title="Make it real" caption="Say what happened in the world. Every participant gets the news." onClose={onClose} testId="made-real-sheet"
      footer={<Button block loading={owner.isPending} disabled={text.trim() === "" || !urlOk} onClick={submit} data-testid="made-real-submit">Confirm: it&rsquo;s real</Button>}>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">What happened</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as ProofKind)} data-testid="made-real-kind" className={clsx(field, "h-14")}>
            {PROOF_KINDS.map((k) => <option key={k} value={k}>{PROOF_LABELS[k]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">In one sentence</span>
          <textarea rows={3} maxLength={400} value={text} onChange={(e) => setText(e.target.value)} data-testid="made-real-text" className={clsx(field, "resize-none py-3")} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Link to the proof (optional)</span>
          <input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} data-testid="made-real-url" className={clsx(field, "h-14")} />
          {!urlOk ? <span className="text-caption text-warn">Start the link with https://</span> : null}
        </label>
      </div>
    </Sheet>
  );
}

/** The Drop page: hero, the deal, results, the final, entries, owner controls, the sticky bar. */
export function DropScreen({ dropId }: { dropId: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const remixId = search.get("remix");
  const { userId, profile } = useSession();
  const { toast, toastError } = useToast();

  const dropQuery = useDrop(dropId);
  const [sort, setSort] = useState<EntrySort>("top");
  const entriesQuery = useDropEntries(dropId, sort);
  const topQuery = useDropEntries(dropId, "top");
  const { tally, mode } = useDropTally(dropId, { enabled: dropQuery.data != null });
  const myVotes = useMyVotes(dropId);
  const vote = useVote(dropId);
  const owner = useOwnerAction(dropId);

  const [termsAccepted, setTermsAccepted] = useState(false);
  // ?remix=<entry id> (the Remix button on an entry) opens the sheet on that entry. The URL is
  // the source of truth, not an initial state: Next keeps this screen's state alive when the
  // user comes back to it, so a state initialiser would not run again.
  const [entering, setEntering] = useState(false);
  const creating: { parentId: string | null } | null = remixId ? { parentId: remixId } : entering ? { parentId: null } : null;
  const [makingReal, setMakingReal] = useState(false);
  // The entry being remixed is read on its own: it may not be in the loaded top list, and the
  // sheet must not mount before it is known (its draft starts from the parent).
  const remixQuery = useEntry(creating?.parentId ?? "");

  useEffect(() => {
    rememberArrival(`drop:${dropId}`);
  }, [dropId]);

  // A status change seen on the tally (owner closed, final started) refreshes the Drop itself.
  const liveStatus = tally?.status;
  const livePhase = tally?.phase;
  const knownStatus = dropQuery.data?.status;
  const knownPhase = dropQuery.data?.phase;
  const refetchDrop = dropQuery.refetch;
  useEffect(() => {
    if (liveStatus && knownStatus && (liveStatus !== knownStatus || livePhase !== knownPhase)) void refetchDrop();
  }, [liveStatus, livePhase, knownStatus, knownPhase, refetchDrop]);

  const drop = dropQuery.data;
  const typed = useMemo(() => (drop ? typedDrop(drop) : null), [drop]);
  const allEntries = useMemo(() => topQuery.data ?? [], [topQuery.data]);
  const byId = useMemo(() => new Map(allEntries.map((e) => [e.id, e])), [allEntries]);
  const creditsQuery = useDropCredits(dropId, drop?.status === "made_real");
  const participant = useIsParticipant(dropId, drop?.status === "made_real");

  if (dropQuery.isLoading) return <ScreenSkeleton />;
  if (dropQuery.isError) return <div className="px-gutter py-6"><ErrorState error={dropQuery.error} onRetry={() => void dropQuery.refetch()} /></div>;
  if (!drop) {
    return (
      <div className="px-gutter py-6">
        <EmptyState title="This Drop isn't here" body="It may have been removed, or the link is incomplete." action={<Button variant="secondary" size="sm" onClick={() => router.push("/")}>See live Drops</Button>} />
      </div>
    );
  }

  const type = getDropType(drop.type);
  const isOwner = userId !== null && userId === drop.owner_id;
  const rules = drop.rules;
  const status = tally?.status ?? drop.status;
  const mine = myVotes.data ?? { open: [], final: null };
  const votesLeft = Math.max(rules.votes_per_user - mine.open.length, 0);
  const openVoting = status === "live" && drop.phase === "open";
  const inFinal = status === "finalists" && drop.phase === "final";
  const picking = status === "finalists" && drop.phase === "open";
  const entriesLocked = drop.entries_lock_at !== null;
  const canEnter = openVoting && !entriesLocked && typed !== null;
  const votesOf = (entry: EntryWithAuthor) => tally?.entry_votes[entry.id] ?? entry.votes_count;
  const shortlist = drop.final_shortlist.map((id) => byId.get(id)).filter((e): e is EntryWithAuthor => e !== undefined);
  const winner = drop.winner_entry_id ? byId.get(drop.winner_entry_id) ?? null : null;
  const leaderId = openVoting && allEntries.length > 0 && votesOf(allEntries[0]) > 0 ? allEntries[0].id : null;
  const remixParent = creating?.parentId && remixQuery.data?.drop_id === dropId && remixQuery.data.status === "published" ? remixQuery.data : null;
  const sheetReady = creating !== null && (!creating.parentId || !remixQuery.isLoading);
  const entries = entriesQuery.data ?? [];

  const onVote = (entry: EntryWithAuthor, phase: "open" | "final") => {
    const already = phase === "final" ? mine.final === entry.id : mine.open.includes(entry.id);
    if (phase === "final" && already) return;
    vote.mutate(
      { entryId: entry.id, action: already ? "unvote" : "vote", phase },
      {
        onSuccess: (result) => {
          if (typeof navigator !== "undefined") navigator.vibrate?.(10);
          const joined = result.joinedAs ? `You're @${result.joinedAs}. ` : "";
          toast(phase === "final" ? `${joined}Final vote counted.` : result.voted ? `${joined}Vote counted. ${result.votes_left} left.` : `Vote taken back. ${result.votes_left} left.`);
        },
        onError: toastError,
      },
    );
  };
  const ownerDo = (action: Parameters<typeof owner.mutate>[0], done: string) => owner.mutate(action, { onSuccess: () => toast(done), onError: toastError });

  const nextOwnerStep: "final" | "close" | "real" | null =
    status === "live" ? (rules.decision === "live_final" ? "final" : "close") : status === "finalists" ? (inFinal ? "close" : null) : status === "closed" && drop.winner_entry_id ? "real" : null;

  return (
    <article className="pb-28" data-type={drop.type} data-testid="drop-page" data-status={status}>
      <header className="art flex min-h-[280px] flex-col justify-between">
        <div className="flex items-center justify-between px-gutter pt-2">
          <button type="button" onClick={() => router.back()} aria-label="Back" className="flex h-10 w-10 items-center justify-center rounded-pill bg-surface text-ink shadow-1">
            <ArrowLeft size={22} strokeWidth={1.75} aria-hidden />
          </button>
          <Chip tone="art">{type?.label ?? "Drop"}</Chip>
        </div>
        <div className="scrim-b px-gutter pb-10 pt-16">
          <Link href={`/u/${drop.owner.handle}`} className="mb-2 flex items-center gap-2">
            <Avatar name={drop.owner.display_name} avatar={drop.owner.avatar} size={36} />
            <span className="text-label">{drop.owner.display_name}</span>
            {drop.owner.verified ? <VerifiedTick className="text-cream" /> : null}
            {drop.owner.demo_note ? <span className="rounded-pill bg-art-chip px-2 py-1 text-micro uppercase">demo concept</span> : null}
          </Link>
          <h1 data-testid="drop-title" className="font-serif text-display">{drop.title}</h1>
          <p className="mt-2 line-clamp-3 text-body">{drop.brief}</p>
        </div>
      </header>

      <div className="relative -mt-6 flex flex-col gap-4 rounded-t-sheet bg-paper px-gutter pt-5">
        <section className="flex flex-wrap items-center justify-between gap-3" aria-label="Status">
          {status === "live" ? <Countdown closesAt={drop.closes_at} /> : (
            <Chip>{status === "finalists" ? (inFinal ? "Final vote · one vote each" : "Finalists · the owner is picking") : status === "made_real" ? "Made real" : "Closed"}</Chip>
          )}
          <div className="flex flex-col items-end gap-1.5">
            <span className="flex items-center gap-1.5">
              <Users size={18} strokeWidth={1.75} aria-hidden />
              <span data-testid="drop-participants" className="nums font-serif text-numeral">{formatCount(tally?.participants_count ?? drop.participants_count, { compact: true })}</span>
              <span className="text-caption text-ink-2">{(tally?.participants_count ?? drop.participants_count) === 1 ? "fan in" : "fans in"}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <SourceBadge live={drop.is_live_real} />
              {status === "live" || status === "finalists" ? <LiveIndicator mode={mode} /> : null}
            </span>
          </div>
        </section>

        {drop.owner.demo_note ? <p className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">{drop.owner.demo_note}</p> : null}

        <RewardsCard drop={drop} termsContext={typed ? typed.type.termsContext(typed.drop) : "the result of this Drop"} />

        {status === "closed" || status === "made_real" ? (
          <section aria-label="Result" data-testid="drop-result" className="flex flex-col gap-3">
            <h2 className="font-serif text-title">{winner ? (status === "made_real" ? "It's real" : "The winner") : "No winner"}</h2>
            {winner ? (
              status === "made_real" ? (
                <EntryReal drop={drop} entry={winner} author={winner.author}
                  chain={(creditsQuery.data ?? []).map((c) => ({ entry: byId.get(c.entry_id) ?? winner, author: c.user, role: c.role, sharePct: Number(c.share_pct) }))} />
              ) : (
                <Link href={`/e/${winner.id}`} className="block h-56 overflow-hidden rounded-card shadow-art"><EntryPreview drop={drop} entry={winner} author={winner.author} /></Link>
              )
            ) : null}
            {winner ? <div className="flex"><ClipButton entryId={winner.id} label="Winner clip" winner /></div> : null}
            {drop.result_note ? <p data-testid="drop-result-note" className="text-body text-ink-2">{drop.result_note}</p> : null}
            {status === "made_real" ? (
              <div data-testid={participant.data ? "celebration" : "made-real-note"} className="flex flex-col items-center gap-2 rounded-card bg-seal-soft p-5 text-center">
                <Stamp size={96} animate />
                <p className="font-serif text-title">{participant.data ? "You helped make this. It's real now." : "The fans made this. It's real now."}</p>
                <p className="animate-write font-hand text-hand text-seal">we did that</p>
                <p className="text-chip">{plural(drop.participants_count, "fan")} shaped it</p>
                {drop.made_real?.url ? <a href={drop.made_real.url} target="_blank" rel="noreferrer noopener" className="text-chip underline">See the proof</a> : null}
              </div>
            ) : null}
            {status === "made_real" && (creditsQuery.data?.length ?? 0) > 0 ? (
              <ol data-testid="credit-chain" className="flex flex-col gap-2 rounded-card bg-surface p-4 shadow-1">
                {(creditsQuery.data ?? []).map((c) => (
                  <li key={c.id} className="flex items-center gap-3">
                    <Avatar name={c.user.display_name} avatar={c.user.avatar} size={32} />
                    <Link href={`/u/${c.user.handle}`} className="min-w-0 flex-1 truncate text-label">@{c.user.handle}</Link>
                    <span className="text-micro uppercase text-ink-2">{c.role === "winner" ? "Winner" : c.generation === 0 ? "Original" : "Remix"}</span>
                    <span className="nums w-14 text-right font-serif text-[1.1875rem] font-semibold">{Number(c.share_pct).toLocaleString("en", { maximumFractionDigits: 1 })}%</span>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        ) : null}

        {status === "finalists" ? (
          <section aria-label={inFinal ? "Final vote" : "Finalists"} className="flex flex-col gap-3">
            <div className="flex items-end justify-between">
              <h2 className="font-serif text-title">{inFinal ? "The final" : "Finalists"}</h2>
              {inFinal ? <span className="text-caption text-ink-2"><span data-testid="final-total" className="nums font-semibold text-ink">{formatCount(tally?.final_votes_count ?? drop.final_votes_count)}</span> final votes · split hidden until close</span> : null}
            </div>
            <ul className="flex flex-col gap-2">
              {shortlist.map((entry) => {
                const isMine = entry.author_id === userId;
                const picked = mine.final === entry.id;
                return (
                  <li key={entry.id} data-testid="finalist-row" data-entry-id={entry.id} className={clsx("flex min-h-16 items-center gap-3 rounded-field p-3", picked ? "bg-ink text-surface" : "bg-surface shadow-1")}>
                    <Link href={`/e/${entry.id}`} className="min-w-0 flex-1">
                      <span className="block truncate font-serif text-quote">{entryText(drop.type, entry.payload)}</span>
                      <span className={clsx("block text-caption", picked ? "opacity-80" : "text-ink-2")}>@{entry.author.handle}{picked ? " · your final vote" : ""}</span>
                    </Link>
                    {inFinal ? (
                      isMine ? <span className="text-caption">Yours</span> : <VoteControl final pressed={picked} disabled={mine.final !== null && !picked} onClick={() => onVote(entry, "final")} />
                    ) : isOwner ? (
                      <Button size="sm" variant="secondary" loading={owner.isPending} data-testid="pick-winner" onClick={() => ownerDo({ kind: "close", winnerEntryId: entry.id }, "Winner picked.")}>Pick</Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <section aria-label="Entries" className="flex flex-col gap-3">
          <div className="flex items-end justify-between">
            <h2 className="font-serif text-title">Entries</h2>
            <span className="text-caption text-ink-2">{plural(tally?.entries_count ?? drop.entries_count, "entry", "entries")} · {plural(tally?.votes_count ?? drop.votes_count, "vote")}</span>
          </div>
          <Segmented label="Sort entries" value={sort} onChange={setSort} options={[{ value: "top", label: "Top" }, { value: "new", label: "New" }, { value: "remixes", label: "Remixes" }]} />
          {entriesQuery.isLoading ? <SkeletonRows rows={3} /> : entriesQuery.isError ? <ErrorState error={entriesQuery.error} onRetry={() => void entriesQuery.refetch()} /> : entries.length === 0 ? (
            <EmptyState title={sort === "remixes" ? "No remixes yet" : "No entries yet. Be the first."} body={canEnter ? "The first entry sets the bar for everyone after." : "Entries are closed for this Drop."} />
          ) : (
            <ol className="flex flex-col gap-2">
              {entries.map((entry, index) => (
                <EntryRow key={entry.id} drop={drop} entry={entry} rank={index + 1} votes={votesOf(entry)} voted={mine.open.includes(entry.id)}
                  canVote={openVoting && votesLeft > 0 && !vote.isPending} isMine={entry.author_id === userId} leading={sort === "top" && entry.id === leaderId}
                  parentHandle={entry.parent_id ? byId.get(entry.parent_id)?.author.handle ?? null : null} onVote={() => onVote(entry, "open")} />
              ))}
            </ol>
          )}
          {type === undefined ? <p className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">Creating entries for this kind of Drop isn&rsquo;t available in this version yet. You can still vote.</p> : null}
        </section>

        {isOwner ? (
          <section aria-label="Owner controls" data-testid="owner-controls" className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-1">
            <h2 className="font-serif text-heading">Your Drop</h2>
            <p className="text-caption text-ink-2">
              {status === "made_real" ? "Done: it's real, and everyone who shaped it has been told." : status === "closed" ? (drop.winner_entry_id ? "Closed. When it has happened in the world, make it real." : "Closed without a winner.") : rules.decision === "live_final" ? `Start a final on the top ${rules.shortlist_size}: one vote each, split hidden until you close.` : rules.decision === "artist_pick" ? `Close to shortlist the top ${rules.shortlist_size}, then pick the winner.` : `Close to crown the most-voted entry (needs ${plural(rules.vote_threshold, "vote")}).`}
            </p>
            <div className="flex flex-wrap gap-2">
              {rules.decision === "live_final" && status === "live" ? (
                <Button size="sm" variant={nextOwnerStep === "final" ? "primary" : "secondary"} loading={owner.isPending} data-testid="final-start" onClick={() => ownerDo({ kind: "start_final" }, "The final is on.")}>Start final</Button>
              ) : null}
              {status === "live" && !entriesLocked ? (
                <Button size="sm" variant="tertiary" loading={owner.isPending} data-testid="entries-lock" onClick={() => ownerDo({ kind: "lock_entries" }, "Entries locked. Voting continues.")}>Lock entries</Button>
              ) : null}
              {status === "live" || inFinal ? (
                <Button size="sm" variant={nextOwnerStep === "close" ? "primary" : "secondary"} loading={owner.isPending} data-testid="drop-close" onClick={() => ownerDo({ kind: "close" }, picking || rules.decision === "artist_pick" ? "Shortlist ready. Pick the winner." : "Drop closed.")}>
                  {rules.decision === "artist_pick" && status === "live" ? "Close and shortlist" : "Close Drop"}
                </Button>
              ) : null}
              {status === "closed" && drop.winner_entry_id ? (
                <Button size="sm" variant="primary" data-testid="drop-made-real" onClick={() => setMakingReal(true)}>Make it real</Button>
              ) : null}
              {status === "made_real" ? <Chip tone="outline">Made real</Chip> : null}
              {status === "closed" && !drop.winner_entry_id ? <Chip tone="outline">Closed without a winner</Chip> : null}
              {status === "live" || status === "finalists" ? <InviteButton drop={drop} /> : null}
            </div>
          </section>
        ) : null}
      </div>

      <StickyBar>
        {openVoting ? (
          <div className="flex items-center gap-3">
            <span data-testid="votes-left" className="flex h-11 shrink-0 items-center gap-1.5 rounded-pill bg-sunken px-3 text-chip">
              <Droplet size={16} strokeWidth={1.75} aria-hidden />
              {votesLeft} {votesLeft === 1 ? "vote" : "votes"} left
            </span>
            {creating === null ? (
              <label className="flex h-11 shrink-0 items-center gap-2" title={`Credit: ${fillHandle(rules.credit, profile?.handle)}`}>
                <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} data-testid="drop-terms-accept" aria-label="I accept the terms" className="h-6 w-6 accent-[var(--ink)]" />
                <span className="text-caption text-ink-2">Terms</span>
              </label>
            ) : null}
            <Button block disabled={!canEnter} onClick={() => setEntering(true)} data-testid="drop-enter">
              {entriesLocked ? "Entries locked" : typed === null ? "Entries open soon" : dropVerb(drop.type)}
            </Button>
          </div>
        ) : (
          <p className="flex min-h-11 items-center justify-center text-center text-chip text-ink-2" data-testid="drop-closed-note">
            {inFinal ? (mine.final ? "Your final vote is in. Results when the owner closes." : "Final vote: pick one of the finalists above.") : picking ? "Entries and votes are closed. The owner is picking." : drop.result_note ?? "This Drop is closed."}
          </p>
        )}
      </StickyBar>

      {sheetReady && typed ? (
        <CreateSheet key={remixParent?.id ?? "new"} drop={{ ...drop, ...typed.drop, owner: drop.owner }} type={typed.type} parent={remixParent} others={allEntries}
          termsAccepted={termsAccepted} onTermsChange={setTermsAccepted} onClose={() => { setEntering(false); if (remixId) router.replace(`/d/${dropId}`); }} />
      ) : null}
      {makingReal ? <MadeRealSheet dropId={dropId} onClose={() => setMakingReal(false)} /> : null}
    </article>
  );
}
