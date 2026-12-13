"use client";

import clsx from "clsx";
import { ArrowLeft, ArrowUp, Check, FileText, Gift, PenLine, Share2, Trophy, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipButton } from "@/clip/ClipButton";
import { StickyBar } from "@/components/shell/AppFrame";
import { DeskHeroSleeve } from "@/components/social/DeskLead";
import { artProps, demoScenario } from "@/components/social/social-utils";
import { Avatar, Segmented, formatCount, plural } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, ErrorState, ScreenSkeleton, SkeletonRows } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { ConfirmDialog } from "@/drops/components/ConfirmDialog";
import { CtaButton, Deal, ENDED_ART, EndedRibbon, OwnerRow, StatusChip, StepsStrip, WinnerRow } from "@/drops/components/Clarity";
import { dropStatus, isEntriesLocked, leaderRows, promiseLine, proofLine, resultsAt, sponsorOf, stakeLine, timeLeft, type DropStatusInfo, type LeaderRow, type OwnerStep } from "@/drops/clarity";
import { YoureIn } from "@/drops/components/YoureIn";
import { RunPanel } from "@/drops/components/RunPanel";
import { TrackPlay } from "@/drops/components/TrackPlay";
import { Countdown } from "@/drops/components/Countdown";
import { CreateSheet } from "@/drops/components/CreateSheet";
import { RulesScreen, hasAcceptedRules, rememberRules } from "@/drops/components/RulesScreen";
import { DropBoard, EntryPreview, EntryReal } from "@/drops/components/EntryRender";
import { DropShowcase } from "@/drops/components/DropShowcase";
import { DropCoverVideo } from "@/drops/video/CoverVideo";
import { CoverButton } from "@/drops/video/CoverSheet";
import { videoCoverOf } from "@/drops/video/model";
import { dropVerb, entryText, getDropType, typedDrop } from "@/drops/registry";
import { precheck } from "@/ai/precheck";
import { fillHandle } from "@/drops/components/credit";
import {
  useDrop, useDropCredits, useDropEntries, useEntry, useIsParticipant, useMyVotes, useOwnerAction, useVote, type EntrySort,
} from "@/lib/api/drops";
import { rememberArrival } from "@/lib/auth/actions";
import { RemindMe } from "@/share/RemindMe";
import { openShare } from "@/share/open";
import { isDemoConcept } from "@/drops/types/shared/credits";
import { useSession } from "@/lib/auth/session";
import { useDropTally } from "@/lib/realtime/useDropTally";
import { useRoomCounts } from "@/lib/api/roomVote";
import { PROOF_KINDS, type DropWithOwner, type EntryWithAuthor, type ProofKind } from "@/lib/types";
import { resultNote } from "@/lib/resultNote";
import { goBack } from "@/components/auth/back";
import { qualityBar } from "@/drops/quality";

const PROOF_LABELS: Record<ProofKind, string> = {
  release: "Released", booking: "Booked", filming: "Filmed", install: "Installed", on_sale: "On sale", announcement: "Announced",
};

function VoteControl({ pressed, disabled, onClick, final = false }: { pressed: boolean; disabled: boolean; onClick: () => void; final?: boolean }) {
  // The vote disc (PALETTE_FINAL §3, verdict): an ink-2 hairline ring, bone once it's your vote; a 44px target.
  return (
    <button type="button" data-testid={final ? "final-vote" : "vote-button"} aria-pressed={pressed} aria-label={pressed ? "Voted" : "Vote"} disabled={disabled} onClick={onClick}
      className={clsx("flex h-11 w-11 shrink-0 items-center justify-center rounded-pill transition-transform duration-[120ms] ease-drop active:scale-[0.92]",
        pressed ? "animate-vote bg-action text-action-ink" : disabled ? "text-ink-3 shadow-[inset_0_0_0_1.5px_var(--line)]"
          : "text-ink-2 shadow-[inset_0_0_0_1.5px_var(--line-2)] hover:text-ink hover:shadow-[inset_0_0_0_1.5px_var(--ink)]")}>
      {pressed ? <Check size={22} strokeWidth={2.75} aria-hidden /> : <ArrowUp size={22} strokeWidth={2.25} aria-hidden />}
    </button>
  );
}

type Tier = "lead" | "podium" | "rest";
// PALETTE_FINAL §4: metal hue, size and surface separate every pair of places (also in grayscale).
const MEDAL = [
  { num: "w-8 text-[44px] text-rank-1", row: "bg-rank-1-soft shadow-[inset_0_0_0_1px_var(--rank-1-line)]" },
  { num: "w-8 text-[32px] text-rank-2", row: "bg-rank-2-soft shadow-[inset_0_0_0_1px_var(--line)]" },
  { num: "w-8 text-[32px] text-rank-3", row: "bg-rank-3-soft shadow-[inset_0_0_0_1px_var(--line)]" },
] as const;

/** The place: a metal numeral on the podium (gold 44, silver and bronze 32), a quiet mono one from #4. */
function Place({ rank, medal }: { rank: number; medal: number }) {
  return medal >= 0
    ? <span className={clsx("nums shrink-0 text-center font-display font-black leading-[0.85]", MEDAL[medal].num)}>{rank}</span>
    : <span className="nums w-8 shrink-0 text-center font-mono text-[15px] text-rank-n">{rank}</span>;
}

/** The entry's own tile render, scaled into a square cover: people vote on what they can see. */
// Memoized: a tally tick re-renders the page, not every thumbnail (props are query data, stable).
const EntryThumb = memo(function EntryThumb({ drop, entry, size }: { drop: DropWithOwner; entry: EntryWithAuthor; size: 44 | 56 | 88 }) {
  return (
    <span aria-hidden inert className="pointer-events-none relative shrink-0 overflow-hidden rounded-tag bg-sunken [&_*]:animate-none!" style={{ width: size, height: size }}>
      <span className="absolute left-0 top-0 block h-[176px] w-[176px] origin-top-left" style={{ transform: `scale(${size / 176})` }}>
        <EntryPreview drop={drop} entry={entry} author={null} />
      </span>
    </span>
  );
});

/**
 * A row of the entries leaderboard (DESIGN §8 "Entry card"). On Top, the order is the hierarchy:
 * #1 is a hero (its cover readable, "Leading · +n ahead"), #2 and #3 a podium tier, #4 on compact.
 * Every row's bar is its votes against the leader's, so the distances are visible.
 */
