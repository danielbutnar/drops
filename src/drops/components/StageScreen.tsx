"use client";

import clsx from "clsx";
import { Droplet, FlaskConical, Maximize, Minimize } from "lucide-react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import qrcode from "qrcode-generator";
import { Fragment, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { unlockAudio } from "@/clip/audioUnlock";
import { CLIP_SPACE_EVENT } from "@/clip/ClipPlayer";
import { artOwnerSlug } from "@/clip/engine/look";
import { clipAudio, creditLines, isDemoConcept } from "@/clip/engine/plan";
import { formatCount } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, ErrorState, ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { MadeRealSheet } from "@/drops/components/DropScreen";
import { T, useFitColumn } from "@/drops/components/stage/scale";
import { HeroArt, RevealBackdrop, StageBoard, isVisualType, stagePayload, useTyped, type BoardRow, type Typed } from "@/drops/components/stage/visual";
import { entryText } from "@/drops/registry";
import { useClipSource } from "@/lib/api/clip";
import { useDrop, useOwnerAction } from "@/lib/api/drops";
import { useSession } from "@/lib/auth/session";
import { SITE_URL } from "@/lib/env";
import { useDropState } from "@/lib/realtime/useDropState";
import { useDropTally, type TallyMode } from "@/lib/realtime/useDropTally";
import type { DropState } from "@/lib/types";
import { resultNote } from "@/lib/resultNote";

const clipSkeleton = () => <div aria-hidden className="aspect-[9/16] h-full animate-skeleton rounded-card bg-sunken" />;
const StageClip = dynamic(() => import("@/clip/StageClip"), { ssr: false, loading: clipSkeleton });

const noopSubscribe = () => () => {};

/**
 * The origin phones should open: wherever the stage itself is open, except on a laptop's
 * localhost (phones cannot reach it), where NEXT_PUBLIC_SITE_URL is used when set.
 */
function clientOrigin(): string {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
  return local && SITE_URL !== "" ? SITE_URL : window.location.origin;
}
function useOrigin(): string {
  return useSyncExternalStore(noopSubscribe, clientOrigin, () => "");
}

/** The Drop's short join code (/j/<code>, UX audit #11); the long /live URL stands in until it loads. */
function useJoinCode(dropId: string): string | null {
  const query = useQuery({
    queryKey: ["drop-join-code", dropId],
    staleTime: Infinity,
    retry: 3,
    queryFn: async (): Promise<string> => {
      const response = await fetch(`/api/drops/${dropId}/join-code`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("join_code_unavailable");
      return ((await response.json()) as { code: string }).code;
    },
  });
  return query.data ?? null;
}

/** Where phones join: the short /j/<code> link, or the /live URL while the code loads. */
type Join = { url: string; host: string; code: string | null };

/** A QR code as one SVG path; globals.css keeps `stage-qr` black on white for every phone. */
function QrCode({ value, label }: { value: string; label: string }) {
  const { path, size } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < count; r += 1) for (let c = 0; c < count; c += 1) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { path: d, size: count + 8 };
  }, [value]);
  return (
    <svg data-testid="stage-qr" data-url={value} role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="h-full w-full rounded-card bg-surface shadow-art">
      <path d={path} fill="var(--ink)" />
    </svg>
  );
}

/**
 * The made-real sentence fits in about three lines on the projector. A longer one shows its first
 * sentence, and if that is still long, its first clause (up to a colon or dash). Whole words and
 * clauses only, never an ellipsis; the full text is on the entry page.
 */
export function firstSentenceIfLong(text: string, max = 110): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  const first = t.match(/^.+?[.!?]["”»’)]*(?=\s|$)/)?.[0] ?? t;
  if (first.length <= max) return first;
  const clause = first.match(/^(.{30,}?)\s*(?::|\s[—–-]\s)/)?.[1];
  return clause && clause.length <= max ? `${clause.replace(/[,;]$/, "")}.` : first;
}

/** A count whose changed digits roll in (animate-tick), keyed per position. */
function RollingNumber({ value, className, testId }: { value: number; className?: string; testId?: string }) {
  const text = formatCount(value);
  return (
    <span data-testid={testId} data-value={value} aria-label={text} className={clsx("inline-flex", className)}>
      {[...text].map((ch, i) => (
        <span key={`${text.length - i}:${ch}`} aria-hidden className="inline-block animate-tick">{ch}</span>
      ))}
    </span>
  );
}

/** Full screen (desktop audit #8): the projector laptop shows no browser chrome. */
function subscribeFullscreen(onChange: () => void) {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
}
function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  else void document.documentElement.requestFullscreen?.().catch(() => {});
}

/** True after `ms` without a mouse move, touch or key: the cursor and the owner's buttons fade. */
function useIdle(ms: number): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let id = window.setTimeout(() => setIdle(true), ms);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(id);
      id = window.setTimeout(() => setIdle(true), ms);
    };
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    for (const e of events) window.addEventListener(e, wake);
    return () => {
      window.clearTimeout(id);
      for (const e of events) window.removeEventListener(e, wake);
    };
  }, [ms]);
  return idle;
}

/** "Press F for full screen", once per browser, for a few seconds. */
function useFullscreenHint(): boolean {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem("drops.stage.fhint") === "1";
      localStorage.setItem("drops.stage.fhint", "1");
    } catch {}
    if (seen || document.fullscreenElement) return;
    const on = window.setTimeout(() => setShow(true), 600);
    const off = window.setTimeout(() => setShow(false), 6600);
    return () => {
      window.clearTimeout(on);
      window.clearTimeout(off);
    };
  }, []);
  return show;
}

/** Owner buttons at stage size (the shared Button tops out at 22 px). */
const STAGE_BUTTON = "h-16! px-8! text-[28px]!";

const WALL = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5", "bg-chart-6", "bg-chart-7", "bg-chart-8"];
function wallColor(handle: string): string {
  let h = 0;
  for (const ch of handle) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return WALL[h % WALL.length];
}

function StageChip({ children, testId, source, mode, quiet }: { children: React.ReactNode; testId?: string; source?: string; mode?: string; quiet?: boolean }) {
  return (
    <span data-testid={testId} data-source={source} data-mode={mode}
      className={clsx("inline-flex h-14 items-center gap-3 rounded-pill px-6 text-[28px] font-semibold", quiet ? "bg-sunken text-ink-2" : "bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--line)]")}>
      {children}
    </span>
  );
}

/** The Drop's state in plain words (UX audit #18): never "Live" or "Polling" for the connection. */
function phaseLabel(status: string, inFinal: boolean, demoConcept: boolean): string {
  if (status === "live") return "Voting open";
  if (status === "finalists") return inFinal ? "Final vote" : "Finalists";
  if (status === "made_real" && !demoConcept) return "Made real";
  if (status === "closed" || status === "made_real") return "Results";
  return "Not open yet";
}

function Indicators({ state, mode, fresh, label, demoConcept }: { state: DropState; mode: TallyMode; fresh: boolean; label: string; demoConcept: boolean }) {
  return (
    <div className="flex shrink-0 items-center justify-end gap-3">
      {demoConcept ? <StageChip testId="demo-concept" quiet>Demo concept</StageChip> : null}
      {state.is_live_real ? (
        <StageChip testId="source-badge" source="live"><span aria-hidden className="size-3.5 rounded-pill bg-ink-2" />Real people</StageChip>
      ) : (
        <StageChip testId="source-badge" source="demo" quiet><FlaskConical size={28} strokeWidth={1.75} aria-hidden />Demo data</StageChip>
      )}
      {/* The connection is a small dot (realtime or polling, both fine); words only when the data is stale. */}
      <StageChip testId="stage-status">
        <span data-testid="live-indicator" data-mode={mode} role="img" aria-label={fresh ? "Connected" : "Reconnecting"}
          className={clsx("size-3.5 shrink-0 rounded-pill", fresh ? "bg-ok" : "animate-live bg-warn")} />
        {fresh ? label : "Reconnecting…"}
      </StageChip>
    </div>
  );
}

/**
 * /stage/[id]: the projector view, a festival screen at night. Left, the art panel with the QR
 * to /live; right, the Drop, the live total (participants, entries, remixes beside it) and the
 * joined wall. The final shows the shortlist with the split hidden. Closing turns the screen
 * into the reveal: the winner clip (with sound after a tap; at once after the owner's "Make it
 * real" tap on this laptop), the winning words, the credit roll, and, when made real, the Volt
 * stamp slam, "we did that" and "N phones got it". Real artists' Drops are a demo concept: no
 * made-real claim, ever.
 */