// Memoized (shallow: entry, votes, voted, canVote, rank and the rest are primitives or stable
// query data; onVote is a stable callback), so a tally tick re-renders only the rows it changed.
const EntryRow = memo(function EntryRow({ drop, entry, rank, tier, votes, bar, gap, chase = null, lead, voted, canVote, isMine, onVote, parentHandle }: {
  drop: DropWithOwner; entry: EntryWithAuthor;
  /** 1-based vote rank, or null when the list isn't ranked (New, Remixes). */
  rank: number | null; tier: Tier; votes: number;
  /** Votes against the leader's, 0..1. */
  bar: number;
  /** "+151 ahead", "12 behind #1"… */
  gap: string | null;
  /** Rows 4+ on Top: "31 to #3". */
  chase?: string | null;
  /** "Leading" while voting is open, "Most votes" after. */
  lead: string;
  voted: boolean; canVote: boolean; isMine: boolean; onVote: (entry: EntryWithAuthor) => void; parentHandle: string | null;
}) {
  const top = rank !== null && rank <= 3 && tier !== "rest" ? rank - 1 : -1;
  const meta = (
    <span className="block truncate text-caption text-ink-2">
      {isMine ? <span data-testid="entry-mine" className="mr-1.5 inline-flex rounded-pill bg-ink px-1.5 text-[0.6875rem] font-bold uppercase leading-4 tracking-[0.06em] text-surface">You</span> : null}
      @{entry.author.handle}{parentHandle ? ` · remix of @${parentHandle}` : ""}{entry.ai_assisted ? " · AI-assisted" : ""}
    </span>
  );
  const count = (big: boolean) => (
    <span className="flex shrink-0 flex-col items-end">
      <span data-testid="vote-count" className={clsx("nums font-mono font-bold", big ? "text-[1.25rem] leading-6 text-rank-1" : "text-[1rem] leading-5 text-ink")}>{formatCount(votes)}</span>
      <span className="text-[0.6875rem] uppercase leading-4 tracking-[0.08em] text-ink-2">{votes === 1 ? "vote" : "votes"}</span>
    </span>
  );
  const control = isMine ? <span className="w-11 shrink-0 text-center text-caption text-ink-2">Yours</span> : <VoteControl pressed={voted} disabled={!voted && !canVote} onClick={() => onVote(entry)} />;
  // Distance to the leader, neutral: solid gold is reserved for made real.
  const meter = (
    <span aria-hidden className={clsx("block overflow-hidden rounded-pill bg-sunken", tier === "rest" ? "h-1" : "h-1.5")}>
      <span className={clsx("block h-full rounded-pill", top >= 0 ? "bg-ink-2" : "bg-ink-3")} style={{ width: `${votes > 0 ? Math.max(bar * 100, 3) : 0}%` }} />
    </span>
  );
  const title = entryText(drop.type, entry.payload);

  if (tier === "lead") {
    return (
      <li data-testid="entry-card" data-entry-id={entry.id} data-rank={rank ?? undefined} data-tier="lead"
        className={clsx("relative flex flex-col gap-3 overflow-hidden rounded-card p-3", MEDAL[0].row, isMine && "outline outline-1 outline-ink/40")}>
        <Link href={`/e/${entry.id}`} className="relative flex min-w-0 gap-3">
          <EntryThumb drop={drop} entry={entry} size={88} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-end gap-2">
              <Place rank={1} medal={0} />
              <span data-testid="entry-lead" className="truncate text-[0.6875rem] font-bold uppercase leading-4 tracking-[0.09em] text-rank-1">{lead}{gap ? ` · ${gap}` : ""}</span>
            </span>
            <span className="mt-1 line-clamp-3 break-words font-sans text-[1.25rem] font-semibold leading-[26px] tracking-[-0.01em]">&bdquo;{title}&rdquo;</span>
            {meta}
          </span>
        </Link>
        {/* No share bar on the leader: a part-filled bar made #1 look like it was losing. */}
        <span className="relative flex items-center justify-end gap-3">
          {count(true)}
          {control}
        </span>
      </li>
    );
  }

  if (tier === "podium") {
    // Two rows, so a long line stays readable on a phone: the entry, then its standing.
    return (
      <li data-testid="entry-card" data-entry-id={entry.id} data-rank={rank ?? undefined} data-tier="podium"
        className={clsx("flex flex-col gap-2 rounded-field py-2.5 pl-2 pr-2.5", MEDAL[top].row, isMine && "outline outline-1 outline-ink/40")}>
        <Link href={`/e/${entry.id}`} className="flex min-w-0 items-center gap-3">
          <Place rank={rank ?? 0} medal={top} />
          <EntryThumb drop={drop} entry={entry} size={56} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="line-clamp-3 break-words font-sans text-[1.0625rem] font-semibold leading-[21px] tracking-[-0.01em]">&bdquo;{title}&rdquo;</span>
            {meta}
          </span>
        </Link>
        <span className="flex items-center gap-3 pl-11">
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            {meter}
            {gap ? <span className="nums truncate text-[0.6875rem] font-semibold leading-4 text-ink-2">{gap}</span> : null}
          </span>
          {count(false)}
          {control}
        </span>
      </li>
    );
  }

  return (
    <li data-testid="entry-card" data-entry-id={entry.id} data-rank={rank ?? undefined} data-tier="rest"
      className={clsx("flex items-center gap-3 py-2 pl-2 pr-2.5", isMine && "bg-raised shadow-[inset_3px_0_0_var(--ink)]")}>
      {rank !== null ? <Place rank={rank} medal={-1} /> : null}
      <Link href={`/e/${entry.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <EntryThumb drop={drop} entry={entry} size={44} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="line-clamp-2 break-words text-[15px] font-semibold leading-5">&bdquo;{title}&rdquo;</span>
          {meta}
          {chase ? <span data-testid="entry-chase" className="nums text-[0.6875rem] font-semibold leading-4 text-ink-2">{chase}</span> : null}
        </span>
      </Link>
      {count(false)}
      {control}
    </li>
  );
});

/** The leaderboard renders this many rows first; "Show more" renders the rest. */
const ROWS_FIRST = 20;

const DECISION_LINE: Record<string, (n: number) => string> = {
  crowd: () => "Most votes wins",
  artist_pick: (n) => `The owner picks from the fans' top ${n}`,
  live_final: (n) => `Live final on the top ${n}`,
};

function DealRow({ icon, title, sub, tag, children }: { icon: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; tag?: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-t border-line py-3 first-of-type:border-t-0">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-well bg-sunken text-ink">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-label">{title}</p>
        {sub ? <p className="text-caption text-ink-2">{sub}</p> : null}
        {children}
      </div>
      {tag ? <span className="mt-1 shrink-0 rounded-tag px-1.5 py-0.5 font-mono text-[0.6875rem] uppercase leading-4 tracking-[0.06em] text-ink-2 shadow-[inset_0_0_0_1px_var(--line-2)]">{tag}</span> : null}
    </div>
  );
}

/** "What you get": rewards, the exact credit, how it is decided and the terms, above Enter (DESIGN §10.4). */
function RewardsCard({ drop, onReadAll, credit, creditSub, handle }: {
  drop: DropWithOwner; onReadAll: () => void;
  /** The credit as this reader should see it: theirs, the winner's, or the template for the owner. */
  credit: string; creditSub: string; handle: string | null | undefined;
}) {
  const rules = { ...drop.rules, credit };
  const decision = (DECISION_LINE[rules.decision] ?? DECISION_LINE.crowd)(rules.shortlist_size);
  return (
    <section data-testid="drop-rewards" aria-label="What you get" className="rounded-card bg-surface px-4 pb-1 pt-4 shadow-[inset_0_0_0_1px_var(--line)]">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[1.375rem] uppercase leading-6">What you get</h2>
        <span className="truncate text-caption text-ink-2">Set by {drop.owner.display_name}</span>
      </div>
      <div className="mt-1 flex flex-col">
        {rules.rewards.length === 0 ? (
          <DealRow icon={<Gift size={18} strokeWidth={1.75} aria-hidden />} title="The credit and the moment" sub="No prize: your name on the result" tag="Winner" />
        ) : rules.rewards.map((r, i) => (
          <DealRow key={i} icon={<Gift size={18} strokeWidth={1.75} aria-hidden />} title={fillHandle(r.label, handle)}
            sub={r.shared_along_chain ? "Shared along the remix chain: winner 50%, original 25%, in-between 25%" : "For the winning entry"} tag={r.shared_along_chain ? "Chain" : "Winner"} />
        ))}
        <DealRow icon={<PenLine size={18} strokeWidth={1.75} aria-hidden className="text-ink-2" />} title={<>&ldquo;{rules.credit}&rdquo;</>} sub={creditSub} tag="Credit" />
        <DealRow icon={<Trophy size={18} strokeWidth={1.75} aria-hidden />} title={decision}
          sub={`${plural(rules.votes_per_user, "vote")} each · licensed only if it wins · you keep authorship`}>
          {rules.allowed !== "" ? <p className="mt-1 text-caption text-ink-2">Allowed: {rules.allowed}</p> : null}
        </DealRow>
        <DealRow icon={<FileText size={18} strokeWidth={1.75} aria-hidden />} title="The rules and terms" sub="Licence only if you win · authorship stays yours">
          <button type="button" onClick={onReadAll} data-testid="drop-rules-open" className="flex h-11 items-center text-chip underline">Read all</button>
        </DealRow>
      </div>
    </section>
  );
}

/**
 * An example of a true sentence, per Drop type: a hint in the empty field, never a value, so
 * nothing is sent that the owner did not write. Only a line Drop talks about a verse.
 */
const PROOF_EXAMPLES: Record<string, string> = {
  line: "Recorded for the album: the fans' line is in verse 2.",
  song_title: "The fans named the single: it's out Friday under their title.",
  choice: "We played the room's pick live tonight.",
  design: "The fans' design is printed on the tour shirt.",
  lineup: "The fans' lineup is Saturday's setlist.",
  merch: "The fans' pick is in the merch shop from today.",
};
const proofExample = (type?: string) => (type && PROOF_EXAMPLES[type]) || "Say what happened in the world, in one sentence.";

/** `defaultUrl`: a proof link to start from (the stage offers the winner's page, which anyone can open). */
export function MadeRealSheet({ dropId, type, onClose, defaultUrl = "" }: { dropId: string; type?: string; onClose: () => void; defaultUrl?: string }) {
  const owner = useOwnerAction(dropId);
  const { toast, toastError } = useToast();
  const [kind, setKind] = useState<ProofKind>("release");
  const [text, setText] = useState("");
  const [url, setUrl] = useState(defaultUrl);
  const urlOk = url.trim() === "" || /^https?:\/\/\S+$/.test(url.trim());
  const [checking, setChecking] = useState(false);
  const [held, setHeld] = useState(false);
  // The proof goes to every participant: the sentence and the link pass the same moderation as entries.
  const submit = async () => {
    setChecking(true);
    setHeld(false);
    const check = await precheck("drop", [text.trim(), url.trim()]);
    setChecking(false);
    if (check.verdict === "hold") { setHeld(true); return; }
    owner.mutate(
      { kind: "made_real", proof: { kind, text: text.trim(), ...(url.trim() !== "" ? { url: url.trim() } : {}) } },
      { onSuccess: () => { toast("Made real. Everyone who shaped it has been told."); onClose(); }, onError: toastError },
    );
  };
  const field = "rounded-field bg-surface px-4 text-body shadow-[inset_0_0_0_1.5px_var(--line)] focus:shadow-[inset_0_0_0_2px_var(--ink)] focus:outline-none";
  return (
    <Sheet title="Make it real" caption="Say what happened in the world. Every participant gets the news." onClose={onClose} testId="made-real-sheet"
      footer={<Button block loading={owner.isPending || checking} disabled={text.trim() === "" || !urlOk} onClick={() => void submit()} data-testid="made-real-submit">Confirm: it&rsquo;s real</Button>}>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">What happened</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as ProofKind)} data-testid="made-real-kind" className={clsx(field, "h-14")}>
            {PROOF_KINDS.map((k) => <option key={k} value={k}>{PROOF_LABELS[k]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">In one sentence</span>
          <textarea rows={3} maxLength={400} value={text} onChange={(e) => setText(e.target.value)} placeholder={proofExample(type)} data-testid="made-real-text" className={clsx(field, "resize-none py-3 placeholder:text-ink-3")} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption text-ink-2">Link to the proof (optional)</span>
          <input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} data-testid="made-real-url" className={clsx(field, "h-14")} />
          {!urlOk ? <span className="text-caption text-warn">Start the link with https://</span> : null}
        </label>
        {held ? (
          <p role="status" data-testid="made-real-held" className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">
            This needs a second look before it goes to everyone. Reword the sentence or check the link, then confirm again.
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}

type OwnerAction = Parameters<ReturnType<typeof useOwnerAction>["mutate"]>[0];
/** An owner action waiting for its confirm (UX audit #2): what happens, in plain words. */
type OwnerConfirm = { title: string; body: string; label: string; danger: boolean; action: OwnerAction; done: string };

/** The Drop page: hero, the deal, results, the final, entries, owner controls, the sticky bar. */
export function DropScreen({ dropId }: { dropId: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const remixId = search.get("remix");
  const { userId, profile } = useSession();
  const { toast, toastError } = useToast();

  const dropQuery = useDrop(dropId);
  const [sort, setSort] = useState<EntrySort>("top");
  const [allRows, setAllRows] = useState(false);
  const entriesQuery = useDropEntries(dropId, sort);
  const topQuery = useDropEntries(dropId, "top");
  // The tally only moves while votes are open: no channel or poll for a draft, closed or ended Drop.
  const tallyOpen = dropQuery.data?.status === "live" || dropQuery.data?.status === "finalists";
  const liveTally = useDropTally(dropId, { enabled: tallyOpen });
  // A tally cached while votes were open must not outlive them: once closed, the Drop row is the truth.
  const tally = tallyOpen ? liveTally.tally : null;
  const { mode } = liveTally;
  // Phones in the room vote without an account (room_votes): their votes and devices are added to
  // every count here, so the page, the stage and /live show one number.
  const room = useRoomCounts(dropId, dropQuery.data?.status === "live" || dropQuery.data?.status === "finalists");
  const myVotes = useMyVotes(dropId);
  const vote = useVote(dropId);
  const owner = useOwnerAction(dropId);
  // A stable vote handler, so the memoized rows don't all re-render on every tally tick.
  const myVotesRef = useRef(myVotes.data);
  useEffect(() => { myVotesRef.current = myVotes.data; }, [myVotes.data]);
  const voteMutate = vote.mutate;
  const onVote = useCallback((entry: EntryWithAuthor, phase: "open" | "final") => {
    const mine = myVotesRef.current ?? { open: [], final: null };
    const already = phase === "final" ? mine.final === entry.id : mine.open.includes(entry.id);
    if (phase === "final" && already) return;
    voteMutate(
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
  }, [voteMutate, toast, toastError]);
  const onOpenVote = useCallback((entry: EntryWithAuthor) => onVote(entry, "open"), [onVote]);

  // Rules first (PRODUCT_MODEL §7.1, §8.1): Take part and Remix open the full Rules page directly,
  // signed in or not, once per Drop; then the maker. A signed-out person joins at Post (the join
  // sheet opens over the maker, and the draft stays). Accepted once per Drop, remembered in
  // localStorage (per account, or for the visitor until they join); the create RPC still records
  // acceptance with every entry. Voting never shows the Rules page.
  const [acceptedNow, setAcceptedNow] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [posted, setPosted] = useState<{ id: string; status: string } | null>(null);
  // Accepted as a visitor, then joined at Post: the acceptance carries over to the new account.
  useEffect(() => {
    if (userId && acceptedNow === dropId) rememberRules(dropId, userId);
  }, [userId, acceptedNow, dropId]);
  // ?remix=<entry id> (the Remix button on an entry) and ?enter=1 (Enter) open the sheet. The URL
  // is the source of truth, so the phone's Back closes the sheet before it leaves the page.
  const enterParam = search.get("enter") === "1";
  const pushedEnter = useRef(false);
  const creating: { parentId: string | null } | null = remixId ? { parentId: remixId } : enterParam ? { parentId: null } : null;
  const [confirm, setConfirm] = useState<OwnerConfirm | null>(null);
  // A Drop past its deadline reads as closed even before the server closes it (UX audit #5).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  const [makingReal, setMakingReal] = useState(false);
  // The entry being remixed is read on its own: it may not be in the loaded top list, and the
  // sheet must not mount before it is known (its draft starts from the parent).
  const remixQuery = useEntry(creating?.parentId ?? "");

  useEffect(() => {
    rememberArrival(`drop:${dropId}`);
  }, [dropId]);

  // /d/<id>#entries (the feed rail's Vote link) lands on the leaderboard once it has rendered;
  // scroll-mt on the section keeps its title clear of the top bar.
  const loaded = dropQuery.data != null && entriesQuery.data != null && topQuery.data != null;
  useEffect(() => {
    if (!loaded || typeof window === "undefined" || window.location.hash !== "#entries") return;
    // After the lists above have laid out (two frames), then once more for late images and fonts.
    const go = () => document.getElementById("entries")?.scrollIntoView({ block: "start" });
    let inner = 0;
    const outer = window.requestAnimationFrame(() => { inner = window.requestAnimationFrame(go); });
    const late = window.setTimeout(go, 600);
    return () => { window.cancelAnimationFrame(outer); window.cancelAnimationFrame(inner); window.clearTimeout(late); };
  }, [loaded]);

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
  const allEntries = useMemo(() => {
    const top = topQuery.data ?? [];
    const plus = room.open_by_entry;
    if (Object.keys(plus).length === 0) return top;
    return [...top].sort((a, b) => (b.votes_count + (plus[b.id] ?? 0)) - (a.votes_count + (plus[a.id] ?? 0)));
  }, [topQuery.data, room.open_by_entry]);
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
  const coverVideo = videoCoverOf(drop) !== null && (isOwner || videoCoverOf(drop)?.cleared === true);
  const rules = drop.rules;
  const status = tally?.status ?? drop.status;
  const mine = myVotes.data ?? { open: [], final: null };
  const votesLeft = Math.max(rules.votes_per_user - mine.open.length, 0);
  const expired = status === "live" && drop.closes_at != null && Date.parse(drop.closes_at) <= now;
  const openVoting = status === "live" && drop.phase === "open" && !expired && type !== undefined;
  const inFinal = status === "finalists" && drop.phase === "final";
  const picking = status === "finalists" && drop.phase === "open";
  const entriesLocked = isEntriesLocked(drop.entries_lock_at, now);
  const canEnter = openVoting && !entriesLocked && typed !== null;
  const votesOf = (entry: EntryWithAuthor) => (tally?.entry_votes[entry.id] ?? entry.votes_count) + (room.open_by_entry[entry.id] ?? 0);
  const shortlist = drop.final_shortlist.map((id) => byId.get(id)).filter((e): e is EntryWithAuthor => e !== undefined);
  const winner = drop.winner_entry_id ? byId.get(drop.winner_entry_id) ?? null : null;
  // The ranked list (live votes, ties to the earlier entry): the leaderboard and the fan's stake.
  const board = leaderRows(allEntries, votesOf, userId);
  const ladderEntries = board.map((r) => r.entry);
  const ladder = board.map((r) => r.votes);
  const stakeOf = (entryId?: string) => {
    const i = ladderEntries.findIndex((e) => (entryId ? e.id === entryId : e.author_id === userId));
    return i < 0 ? null : { entry: ladderEntries[i], line: stakeLine(i + 1, ladder, Math.max(ladder.length, tally?.entries_count ?? drop.entries_count)) };
  };
  const myStake = userId && !isOwner ? stakeOf() : null;
  const stakeWhen = inFinal ? "The final vote is live now" : picking ? `${drop.owner.display_name} picks the winner`
    : [drop.closes_at ? timeLeft(Date.parse(drop.closes_at) - now) : "", resultsAt(drop.closes_at)].filter(Boolean).join(" · ");
  const remixParent = creating?.parentId && remixQuery.data?.drop_id === dropId && remixQuery.data.status === "published" ? remixQuery.data : null;
  const sheetReady = creating !== null && (!creating.parentId || !remixQuery.isLoading);
  const rulesAccepted = acceptedNow === dropId || (typeof window !== "undefined" && hasAcceptedRules(dropId, userId));
  const termsContext = typed ? typed.type.termsContext(typed.drop) : "the result of this Drop";
  const closeCreate = () => {
    if (pushedEnter.current && !remixId) { pushedEnter.current = false; router.back(); }
    else router.replace(`/d/${dropId}`, { scroll: false });
  };
  // The 5 questions' status, in the shared language (PRODUCT_MODEL §3). An unregistered type is never "open".
  const baseStatus = dropStatus({ ...drop, status, owner: drop.owner }, now);
  const clarity: DropStatusInfo = type === undefined
    ? { ...baseStatus, state: "draft", label: "Coming in a later version", tone: "grey", cta: "", ctaTone: "outline", canEnter: false, pulse: false }
    : baseStatus;
  const over = clarity.state === "ended" || clarity.state === "made_real";
  // A demo concept (a real name, with the organisers' permission): one DEMO CONCEPT tag, and its
  // rewards never read "Promised by" (PRODUCT_MODEL §3.6).
  const concept = isDemoConcept(drop);
  const sponsor = sponsorOf(drop.config);
  // Accounts that took part + room phones that voted without an account (one number with the stage).
  const fans = (tally?.participants_count ?? drop.participants_count) + room.devices;
  // The cover slot: the Drop's art today; a Drop posted as a short video (cover.kind "video") gets
  // slice 11's player in the same box.
  const coverKind = typeof drop.cover?.kind === "string" ? drop.cover.kind : "art";
  const toSection = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  // "Vote on the entries" opens Top entries; it never casts a vote (§3.4).
  const toTopEntries = () => { setSort("top"); toSection("entries"); };
  const shareDrop = () => {
    if (openShare({ title: "Share this Drop", path: `/d/${drop.id}`, text: `${drop.title} · on Drops`, shareTitle: drop.title, kind: "drop_link", dropId: drop.id, storyPath: `/d/${drop.id}/story-image` })) return;
    const url = typeof window !== "undefined" ? window.location.href.split("?")[0] : "";
    if (navigator.share) void navigator.share({ title: drop.title, url }).catch(() => {});
    else void navigator.clipboard?.writeText(url).then(() => toast("Link copied."), () => {});
  };
  const winnerParent = winner?.parent_id ? byId.get(winner.parent_id)?.author.handle : null;
  const winnerRoot = winner?.root_id && winner.root_id !== winner.id ? byId.get(winner.root_id)?.author.handle : null;
  const credit = winner
    ? fillHandle(rules.credit, winner.author.handle, { parent: winnerParent, root: winnerRoot })
    : fillHandle(rules.credit, isOwner ? "winner" : profile?.handle);
  const creditSub = winner ? "The winner's credit" : isOwner ? "The winner's credit, with their name" : "Your credit if it wins, always with your name";
  // Take part: straight to the Rules page (the first time in this Drop), then the maker.
  const onEnter = () => {
    pushedEnter.current = true;
    router.push(`/d/${dropId}?enter=1`, { scroll: false });
  };
  const onAcceptRules = () => {
    rememberRules(dropId, userId);
    setAcceptedNow(dropId);
  };
  // On Top the order is live (the tally), and the top 3 with votes form the hero and the podium.
  // New and Remixes keep their own order; their rows still carry vote rank data, but no podium.
  const rows: LeaderRow<EntryWithAuthor>[] = sort === "top" ? board : leaderRows(entriesQuery.data ?? [], votesOf, userId)
    .sort((a, b) => (entriesQuery.data ?? []).indexOf(a.entry) - (entriesQuery.data ?? []).indexOf(b.entry));
  const entries = rows.map((r) => r.entry);
  const podiumN = sort === "top" ? Math.min(3, rows.filter((r) => r.votes > 0).length) : 0;

  const ownerDo = (c: OwnerConfirm) => owner.mutate(c.action, {
    onSuccess: () => { toast(c.done); setConfirm(null); },
    onError: (error) => { toastError(error); setConfirm(null); },
  });
  const entriesN = tally?.entries_count ?? drop.entries_count;
  const votesN = (tally?.votes_count ?? drop.votes_count) + room.open_total;
  const finalN = (tally?.final_votes_count ?? drop.final_votes_count) + room.final_total;
  // Every irreversible step names its consequence (PRODUCT_MODEL §5, Run panel).
  const closeConfirm = (): OwnerConfirm => inFinal
    ? { title: "Close the vote?", body: `${plural(finalN, "final vote")} in. The finalist with the most final votes wins, and everyone in the Drop is told.`, label: "Close the vote", danger: true, action: { kind: "close" }, done: "Final closed." }
    : rules.decision === "artist_pick"
      ? { title: "Close and shortlist?", body: `${plural(entriesN, "entry", "entries")}, ${plural(votesN, "vote")}. Nobody can take part or vote after this. The top ${rules.shortlist_size} become your shortlist, then you pick the winner.`, label: "Close and shortlist", danger: true, action: { kind: "close" }, done: "Shortlist ready. Pick the winner." }
      : { title: "Close now?", body: `${plural(entriesN, "entry", "entries")}, ${plural(votesN, "vote")}. Nobody can take part or vote after this. The most-voted entry wins if it has at least ${plural(rules.vote_threshold, "vote")}.`, label: "Close now", danger: true, action: { kind: "close" }, done: "Drop closed." };
  const startFinalConfirm: OwnerConfirm = { title: "Start the final?", body: `Entries and open voting close now. The top ${rules.shortlist_size} go to a final: one vote each, the split hidden until you close.`, label: "Start the final", danger: false, action: { kind: "start_final" }, done: "The final is on." };
  const shareWinner = () => {
    if (!winner || typeof window === "undefined") return;
    if (openShare({ title: "Share the winner", path: `/e/${winner.id}`, text: `The winner of "${drop.title}" is real now · on Drops`, shareTitle: `${drop.title}: the winner`, kind: "entry_link", dropId: drop.id, entryId: winner.id, storyPath: `/e/${winner.id}/story-image` })) return;
    const url = `${window.location.origin}/e/${winner.id}`;
    if (navigator.share) void navigator.share({ title: `${drop.title}: the winner`, url }).catch(() => {});
    else void navigator.clipboard?.writeText(url).then(() => toast("Winner link copied."), () => {});
  };
  const onOwnerStep = (step: OwnerStep) => {
    if (step === "close") setConfirm(closeConfirm());
    else if (step === "start_final") setConfirm(startFinalConfirm);
    else if (step === "pick") toSection("finalists");
    else if (step === "make_real") setMakingReal(true);
    else if (step === "share_winner") shareWinner();
    else if (step === "share") shareDrop();
  };

  // The Drop's own art (cover.art from /open) or the owner's photo; the page keeps the type palette otherwise.
  const heroArt = { ...artProps(drop), "data-owner": undefined };
  return (
    <article className="pb-28 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(400px,0.9fr)] lg:gap-x-[clamp(32px,3vw,56px)] lg:px-(--gutter) lg:pb-10 lg:pt-2" data-type={drop.type} data-testid="drop-page" data-status={status}>
      <header data-testid="drop-header" data-cover-kind={coverKind} data-cover={coverVideo ? "video" : "post"}
        className={clsx("relative flex flex-col justify-between overflow-hidden text-cream lg:contents", coverVideo ? "min-h-[min(72svh,640px)]" : "min-h-[236px]")}>
        {/* Desktop (globals.css §7 "Drop page"): the art is a sticky hero on the left, the words go right. Phones: no boxes. */}
        <div data-slot="drop-hero" className="contents"><div data-slot="drop-hero-panel" className="contents">
        {/* Cover slot: art, or the owner's short video (slice 11) when cleared. Ended art is desaturated. */}
        <div aria-hidden className={clsx("pointer-events-none absolute inset-0", clarity.state === "ended" && ENDED_ART)}>
          <div className="art h-full w-full max-lg:[--art-logo-inset:6px_30%_calc(100%_-_58px)] lg:[--art-logo-inset:3%_30%_75%]" {...heroArt}>
            <svg className={clsx("absolute inset-x-0 top-0 h-[46%] w-full", (coverVideo || heroArt["data-art-photo"] !== undefined) && "hidden")} viewBox="0 0 100 50" preserveAspectRatio="xMidYMax slice">
              <defs>
                <linearGradient id="drop-sun" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--cream)" stopOpacity=".95" />
                  <stop offset=".7" stopColor="var(--art-glow)" />
                </linearGradient>
              </defs>
              <circle cx="50" cy="52" r="26" fill="url(#drop-sun)" />
              {[0, 1, 2, 3, 4].map((i) => <rect key={i} x="0" y={37 + i * 3.1} width="100" height={0.5 + i * 0.5} fill="var(--art-a)" />)}
            </svg>
          </div>
        </div>
        {/* Its sound pill sits under the header buttons on desktop too, never on Share. */}
        {coverVideo ? <DropCoverVideo drop={drop} variant="header" className="lg:[&_[data-testid=cover-sound]]:top-16" /> : null}
        {clarity.state === "ended" ? <EndedRibbon className="top-[78px]" /> : null}
        {clarity.state === "made_real" ? (
          <span className="absolute right-[76px] top-2 z-[2] rounded-pill bg-paper p-1 shadow-art"><Stamp size={60} className="text-cream!" /></span>
        ) : null}
        <div className="relative z-[2] flex items-center justify-between px-gutter pt-2">
          <button type="button" onClick={() => goBack(router, "/")} aria-label="Back" className="glass flex h-11 w-11 items-center justify-center rounded-pill text-cream">
            <ArrowLeft size={22} strokeWidth={1.75} aria-hidden />
          </button>
          <button type="button" aria-label="Share this Drop" className="glass flex h-11 w-11 items-center justify-center rounded-pill text-cream"
            onClick={shareDrop}>
            <Share2 size={20} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
        {coverVideo ? null : <DeskHeroSleeve drop={drop} lead={allEntries[0] ?? null} />}
        </div></div>
        {/* 1. Who asks?  2. What do they need from you? */}
        <div data-slot="drop-ask" className="relative z-[1] scrim-b px-gutter pb-8 pt-8 lg:bg-none lg:px-0 lg:pb-0 lg:pt-2">
          <OwnerRow profile={drop.owner} verb={over ? "asked:" : "asks:"} demo={concept} />
          {sponsor ? (
            // Quiet, never Volt: a sponsor presents the Drop; the owner asks.
            <Link href={sponsor.handle ? `/u/${sponsor.handle}` : "#"} data-testid="drop-presented-by"
              className="mt-2 inline-flex min-h-8 items-center rounded-pill bg-art-chip px-3 text-[0.75rem] font-semibold uppercase tracking-[0.06em] text-cream/85 underline-offset-2 hover:underline">
              {sponsor.label}
            </Link>
          ) : null}
          <h1 data-testid="drop-title" className="mt-2.5 text-balance break-words font-display text-[2.75rem] leading-[42px] lg:mt-4 lg:pb-[0.08em] lg:text-[length:var(--d-hero)] lg:leading-[0.9]">{drop.title.split(/(„[^”]+”)/).map((p, i) => (i % 2 ? <em key={i} className="italic">{p}</em> : p))}</h1>
          {drop.brief ? <p className="mt-2 line-clamp-2 text-[0.9375rem] leading-[21px] text-ink-2 lg:mt-4 lg:line-clamp-3 lg:text-[1.0625rem] lg:leading-[26px]">{drop.brief}</p> : null}
        </div>
      </header>

      <div data-slot="drop-flow" className="relative -mt-6 flex flex-col gap-4 rounded-t-sheet bg-paper px-gutter pt-5 lg:contents lg:[&>*+*]:mt-5">
        {/* A type's one live view (the design type's object in 3D, wearing the lead): still while the create sheet is open. */}
        {typed?.type.Showcase && !coverVideo ? (
          <DropShowcase type={typed.type} drop={{ ...drop, ...typed.drop, owner: drop.owner }} lead={winner ?? ladderEntries[0] ?? null} winner={winner !== null}
            still={Boolean(sheetReady && canEnter && rulesAccepted)} />
        ) : null}
        {/* 3. What do you make?  4. What does the winner get?  5. Is it open? Then how it works, in three steps. */}
        <section data-testid="drop-status" aria-label="Status" className="flex flex-col gap-3 lg:contents">
          {type ? <Deal drop={drop} state={clarity.state} promise={concept ? null : { handle: drop.owner.handle }} funding className="bg-surface!" /> : null}
          <TrackPlay dropId={drop.id} config={drop.config} />
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <StatusChip status={clarity} testId="drop-status-chip" />
            {clarity.state === "open" && drop.closes_at ? <Countdown closesAt={drop.closes_at} size="sm" /> : (
              <span className="inline-flex items-center gap-1 text-[0.75rem] font-semibold leading-4 text-ink-2">
                <Users size={14} strokeWidth={2} aria-hidden />
                <b data-testid="drop-participants" className="nums font-mono font-bold text-ink">{formatCount(fans, { compact: true })}</b>
                {over ? (fans === 1 ? "fan took part" : "fans took part") : fans === 1 ? "fan in" : "fans in"}
              </span>
            )}
          </div>
          {over && winner ? (
            <WinnerRow profile={winner.author} title={entryText(drop.type, winner.payload)} href="#result"
              sub={`by @${winner.author.handle} · ${plural(votesOf(winner), "vote")}`} />
          ) : null}
          {type ? <StepsStrip drop={{ ...drop, status }} state={clarity.state} ownerName={drop.owner.display_name} /> : null}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[0.75rem] leading-4 text-ink-2">
            {clarity.state === "open" && drop.closes_at ? (
              <span className="inline-flex items-center gap-1 font-semibold">
                <Users size={14} strokeWidth={2} aria-hidden />
                <b data-testid="drop-participants" className="nums font-mono font-bold text-ink">{formatCount(fans, { compact: true })}</b>
                {fans === 1 ? "fan in" : "fans in"}
              </span>
            ) : null}
            {openVoting ? (
              <span data-testid="votes-left">
                <span className="nums font-mono font-bold text-ink">{votesLeft}</span> {votesLeft === 1 ? "vote" : "votes"} left
              </span>
            ) : null}
            {/* "Real people" wherever every number is real (PRODUCT_MODEL §3.5, §6.7); never a "Live" word (UX audit #18). */}
            {drop.is_live_real ? (
              <span data-testid="source-badge" data-source="live">Real people</span>
            ) : <span data-testid="source-badge" data-source="demo">Demo data</span>}
            {/* Connection state as a quiet dot, never a "Live" word next to a closed Drop (UX audit #18). */}
            {openVoting || inFinal ? (
              <span role="img" data-testid="live-indicator" data-mode={mode} aria-label={mode === "live" ? "Numbers update live" : "Reconnecting: numbers may lag"}
                title={mode === "live" ? "Numbers update live" : "Reconnecting"} className={clsx("h-2 w-2 rounded-pill", mode === "live" ? "bg-ink-3" : "animate-pulse bg-warn")} />
            ) : null}
            {/* The dot travels with the link, so a wrapped line never ends in a stray separator. */}
            <span className="inline-flex items-center gap-x-2 whitespace-nowrap">
              <span aria-hidden>·</span>
              <button type="button" onClick={() => setRulesOpen(true)} data-testid="drop-rules-link" className="inline-flex min-h-8 items-center underline">Rules and terms</button>
            </span>
          </div>
          {status === "live" || status === "finalists" ? <RemindMe drop={drop} /> : null}
        </section>

        {/* The owner's controls sit right under the ask, never below the entries (DESKTOP_AUDIT row 15). */}
        {isOwner ? (
          <RunPanel drop={drop} clarity={clarity} counts={{ fans, entries: entriesN, remixes: drop.remixes_count, votes: votesN }} onStep={onOwnerStep} pending={owner.isPending}
            onLock={status === "live" && !entriesLocked ? () => setConfirm({ title: "Lock entries?", body: `${plural(entriesN, "entry", "entries")} so far. Nobody can enter or remix after this; voting stays open until you close.`, label: "Lock entries", danger: true, action: { kind: "lock_entries" }, done: "Entries locked. Voting continues." }) : undefined}
            extra={status === "live" || status === "finalists" ? <CoverButton drop={drop} /> : null} />
        ) : null}

        <RewardsCard drop={drop} onReadAll={() => setRulesOpen(true)} credit={credit} creditSub={creditSub} handle={winner ? winner.author.handle : isOwner ? "winner" : profile?.handle} />

        {/* The one demo notice, under the deal (PRODUCT_MODEL §3.6). */}
        {concept ? (
          <p data-testid="drop-demo-notice" className="rounded-field bg-sunken px-4 py-3 text-caption text-ink-2">
            A demo concept made for HACKSTAGE with the organisers&rsquo; permission. Not run by {drop.owner.display_name}{/[.!?]$/.test(drop.owner.display_name) ? "" : "."}
          </p>
        ) : null}

        {myStake && (openVoting || inFinal || picking) ? (
          <section data-testid="drop-stake" aria-label="Your stake" className="flex flex-col gap-3 rounded-card bg-surface px-4 py-3 shadow-[inset_0_0_0_1px_var(--line)] sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <h2 className="text-micro uppercase text-ink-2">Your stake</h2>
              <p data-testid="drop-stake-line" className="nums text-body font-semibold">{myStake.line}</p>
              <p className="text-caption text-ink-2">{stakeWhen}</p>
            </div>
            {openVoting ? <ClipButton entryId={myStake.entry.id} label="Share your clip" /> : null}
          </section>
        ) : null}

        {type !== undefined && (status === "closed" || status === "made_real") ? (
          <section id="result" aria-label="Result" data-testid="drop-result" className="flex scroll-mt-20 flex-col gap-3">
            <h2 className="font-serif text-title">{winner ? (status === "made_real" ? "It's real" : "The winner") : "No winner"}</h2>
            {winner ? (
              status === "made_real" ? (
                <EntryReal drop={drop} entry={winner} author={winner.author}
                  chain={(creditsQuery.data ?? []).map((c) => ({ entry: byId.get(c.entry_id) ?? winner, author: c.user, role: c.role, sharePct: Number(c.share_pct) }))} />
              ) : (
                <Link href={`/e/${winner.id}`} className="block h-56 overflow-hidden rounded-card shadow-art"><EntryPreview drop={drop} entry={winner} author={winner.author} /></Link>
              )
            ) : null}
            {winner && !concept ? <p data-testid="result-promised-by" className="text-caption text-ink-2">{promiseLine(drop.owner.handle)}</p> : null}
            {winner ? <div className="flex"><ClipButton entryId={winner.id} label="Winner clip" winner /></div> : null}
            {resultNote(drop.result, drop.result_note) ? <p data-testid="drop-result-note" className="text-body text-ink-2">{resultNote(drop.result, drop.result_note)}</p> : null}
            {status === "made_real" ? (
              <div data-testid={participant.data ? "celebration" : "made-real-note"} className="flex flex-col items-center gap-2 rounded-card bg-surface p-5 text-center shadow-[inset_0_0_0_1.5px_var(--line-2)]">
                <Stamp size={96} animate className="text-cream!" />
                <p className="font-serif text-title">{participant.data ? "You helped make this. It's real now." : "The fans made this. It's real now."}</p>
                <p className="animate-write font-hand text-hand text-cream">we did that</p>
                <p className="text-chip">{plural(drop.participants_count + room.devices, "fan")} shaped it</p>
                <p data-testid="made-real-claim" className="text-caption text-ink-2">{proofLine(drop.owner)}</p>
                {demoScenario(drop) ? <p data-testid="demo-scenario" className="rounded-field bg-sunken px-3 py-2 text-caption text-ink-2">{demoScenario(drop)}</p> : null}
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

        {type !== undefined && status === "finalists" ? (
          <section id="finalists" aria-label={inFinal ? "Final vote" : "Finalists"} className="flex scroll-mt-20 flex-col gap-3">
            <div className="flex items-end justify-between">
              <h2 className="font-serif text-title">{inFinal ? "The final" : "Finalists"}</h2>
              {inFinal ? <span className="text-caption text-ink-2"><span data-testid="final-total" className="nums font-semibold text-ink">{formatCount(finalN)}</span> final votes · split hidden until close</span> : null}
            </div>
            <ul className="flex flex-col gap-2">
              {shortlist.map((entry) => {
                const isMine = entry.author_id === userId;
                const picked = mine.final === entry.id;
                return (
                  <li key={entry.id} data-testid="finalist-row" data-entry-id={entry.id} className={clsx("flex min-h-16 items-center gap-3 rounded-field p-3", picked ? "bg-ink text-surface" : "bg-surface shadow-1")}>
                    <Link href={`/e/${entry.id}`} className="min-w-0 flex-1">
                      <span className="line-clamp-2 break-words font-serif text-quote">{entryText(drop.type, entry.payload)}</span>
                      <span className={clsx("block text-caption", picked ? "opacity-80" : "text-ink-2")}>@{entry.author.handle}{picked ? " · your final vote" : ""}</span>
                    </Link>
                    {inFinal ? (
                      isMine ? <span className="text-caption">Yours</span> : <VoteControl final pressed={picked} disabled={mine.final !== null && !picked} onClick={() => onVote(entry, "final")} />
                    ) : isOwner ? (
                      <Button size="sm" variant="secondary" data-testid="pick-winner"
                        onClick={() => setConfirm({ title: "Pick this winner?", body: `“${entryText(drop.type, entry.payload)}” by @${entry.author.handle} wins. The Drop closes and everyone in it is told.`, label: `Pick @${entry.author.handle}`, danger: false, action: { kind: "close", winnerEntryId: entry.id }, done: "Winner picked." })}>Pick</Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {type !== undefined && entriesN > 0 ? <DropBoard drop={drop} /> : null}

        <section id="entries" aria-label="Entries" className="flex scroll-mt-20 flex-col gap-3">
          <div className="flex items-end justify-between">
            <h2 className="flex items-baseline gap-2 font-serif text-title">Entries <span className="nums font-mono text-mono text-ink-2">{formatCount(tally?.entries_count ?? drop.entries_count)}</span></h2>
            <span className="text-caption text-ink-2">{plural(votesN, "vote")}</span>
          </div>
          {type === undefined ? null : <Segmented label="Sort entries" value={sort} onChange={setSort} options={[{ value: "top", label: "Top" }, { value: "new", label: "New" }, { value: "remixes", label: "Remixes" }]} />}
          {type === undefined ? (
            <EmptyState title="Coming in a later version" body="This kind of Drop can't show its entries yet, so they're hidden rather than voted on unseen." />
          ) : entriesQuery.isLoading ? <SkeletonRows rows={3} /> : entriesQuery.isError ? <ErrorState error={entriesQuery.error} onRetry={() => void entriesQuery.refetch()} /> : entries.length === 0 ? (
            <EmptyState title={sort === "remixes" ? "No remixes yet" : "No entries yet. Be the first."} body={canEnter ? "The first entry sets the bar for everyone after." : "Entries are closed for this Drop."} />
          ) : (
            <div data-testid="leaderboard" data-sort={sort} className="flex flex-col gap-2">
              {[rows.slice(0, podiumN), rows.slice(podiumN, allRows ? rows.length : Math.max(ROWS_FIRST, podiumN))].map((part, p) => part.length === 0 ? null : (
                <Fragment key={p}>
                {p === 1 && podiumN === 3 ? (
                  <h3 className="flex items-center gap-3 pt-2 text-micro uppercase text-ink-2"><span>Chasing the podium</span><span aria-hidden className="h-px flex-1 bg-line" /></h3>
                ) : null}
                <ol start={p === 0 ? 1 : podiumN + 1}
                  className={p === 0 ? "flex flex-col gap-2" : "divide-y divide-line overflow-hidden rounded-card bg-surface shadow-[inset_0_0_0_1px_var(--line)]"}>
                  {part.map((row, i) => {
                    const index = p === 0 ? i : podiumN + i;
                    const tier: Tier = p === 0 ? (index === 0 ? "lead" : "podium") : "rest";
                    const gap = sort !== "top" ? null
                      : row.leadOverNext !== null ? (row.leadOverNext > 0 ? `+${formatCount(row.leadOverNext)} ahead` : "level with #2")
                      : row.rank > 1 && row.rank <= 3 ? (row.gapToLeader > 0 ? `${formatCount(row.gapToLeader)} behind #1` : "level with #1") : null;
                    const entry = row.entry;
                    // Rows 4+ chase #3, with stakeLine's numbers (ties go to the earlier entry).
                    const third = podiumN === 3 ? rows[2].votes : null;
                    const chase = sort === "top" && tier === "rest" && third !== null ? (third - row.votes > 0 ? `${formatCount(third - row.votes)} to #3` : "level with #3") : null;
                    return (
                      <EntryRow key={entry.id} drop={drop} entry={entry} rank={sort === "top" ? row.rank : null} tier={tier} votes={row.votes}
                        bar={row.shareOfTop} gap={gap} chase={chase} lead={openVoting || inFinal ? "Leading" : "Most votes"}
                        voted={mine.open.includes(entry.id)} canVote={openVoting && votesLeft > 0 && !vote.isPending} isMine={row.isMine}
                        parentHandle={entry.parent_id ? byId.get(entry.parent_id)?.author.handle ?? null : null} onVote={onOpenVote} />
                    );
                  })}
                </ol>
                </Fragment>
              ))}
              {!allRows && rows.length > ROWS_FIRST ? (
                <Button variant="secondary" size="sm" data-testid="leaderboard-more" onClick={() => setAllRows(true)}>
                  Show more · {formatCount(rows.length - ROWS_FIRST)}
                </Button>
              ) : null}
            </div>
          )}
        </section>

      </div>

      <StickyBar side>
        {type === undefined ? (
          <p className="flex min-h-11 items-center justify-center text-center text-chip text-ink-2" data-testid="drop-closed-note">This kind of Drop isn&rsquo;t open in this version.</p>
        ) : isOwner ? (
          // Owners run their Drop from the Run panel: its next step is the page's only Volt.
          <Button variant="secondary" block data-testid="drop-run" onClick={() => toSection("run")}>Run your Drop</Button>
        ) : openVoting && !entriesLocked ? (
          <Button block disabled={!canEnter} onClick={onEnter} data-testid="drop-enter" title={`Credit: ${fillHandle(rules.credit, profile?.handle)}`}>
            {clarity.cta || `Take part · ${dropVerb(drop.type)}`}
          </Button>
        ) : openVoting ? (
          votesLeft > 0 ? <CtaButton status={clarity} onClick={toTopEntries} testId="drop-cta" />
            : <CtaButton status={{ ...clarity, ctaTone: "outline" }} label="Share yours" onClick={shareDrop} testId="drop-cta" />
        ) : inFinal && !mine.final ? (
          <CtaButton status={clarity} onClick={() => toSection("finalists")} testId="drop-cta" />
        ) : picking ? (
          <CtaButton status={clarity} onClick={() => toSection("finalists")} testId="drop-cta" />
        ) : over && winner ? (
          <CtaButton status={clarity} onClick={() => toSection("result")} testId="drop-cta" />
        ) : over || expired ? (
          <CtaButton status={clarity} onClick={toTopEntries} testId="drop-cta" />
        ) : (
          <p className="flex min-h-11 items-center justify-center text-center text-chip text-ink-2" data-testid="drop-closed-note">
            {expired ? "Closed · results soon" : inFinal ? "Your final vote is in. Results when the owner closes." : picking ? "Entries and votes are closed. The owner is picking." : drop.result_note ?? "This Drop is closed."}
          </p>
        )}
      </StickyBar>

      {sheetReady && typed && canEnter && rulesAccepted ? (
        <CreateSheet key={remixParent?.id ?? "new"} drop={{ ...drop, ...typed.drop, owner: drop.owner }} type={typed.type} parent={remixParent} others={allEntries}
          termsAccepted onClose={closeCreate} onPosted={setPosted} />
      ) : null}
      {posted ? (
        <YoureIn entryId={posted.id} held={posted.status !== "published"} reviewBy={qualityBar(drop.config) === "curated" ? drop.owner.handle : null} stake={stakeOf(posted.id)?.line ?? null} when={stakeWhen} votesLeft={votesLeft}
          onVote={() => { setPosted(null); toTopEntries(); }} onClose={() => setPosted(null)} reminder={<RemindMe drop={drop} />} />
      ) : null}
      {(sheetReady && typed && canEnter && !rulesAccepted) || rulesOpen ? (
        <RulesScreen drop={drop} typeLabel={type?.label ?? "Drop"} verb={type?.verb} termsContext={termsContext} viewerHandle={isOwner ? "winner" : profile?.handle}
          demo={isDemoConcept(drop)} accepted={rulesAccepted}
          mode={sheetReady && canEnter && !rulesAccepted ? "accept" : "read"} onAccept={onAcceptRules}
          onClose={() => { setRulesOpen(false); if (sheetReady && canEnter && !rulesAccepted) closeCreate(); }} />
      ) : null}
      {makingReal ? <MadeRealSheet dropId={dropId} type={drop.type} onClose={() => setMakingReal(false)} /> : null}
      {confirm ? (
        <ConfirmDialog title={confirm.title} body={confirm.body} confirmLabel={confirm.label} danger={confirm.danger} loading={owner.isPending}
          onConfirm={() => ownerDo(confirm)} onCancel={() => setConfirm(null)} testId="owner-confirm" />
      ) : null}
    </article>
  );
}