export function StageScreen({ dropId }: { dropId: string }) {
  const { profile } = useSession();
  const origin = useOrigin();
  const { toastError } = useToast();
  const { state, notFound, isLoading, failed, fresh, refetch } = useDropState(dropId, { intervalMs: 1000, origin: true });
  const { tally, mode } = useDropTally(dropId, { enabled: state !== null });
  const owner = useOwnerAction(dropId);
  const drop = useDrop(dropId);
  const joinCode = useJoinCode(dropId);
  // The Drop typed by its registry entry: visual types (a cover, a call, a poster, a design, a
  // garment) get the picture stage; `line` and anything this build can't type keep the text stage.
  const typed = useTyped(drop.data);
  const [makingReal, setMakingReal] = useState(false);
  // Start final and Close can't be undone: on the projector a tap only asks; the second tap acts (UX audit #2).
  const [confirming, setConfirming] = useState<"start_final" | "close" | null>(null);
  useEffect(() => {
    if (!confirming) return;
    const id = window.setTimeout(() => setConfirming(null), 12_000);
    return () => window.clearTimeout(id);
  }, [confirming]);

  // Warm the winner clip while the room votes: its code and the Drop's track (the largest
  // download) load in the background, so the reveal after Close starts at once.
  const track = clipAudio(drop.data?.config as Record<string, unknown> | undefined);
  const trackPath = track?.path ?? null;
  useEffect(() => {
    const id = window.setTimeout(() => {
      void import("@/clip/StageClip");
      if (trackPath) void import("@/clip/track").then(({ loadTrack }) => loadTrack(trackPath));
    }, 2500);
    return () => window.clearTimeout(id);
  }, [trackPath]);

  // The owner can put the track under the room while it votes; the reveal clip takes over at Close.
  const [music, setMusic] = useState<"off" | "loading" | "on">("off");
  const revealingNow = state?.status === "closed" || state?.status === "made_real";
  useEffect(() => {
    if (!revealingNow) return;
    void import("@/clip/stageMusic").then(({ stopStageMusic }) => stopStageMusic());
    const id = window.setTimeout(() => setMusic("off"), 0);
    return () => window.clearTimeout(id);
  }, [revealingNow]);
  useEffect(() => () => void import("@/clip/stageMusic").then(({ stopStageMusic }) => stopStageMusic()), []);
  const isOwnerNow = !!profile && !!state?.owner && profile.handle === state.owner.handle;
  const toggleMusic = () => {
    unlockAudio();
    if (music !== "off") {
      setMusic("off");
      void import("@/clip/stageMusic").then(({ stopStageMusic }) => stopStageMusic());
      return;
    }
    if (!track) return;
    setMusic("loading");
    void import("@/clip/stageMusic")
      .then(({ playStageMusic }) => playStageMusic({ path: track.path, startS: track.startS, bpm: track.bpm }))
      .then((ok) => setMusic((now) => (now === "loading" ? (ok ? "on" : "off") : now)), () => setMusic("off"));
  };

  // Presenting: F toggles full screen; Space turns the sound on or off (the track in the room,
  // the winner clip at the reveal). Typing in a field or a sheet keeps its keys.
  const fullscreen = useSyncExternalStore(subscribeFullscreen, () => !!document.fullscreenElement, () => false);
  const idle = useIdle(3000);
  const hint = useFullscreenHint();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='dialog']")) return;
      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === " ") {
        e.preventDefault();
        if (revealingNow) window.dispatchEvent(new Event(CLIP_SPACE_EVENT));
        else if (isOwnerNow && track) toggleMusic();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Remixes and the demo-concept mark come from the Drop row; it changes slowly.
  const refetchDrop = drop.refetch;
  useEffect(() => {
    const id = window.setInterval(() => void refetchDrop(), 10_000);
    return () => window.clearInterval(id);
  }, [refetchDrop]);

  if (isLoading) return <ScreenSkeleton />;
  if (failed) return <div className="mx-auto max-w-app px-gutter py-6"><ErrorState message="Couldn't reach the Drop. Check the connection." onRetry={() => void refetch()} /></div>;
  if (notFound || !state) return <div className="mx-auto max-w-app px-gutter py-6"><EmptyState title="This Drop isn't here" body="Check the link to the stage view." /></div>;

  // The polled state carries the room's device votes (the realtime tally only sees account
  // votes): its numbers are the truth. A newer tally only moves the status forward sooner.
  const live = tally && tally.version > state.version ? { ...state, status: tally.status, phase: tally.phase } : state;
  const status = live.status;
  const inFinal = status === "finalists" && live.phase === "final";
  const total = inFinal ? live.final_votes_count : live.votes_count;
  const isOwner = !!profile && !!state.owner && profile.handle === state.owner.handle;
  const demoConcept = drop.data ? isDemoConcept(drop.data) : false;
  const remixes = drop.data?.remixes_count ?? null;
  const join: Join = {
    url: origin ? (joinCode ? `${origin}/j/${joinCode}` : `${origin}/live/${dropId}`) : "",
    host: origin.replace(/^https?:\/\//, ""),
    code: joinCode,
  };
  const revealing = status === "closed" || status === "made_real";
  // The race: the top 3 of the state's ballot (account + room votes), refreshed with every poll.
  const race: RaceRow[] = (state.entries ?? [])
    .map((e) => ({ id: e.id, text: entryText(state.type, e.payload), handle: e.author_handle, votes: e.votes_count, payload: e.payload }))
    .sort((a, b) => b.votes - a.votes)
    .slice(0, 3);
  // Every owner tap also unlocks audio, so the winner clip that follows Close plays with sound.
  // No success toast: the screen itself changes, and a small pill would be noise on a projector.
  const act = (action: Parameters<typeof owner.mutate>[0]) => {
    unlockAudio();
    owner.mutate(action, { onSuccess: () => void refetch(), onError: toastError });
  };

  const canStartFinal = status === "live" && state.decision === "live_final";
  const canClose = status === "live" || inFinal;
  const canMakeReal = status === "closed" && !!state.winner && !demoConcept;
  const visual: Typed | null = typed && typed.type.key === state.type && isVisualType(state.type) ? typed : null;
  const winnerArt = visual && revealing && state.winner ? stagePayload(visual, state.winner.payload) : null;

  return (
    <div data-testid="stage-page" data-status={status} data-phase={live.phase} data-type={state.type} data-owner={artOwnerSlug(state.owner?.handle)} data-idle={idle}
      className={clsx("relative flex h-dvh min-h-[600px] flex-col gap-[3vh] overflow-hidden bg-paper p-[4vh] text-ink", idle && "cursor-none")}>
      {visual && winnerArt ? <RevealBackdrop typed={visual} payload={winnerArt} /> : null}
      <header className="relative flex items-center justify-between gap-6">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <Droplet aria-hidden className="size-12 shrink-0 fill-current" strokeWidth={1.5} />
          <span className="font-serif text-[56px] leading-none">Drops</span>
          {state.owner ? <span className={clsx(T.body, "shrink-0 text-ink-2")}>{state.owner.display_name} asks</span> : null}
        </div>
        <Indicators state={state} mode={mode} fresh={fresh} label={phaseLabel(status, inFinal, demoConcept)} demoConcept={demoConcept} />
        <button type="button" data-testid="stage-fullscreen" onClick={toggleFullscreen} aria-pressed={fullscreen}
          aria-label={fullscreen ? "Exit full screen (F)" : "Full screen (F)"} title={fullscreen ? "Exit full screen (F)" : "Full screen (F)"}
          className={clsx("flex size-14 shrink-0 items-center justify-center rounded-pill bg-surface text-ink-2 transition-opacity duration-500 hover:text-ink", idle && "opacity-0")}>
          {fullscreen ? <Minimize size={28} strokeWidth={1.75} aria-hidden /> : <Maximize size={28} strokeWidth={1.75} aria-hidden />}
        </button>
      </header>
      {hint && !fullscreen ? (
        // In the page's bottom padding, small and left: nothing else lives there, so it never covers the title or the controls.
        <p data-testid="stage-fullscreen-hint" role="status" className="pointer-events-none absolute bottom-[max(2px,calc(2vh-9px))] left-[4vh] text-[16px] leading-[18px] text-ink-2">
          Press <kbd className="font-mono">F</kbd> for full screen
        </p>
      ) : null}

      {revealing ? (
        <Reveal state={state} status={status} dropId={dropId} join={join} demoConcept={demoConcept} visual={visual && winnerArt ? { typed: visual, payload: winnerArt } : null} />
      ) : (
        <Lobby state={state} live={live} status={status} inFinal={inFinal} total={total} remixes={remixes} join={join} race={race} visual={visual}
          track={track ? `${track.title}${track.artist ? ` · ${track.artist}` : ""}` : null} />
      )}

      {isOwner ? (
        confirming ? (
          <div data-testid="stage-confirm-bar" role="alertdialog" aria-labelledby="stage-confirm-text" className="relative flex flex-wrap items-center justify-end gap-4 rounded-card bg-surface py-3 pl-7 pr-3 shadow-art">
            <p id="stage-confirm-text" className={clsx(T.body, "min-w-0 flex-1")}>
              {confirming === "start_final"
                ? "Start the final? Entries lock and every phone gets the finalists, one vote each. This can't be undone."
                : `Close ${inFinal ? "the final" : "the vote"} now? ${formatCount(total)} ${total === 1 ? "vote" : "votes"}. ${live.voters_count != null ? `${formatCount(live.voters_count)} ${live.voters_count === 1 ? "person" : "people"} voted. ` : ""}The winner goes on screen and to every phone. This can't be undone.`}
            </p>
            <Button className={STAGE_BUTTON} variant="secondary" data-testid="stage-confirm-cancel" onClick={() => setConfirming(null)}>Cancel</Button>
            <Button className={STAGE_BUTTON} autoFocus loading={owner.isPending} data-testid="stage-confirm"
              onClick={() => { const kind = confirming; setConfirming(null); act({ kind }); }}>
              {confirming === "close" ? "Yes, close" : "Yes, start"}
            </Button>
          </div>
        ) : (
        <div data-testid="owner-controls" className={clsx("relative flex flex-wrap justify-end gap-3 transition-opacity duration-500", idle && "opacity-0")}>
          {track && !revealing ? (
            <Button className={STAGE_BUTTON} variant="secondary" loading={music === "loading"} aria-pressed={music === "on"} data-testid="stage-music" onClick={toggleMusic}>
              {music === "on" ? "Stop the track" : "Play the track"}
            </Button>
          ) : null}
          {canStartFinal ? (
            <Button className={STAGE_BUTTON} loading={owner.isPending} data-testid="final-start" onClick={() => { unlockAudio(); setConfirming("start_final"); }}>Start final</Button>
          ) : null}
          {canClose ? (
            <Button className={STAGE_BUTTON} variant={canStartFinal ? "secondary" : "primary"} loading={owner.isPending} data-testid="drop-close" onClick={() => { unlockAudio(); setConfirming("close"); }}>Close</Button>
          ) : null}
          {canMakeReal ? (
            // The tap also unlocks audio on this laptop, so the winner clip can play with sound.
            <Button className={STAGE_BUTTON} data-testid="drop-made-real" onClick={() => { unlockAudio(); setMakingReal(true); }}>Make it real</Button>
          ) : null}
        </div>
        )
      ) : null}
      {makingReal ? (
        <MadeRealSheet dropId={dropId} type={state.type} onClose={() => { setMakingReal(false); void refetch(); }}
          defaultUrl={origin && state.winner ? `${origin}/e/${state.winner.id}` : ""} />
      ) : null}
    </div>
  );
}

/** Open or in the final: the QR to join, the live total, the room, and the shortlist or the wall. */
type RaceRow = { id: string; text: string; handle: string; votes: number; payload: Record<string, unknown> };

type LobbyProps = {
  state: DropState; live: { voters_count?: number; entries_count: number; phase: string }; status: string; inFinal: boolean; total: number; remixes: number | null; join: Join; race: RaceRow[]; track: string | null;
  /** Set for the visual types: the entries are pictures (VisualLobby). */
  visual: Typed | null;
};

function Lobby(props: LobbyProps) {
  return props.visual ? <VisualLobby {...props} typed={props.visual} /> : <TextLobby {...props} />;
}

function TextLobby({ state, live, status, inFinal, total, remixes, join, race, track }: LobbyProps) {
  // The finalists show once their rows have arrived (the status can land a moment before them);
  // until then, and while the room votes, the live race (top 3) holds the space.
  const finalists = status === "finalists" && state.shortlist_entries.length > 0;
  const showRace = !finalists && race.length > 0 && race[0].votes > 0;
  const nowColumn = useFitColumn(`${state.title}|${status}|${live.phase}|${state.shortlist_entries.map((e) => e.id).join(",")}|${remixes !== null}|${formatCount(total).length}|${showRace ? race.map((r) => r.id).join(",") : ""}|${track ?? ""}`);
  return (
    <main className="grid min-h-0 flex-1 grid-cols-[minmax(0,44fr)_minmax(0,56fr)] gap-[4vh]">
      <JoinPanel join={join} />

      <section ref={nowColumn} aria-label="Now" className="flex min-h-0 flex-col gap-[2vh] overflow-hidden [&>*]:shrink-0">
        <h1 data-testid="drop-title" className={clsx(T.display, "font-serif [text-wrap:balance]")}>{state.title}</h1>
        {/* The Drop's official track, credited under the ask (wraps, never cut). */}
        {track ? <p data-testid="stage-track" className={clsx(T.body, "-mt-[1vh] text-ink-2")}>&#9834; {track}</p> : null}
        <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
          <span key={total} data-testid="stage-total" className={clsx(T.total, "nums animate-tick font-serif")}>{formatCount(total)}</span>
          <span className="flex flex-col gap-2 pb-[0.6vh]">
            <span className={clsx(T.title, "font-serif")}>{inFinal ? "final votes" : total === 1 ? "vote" : "votes"}</span>
            {inFinal ? <span className={clsx(T.body, "text-ink-2")}>The split stays hidden until close</span> : null}
          </span>
        </div>
        <dl data-testid="stage-stats" className={clsx(T.body, "flex flex-wrap gap-x-10 gap-y-2")}>
          {live.voters_count != null ? <Stat label={live.voters_count === 1 ? "voter" : "voters"} value={live.voters_count} testId="stage-voters-now" /> : null}
          <Stat label={live.entries_count === 1 ? "entry" : "entries"} value={live.entries_count} testId="stage-entries" />
          {remixes !== null ? <Stat label={remixes === 1 ? "remix" : "remixes"} value={remixes} testId="stage-remixes" /> : null}
        </dl>

        {finalists ? (
          <div className="flex min-h-0 flex-col gap-[1.2vh]">
            <h2 className={clsx(T.title, "font-serif")}>{inFinal ? "The final: one vote each" : "Finalists"}</h2>
            {/* Whole lines, never cut: the rows wrap and the column's fit scale (--fit) shrinks them to fit 720p. */}
            <ol data-testid="stage-shortlist" className="flex flex-col gap-[1vh]">
              {state.shortlist_entries.map((entry, i) => (
                <li key={entry.id} className="flex animate-rise items-baseline gap-4 rounded-field bg-surface px-5 py-[1vh] shadow-1" style={{ animationDelay: `${i * 90}ms` }}>
                  <span className="nums shrink-0 font-mono text-[28px] text-ink-3">{String(i + 1).padStart(2, "0")}</span>
                  <span className={clsx(T.race, "min-w-0 flex-1 font-serif [overflow-wrap:anywhere] [text-wrap:balance]")}>
                    {entryText(state.type, entry.payload)} <span className="whitespace-nowrap font-sans text-[28px] font-normal normal-case leading-none text-ink-2">@{entry.author_handle}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ) : showRace ? (
          // The room count is in the stats above; the race takes the wall's place.
          <Race rows={race} />
        ) : (
          <JoinedWall joined={state.joined} />
        )}
      </section>
    </main>
  );
}

/** The QR to /j/<code> (or /live), the short link under it, "No app. No sign-up." */
function JoinPanel({ join }: { join: Join }) {
  // The QR takes whatever height is left (about 36vh at 720p, 46vh at 1080p); nothing else shrinks.
  return (
    <section aria-label="Join" className="art flex min-h-0 flex-col items-center justify-center gap-[2.4vh] overflow-hidden rounded-card p-[3vh]">
      <p className={clsx(T.title, "shrink-0 rounded-pill bg-art-chip px-7 py-[1vh] font-serif")}>Scan to vote</p>
      <div className="aspect-square min-h-0 max-h-[46vh] max-w-full flex-1">
        {join.url ? <QrCode value={join.url} label={`QR code to vote: ${join.url}`} /> : <div className="h-full w-full animate-skeleton rounded-card bg-sunken" />}
      </div>
      <div className="flex max-w-full shrink-0 flex-col items-center gap-[0.6vh] rounded-field bg-art-chip px-6 py-[1.2vh] text-center">
        {join.code ? (
          <p data-testid="stage-url" data-url={join.url} className="text-[max(28px,3.3vh)] font-semibold leading-tight [overflow-wrap:anywhere]">
            {/* On a narrow panel (4:3) the address breaks after a dot or colon, never inside a word. */}
            {join.host.split(/(?<=[.:])/).map((part, i) => <Fragment key={i}>{part}<wbr /></Fragment>)}/j/<span data-testid="stage-code" className="font-mono text-action">{join.code}</span>
          </p>
        ) : (
          <p data-testid="stage-url" data-url={join.url} className="font-mono text-[28px] leading-tight [overflow-wrap:anywhere]">{join.url.replace(/^https?:\/\//, "")}</p>
        )}
        <p className={clsx(T.body, "text-ink-2")}>No app. No sign-up.</p>
      </div>
    </section>
  );
}

/**
 * The lobby for the visual types: a narrower QR panel, the ask and the live numbers on one band,
 * and the entries as pictures (the race, the final, or the first entries before any vote).
 */
function VisualLobby({ state, live, status, inFinal, total, remixes, join, race, track, typed }: LobbyProps & { typed: Typed }) {
  const finalists = status === "finalists" && state.shortlist_entries.length > 0;
  const hasVotes = race.length > 0 && race[0].votes > 0;
  const rows: BoardRow[] = finalists
    ? state.shortlist_entries.map((e) => ({ id: e.id, payload: stagePayload(typed, e.payload), text: entryText(state.type, e.payload), handle: e.author_handle, votes: null }))
    : race.map((r) => ({ id: r.id, payload: stagePayload(typed, r.payload), text: r.text, handle: r.handle, votes: hasVotes ? r.votes : null }));
  const board = finalists ? "final" : hasVotes ? "race" : rows.length > 0 ? "entries" : "wall";
  const nowColumn = useFitColumn(`${state.title}|${status}|${live.phase}|${board}|${rows.map((r) => r.id).join(",")}|${remixes !== null}|${formatCount(total).length}|${track ?? ""}`);
  return (
    <main className="relative grid min-h-0 flex-1 grid-cols-[minmax(0,32fr)_minmax(0,68fr)] gap-[4vh]">
      <JoinPanel join={join} />

      <section ref={nowColumn} aria-label="Now" className="flex min-h-0 flex-col gap-[2vh] overflow-hidden [&>*]:shrink-0">
        <h1 data-testid="drop-title" className={clsx(T.display, "font-serif [text-wrap:balance]")}>{state.title}</h1>
        {track ? <p data-testid="stage-track" className={clsx(T.body, "-mt-[1vh] text-ink-2")}>&#9834; {track}</p> : null}
        <div className="flex flex-wrap items-baseline gap-x-10 gap-y-[1vh]">
          <span className="flex items-baseline gap-4">
            <span key={total} data-testid="stage-total" className="nums animate-tick font-serif text-[length:calc(clamp(88px,12.6vh,136px)*var(--fit,1))] leading-[0.8]">{formatCount(total)}</span>
            <span className={clsx(T.title, "font-serif")}>{inFinal ? "final votes" : total === 1 ? "vote" : "votes"}</span>
          </span>
          <dl data-testid="stage-stats" className={clsx(T.body, "flex flex-wrap gap-x-10 gap-y-2")}>
            {live.voters_count != null ? <Stat label={live.voters_count === 1 ? "voter" : "voters"} value={live.voters_count} testId="stage-voters-now" /> : null}
            <Stat label={live.entries_count === 1 ? "entry" : "entries"} value={live.entries_count} testId="stage-entries" />
            {remixes ? <Stat label={remixes === 1 ? "remix" : "remixes"} value={remixes} testId="stage-remixes" /> : null}
          </dl>
        </div>
        {board === "final" ? (
          <StageBoard typed={typed} rows={rows} heading={inFinal ? "The final: one vote each" : "Finalists"} showVotes={false} testId="stage-shortlist" rowTestId="stage-shortlist-row" />
        ) : board === "race" ? (
          <StageBoard typed={typed} rows={rows} heading="Leading now" showVotes testId="stage-race" rowTestId="stage-race-row" />
        ) : board === "entries" ? (
          <StageBoard typed={typed} rows={rows} heading="In the running" showVotes={false} testId="stage-entries-board" rowTestId="stage-entry-card" />
        ) : (
          <JoinedWall joined={state.joined} />
        )}
      </section>
    </main>
  );
}

function Stat({ value, label, testId }: { value: number; label: string; testId: string }) {
  return (
    <div className="flex items-baseline gap-3">
      <dd key={value} data-testid={testId} className="nums animate-tick font-serif text-[length:max(28px,calc(max(44px,5.6vh)*var(--fit,1)))] leading-none">{formatCount(value)}</dd>
      <dt className="text-ink-2">{label}</dt>
    </div>
  );
}

/** While the room votes: the top 3, live, with bars against the leader (desktop audit #25). */
function Race({ rows }: { rows: RaceRow[] }) {
  const lead = Math.max(1, rows[0]?.votes ?? 1);
  return (
    <div data-testid="stage-race" className="flex flex-col gap-[1vh]">
      <h2 className={clsx(T.micro, "font-semibold uppercase tracking-[0.08em] text-ink-2")}>Leading now</h2>
      <ol className="flex flex-col gap-[1.2vh]">
        {rows.map((row, i) => (
          <li key={row.id} data-testid="stage-race-row" data-entry={row.id} data-votes={row.votes} className="flex flex-col gap-[0.8vh] rounded-field bg-surface px-5 py-[1vh] shadow-1">
            <div className="flex items-baseline gap-4">
              <span className="nums shrink-0 font-mono text-[28px] text-ink-3">{i + 1}</span>
              <span className={clsx(T.race, "min-w-0 flex-1 font-serif [overflow-wrap:anywhere] [text-wrap:balance]")}>
                {row.text} <span className="whitespace-nowrap font-sans text-[28px] font-normal normal-case leading-none text-ink-2">@{row.handle}</span>
              </span>
              <span key={row.votes} className={clsx(T.race, "nums shrink-0 animate-tick font-serif")}>{formatCount(row.votes)}</span>
            </div>
            <div className="h-2 rounded-pill bg-sunken">
              <div className={clsx("h-full rounded-pill transition-[width] duration-700 ease-drop", i === 0 ? "bg-ink" : "bg-ink-3")} style={{ width: `${Math.round((row.votes / lead) * 100)}%` }} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function JoinedWall({ joined }: { joined: string[] }) {
  return (
    <div data-testid="stage-joined" aria-label="Joined" className="mt-auto flex min-h-0 flex-col gap-[1.6vh]">
      <p className={clsx(T.body, "text-ink-2")}>
        {joined.length === 0 ? "The first phone to scan shows up here." : <>Just joined: <span className="font-semibold text-ink">@{joined[0]}</span></>}
      </p>
      <ul className="flex max-h-[26vh] flex-wrap gap-3 overflow-hidden">
        {joined.slice(0, 40).map((handle) => (
          <li key={handle} title={`@${handle}`} className={clsx("flex size-14 animate-rise items-center justify-center rounded-pill font-serif text-[28px] text-paper", wallColor(handle))}>
            {handle.slice(0, 1).toLocaleUpperCase("ro-RO")}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Closed or made real: the winner clip, the words, the credits, and the stamp when it is real. */
function Reveal({ state, status, dropId, join, demoConcept, visual }: {
  state: DropState; status: "closed" | "made_real"; dropId: string; join: Join; demoConcept: boolean;
  /** A visual winner: its art full-bleed (the backdrop is drawn by StageScreen) instead of the clip. */
  visual: { typed: Typed; payload: Record<string, unknown> } | null;
}) {
  const winner = state.winner;
  const { source } = useClipSource(winner?.id ?? null);
  const madeReal = status === "made_real" && !demoConcept;
  // The stamp is the one big moment: the clip waits for it to land, then plays.
  const [clipFor, setClipFor] = useState<string | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => setClipFor(status), madeReal ? 1400 : 0);
    return () => window.clearTimeout(id);
  }, [status, madeReal]);

  // A visual winner gets its moment as art first, then the winner clip (the app's 9:16 render on
  // the Drops beat: the one the made-real proof calls the anthem clip) takes the left and plays,
  // with sound when the owner's Close or Make it real tap unlocked audio. A design keeps its 3D.
  const clipType = !!visual && visual.typed.type.key !== "design";
  const [heroDone, setHeroDone] = useState<string | null>(null);
  useEffect(() => {
    if (!clipType) return;
    const id = window.setTimeout(() => setHeroDone(status), 6000);
    return () => window.clearTimeout(id);
  }, [status, clipType]);
  const clipPlaying = clipType && heroDone === status;

  const credits = source ? creditLines(source) : winner ? [`by @${winner.author_handle}`] : [];
  const voters = state.voters_count ?? 0;
  const votedBy = voters === 1 ? "person" : "people";
  // At the climax the projector never shows a small or zero phone count: under 3 phones the
  // big number is the room's vote; from 3 up it is the phones the moment reached.
  const phones = madeReal && state.got_it >= 3;
  if (voters > 0 && !(madeReal && !phones)) credits.push(`voted by ${formatCount(voters)} ${votedBy}`);
  const realText = firstSentenceIfLong(state.made_real?.text ?? "");
  const note = resultNote(state.result, state.result_note);
  const column = useFitColumn(`${winner?.id}:${status}:${credits.join("|")}:${realText}:${phones}:${note}:${!!visual}`, 0.5);
  const title = winner ? (madeReal ? "Made by the fans" : demoConcept ? "The fans picked" : "The winner") : "Closed";
  const why = visual && winner && state.type === "choice" ? String(visual.payload.why ?? "").trim() : "";

  if (visual && winner) {
    // The winner full-bleed: its art as big as the screen allows on the left (blown up and
    // blurred behind everything), the words and the credit on the right, the QR under them.
    return (
      <main className="relative grid min-h-0 flex-1 grid-cols-[minmax(0,55fr)_minmax(0,45fr)] gap-[5vh]">
        <section aria-label="The winner" className="flex min-h-0 items-center justify-center [container-type:size]">
          {clipPlaying ? (
            <div data-testid="stage-winner-clip" className="relative h-full max-h-full animate-rise" style={{ aspectRatio: "9 / 16", maxWidth: "100cqw" }}>
              {/* The clip carries its own MADE REAL once it is real. */}
              <StageClip winnerId={winner.id} dropId={dropId} status={status}
                counts={{ participants_count: state.participants_count, votes_count: state.votes_count + state.final_votes_count }} />
            </div>
          ) : (
            <HeroArt key={winner.id} typed={visual.typed} payload={visual.payload}>
              {madeReal ? (
                // Bottom right: a cover's own title (and a design's sky) sit at the top, so the stamp never hides them.
                <div className="absolute bottom-[3%] right-[3%] aspect-square w-[26%] rounded-pill bg-paper p-[1.2%]">
                  <span aria-hidden className="absolute inset-0 animate-ripple rounded-pill border-[6px] border-seal opacity-0" />
                  <Stamp size={280} animate className="h-full w-full" />
                </div>
              ) : null}
            </HeroArt>
          )}
        </section>

        <section ref={column} data-testid="stage-reveal" data-look="visual" className="flex min-h-0 flex-col justify-center gap-[2.4vh] [&>*]:shrink-0">
          <p className={clsx(T.title, "font-serif text-ink-2")}>{title}</p>
          <h2 data-testid="stage-winner" className={clsx(T.winner, "animate-rise font-serif [overflow-wrap:anywhere] [text-wrap:balance]")}>{entryText(state.type, winner.payload)}</h2>
          {why ? <p data-testid="stage-winner-why" className={clsx(T.body, "animate-rise text-ink-2 [text-wrap:pretty]")} style={{ animationDelay: "200ms" }}>&ldquo;{why}&rdquo;</p> : null}
          {credits.length > 0 ? (
            <ul data-testid="stage-credits" className={clsx(T.body, "flex flex-col gap-1")}>
              {credits.map((line, i) => (
                <li key={line} className={clsx("animate-rise", i === 0 ? "font-semibold text-ink" : "text-ink-2")} style={{ animationDelay: `${300 + i * 160}ms` }}>{line}</li>
              ))}
            </ul>
          ) : null}
          {note && !madeReal ? <p data-testid="stage-result-note" className={clsx(T.body, "text-ink-2")}>{note}</p> : null}
          {demoConcept ? <p className={clsx(T.body, "text-ink-2")}>A demo concept: the fans&rsquo; pick, not a release.</p> : null}
          {madeReal ? (
            <div className="flex flex-col gap-[1.4vh]">
              <p className={clsx(T.handFit, "animate-write font-hand text-seal")}>we did that</p>
              {realText ? <p data-testid="stage-real-text" className={clsx(T.body, "max-w-[34ch] [text-wrap:balance]")}>{realText}</p> : null}
              {phones ? (
                <p data-testid="stage-phones" className={clsx(T.body, "flex items-baseline gap-3 text-ink-2")}>
                  <RollingNumber testId="stage-got-it" value={state.got_it} className={clsx(T.numeral, "text-ink")} />
                  phones got it
                </p>
              ) : voters > 0 ? (
                <p data-testid="stage-voters" className={clsx(T.body, "flex flex-wrap items-baseline gap-x-3 text-ink-2")}>
                  voted by
                  <RollingNumber testId="stage-voter-count" value={voters} className={clsx(T.numeral, "text-ink")} />
                  {votedBy}
                </p>
              ) : (
                <p data-testid="stage-sent" className={clsx(T.body, "text-ink-2")}>Sent to the room</p>
              )}
            </div>
          ) : null}
          <div className="flex items-center gap-[3vh] pt-[1vh]">
            <div className="size-[calc(clamp(150px,22vh,280px)*var(--fit,1))] shrink-0">
              {join.url ? <QrCode value={join.url} label={`QR code for the result: ${join.url}`} /> : null}
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <p className={clsx(T.micro, "text-ink-2")}>Scan for the result</p>
              {join.code ? <p className="font-mono text-[28px] leading-none text-ink-2">/j/<span className="text-ink">{join.code}</span></p> : null}
            </div>
          </div>
        </section>

        {madeReal ? <div aria-hidden className="pointer-events-none fixed inset-0 z-40 animate-flash bg-seal opacity-0" /> : null}
      </main>
    );
  }

  return (
    <main className="grid min-h-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] gap-[4vh]">
      <section aria-label="Winner clip" className="h-full min-h-0">
        {winner && clipFor === status ? <StageClip winnerId={winner.id} dropId={dropId} status={status} /> : winner ? clipSkeleton() : null}
      </section>

      <section ref={column} data-testid="stage-reveal" className="flex min-h-0 flex-col justify-center gap-[2.4vh] [&>*]:shrink-0">
        <p className={clsx(T.title, "font-serif text-ink-2")}>{title}</p>
        {winner ? (
          <h2 data-testid="stage-winner" className={clsx(T.winner, "animate-rise font-serif [text-wrap:balance]")}>{entryText(state.type, winner.payload)}</h2>
        ) : (
          <h2 className={clsx(T.display, "font-serif")}>No winner this time</h2>
        )}
        {credits.length > 0 ? (
          <ul data-testid="stage-credits" className={clsx(T.body, "flex flex-col gap-1")}>
            {credits.map((line, i) => (
              <li key={line} className={clsx("animate-rise", i === 0 ? "font-semibold text-ink" : "text-ink-2")} style={{ animationDelay: `${300 + i * 160}ms` }}>{line}</li>
            ))}
          </ul>
        ) : null}
        {note && !madeReal ? <p data-testid="stage-result-note" className={clsx(T.body, "text-ink-2")}>{note}</p> : null}
        {demoConcept ? <p className={clsx(T.body, "text-ink-2")}>A demo concept: the fans&rsquo; pick, not a release.</p> : null}

        {madeReal ? (
          <div className="flex items-center gap-[4vh]">
            <div className={clsx(T.stampBox, "relative shrink-0")}>
              {/* The ripple is part of the one moment: gone once it has played (it would linger as overflow). */}
              {clipFor !== status ? <span aria-hidden className="absolute inset-0 animate-ripple rounded-pill border-[6px] border-seal opacity-0" /> : null}
              <Stamp size={280} animate className="h-full w-full" />
            </div>
            <div className="flex min-w-0 flex-col gap-[1.4vh]">
              <p className={clsx(T.handFit, "animate-write font-hand text-seal")}>we did that</p>
              {realText ? <p data-testid="stage-real-text" className={clsx(T.body, "max-w-[34ch] [text-wrap:balance]")}>{realText}</p> : null}
              {phones ? (
                <p data-testid="stage-phones" className={clsx(T.body, "flex items-baseline gap-3 text-ink-2")}>
                  <RollingNumber testId="stage-got-it" value={state.got_it} className={clsx(T.numeral, "text-ink")} />
                  phones got it
                </p>
              ) : voters > 0 ? (
                <p data-testid="stage-voters" className={clsx(T.body, "flex flex-wrap items-baseline gap-x-3 text-ink-2")}>
                  voted by
                  <RollingNumber testId="stage-voter-count" value={voters} className={clsx(T.numeral, "text-ink")} />
                  {votedBy}
                </p>
              ) : (
                <p data-testid="stage-sent" className={clsx(T.body, "text-ink-2")}>Sent to the room</p>
              )}
            </div>
          </div>
        ) : null}
      </section>

      <aside aria-label="Join" className="flex flex-col items-center justify-end gap-3">
        <div className="size-[clamp(220px,35vh,520px)]">
          {join.url ? <QrCode value={join.url} label={`QR code for the result: ${join.url}`} /> : null}
        </div>
        <p className={clsx(T.micro, "text-ink-2")}>Scan for the result</p>
        {join.code ? <p className="font-mono text-[28px] leading-none text-ink-2">/j/<span className="text-ink">{join.code}</span></p> : null}
      </aside>

      {madeReal ? <div aria-hidden className="pointer-events-none absolute inset-0 z-40 animate-flash bg-seal opacity-0" /> : null}
    </main>
  );
}
