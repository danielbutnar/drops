"use client";

import qrcode from "qrcode-generator";
import { useMemo, useState, useSyncExternalStore } from "react";
import { SourceBadge, formatCount } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { LiveIndicator } from "@/components/ui/LiveIndicator";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, ErrorState, ScreenSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { MadeRealSheet } from "@/drops/components/DropScreen";
import { entryText } from "@/drops/registry";
import { useOwnerAction } from "@/lib/api/drops";
import { useSession } from "@/lib/auth/session";
import { SITE_URL } from "@/lib/env";
import { useDropState } from "@/lib/realtime/useDropState";
import { useDropTally } from "@/lib/realtime/useDropTally";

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

/** A QR code as one SVG path (ink on surface, quiet zone included). */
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
    <svg data-testid="stage-qr" data-url={value} role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="h-full w-full rounded-card bg-surface shadow-2">
      <path d={path} fill="var(--ink)" />
    </svg>
  );
}

/**
 * /stage/[id]: the projector view. QR to /live, the joined wall, the vote total (the split is
 * hidden during the final), the reveal, the made-real moment with "N phones got it", and the
 * owner's three buttons. Reads the same cached state as the phones, plus the realtime tally
 * while the channel is up; the indicator says which.
 */
export function StageScreen({ dropId }: { dropId: string }) {
  const { profile } = useSession();
  const origin = useOrigin();
  const { toast, toastError } = useToast();
  const { state, notFound, isLoading, failed, refetch } = useDropState(dropId);
  const { tally, mode } = useDropTally(dropId, { enabled: state !== null });
  const owner = useOwnerAction(dropId);
  const [makingReal, setMakingReal] = useState(false);

  if (isLoading) return <ScreenSkeleton />;
  if (failed) return <div className="mx-auto max-w-app px-gutter py-6"><ErrorState message="Couldn't reach the Drop. Check the connection." onRetry={() => void refetch()} /></div>;
  if (notFound || !state) return <div className="mx-auto max-w-app px-gutter py-6"><EmptyState title="This Drop isn't here" body="Check the link to the stage view." /></div>;

  const live = tally && tally.version >= state.version ? tally : state;
  const status = live.status;
  const inFinal = status === "finalists" && live.phase === "final";
  const total = inFinal ? live.final_votes_count : live.votes_count;
  const isOwner = !!profile && !!state.owner && profile.handle === state.owner.handle;
  const liveUrl = origin ? `${origin}/live/${dropId}` : "";
  const act = (action: Parameters<typeof owner.mutate>[0], done: string) =>
    owner.mutate(action, { onSuccess: () => { toast(done); void refetch(); }, onError: toastError });

  const headline =
    status === "made_real" ? "It's real now"
    : status === "closed" ? (state.winner ? "The winner" : "Closed without a winner")
    : inFinal ? "The final: one vote each"
    : status === "finalists" ? "Finalists"
    : "Scan to vote";

  return (
    <div className="flex min-h-dvh flex-col gap-6 bg-paper p-6 lg:p-10" data-testid="stage-page" data-status={status} data-phase={live.phase}>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-label text-ink-2">{state.owner ? `${state.owner.display_name} asks` : "Drops"}</p>
          <h1 data-testid="drop-title" className="font-serif text-[clamp(2rem,4vw,3.5rem)] font-semibold leading-[1.05]">{state.title}</h1>
        </div>
        <div className="flex items-center gap-2">
          <SourceBadge live={state.is_live_real} />
          <LiveIndicator mode={mode} />
        </div>
      </header>

      <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section aria-label="Join" className="flex flex-col items-center gap-3">
          <div className="aspect-square w-full max-w-[420px]">
            {liveUrl ? <QrCode value={liveUrl} label={`QR code to vote: ${liveUrl}`} /> : <div className="h-full w-full animate-skeleton rounded-card bg-sunken" />}
          </div>
          <p className="break-all text-center text-label">{liveUrl.replace(/^https?:\/\//, "")}</p>
          <p className="text-body text-ink-2">No app, no sign-up: scan and vote.</p>
        </section>

        <section aria-label="Now" className="flex flex-col gap-5">
          <h2 className="font-serif text-title">{headline}</h2>
          <p className="flex items-baseline gap-3">
            <span data-testid="stage-total" className="nums font-serif text-[clamp(4rem,10vw,8rem)] font-semibold leading-none">{formatCount(total)}</span>
            <span className="text-body text-ink-2">{inFinal ? "final votes · split hidden until close" : total === 1 ? "vote" : "votes"} &middot; {formatCount(live.participants_count)} in</span>
          </p>

          {status === "closed" || status === "made_real" ? (
            <div data-testid="stage-reveal" className="flex flex-col gap-3 rounded-card bg-surface p-6 shadow-2">
              {state.winner ? (
                <>
                  <p className="font-serif text-[clamp(2rem,5vw,4rem)] font-semibold leading-[1.05]">{entryText(state.type, state.winner.payload)}</p>
                  <p className="text-body text-ink-2">by @{state.winner.author_handle}</p>
                </>
              ) : null}
              {state.result_note ? <p className="text-body">{state.result_note}</p> : null}
              {status === "made_real" ? (
                <div className="flex items-center gap-4">
                  <Stamp size={96} animate />
                  <div>
                    <p className="font-serif text-title">{state.made_real?.text ?? "Made real"}</p>
                    <p className="text-body"><span data-testid="stage-got-it" className="nums font-semibold">{formatCount(state.got_it)}</span> {state.got_it === 1 ? "phone" : "phones"} got it</p>
                  </div>
                </div>
              ) : null}
            </div>
          ) : inFinal || status === "finalists" ? (
            <ol className="flex flex-col gap-2" data-testid="stage-shortlist">
              {state.shortlist_entries.map((entry) => (
                <li key={entry.id} className="flex items-center gap-3 rounded-field bg-surface p-4 shadow-1">
                  <span className="min-w-0 flex-1 truncate font-serif text-title">{entryText(state.type, entry.payload)}</span>
                  <span className="text-body text-ink-2">@{entry.author_handle}</span>
                </li>
              ))}
            </ol>
          ) : null}

          <div aria-label="Joined" data-testid="stage-joined" className="flex flex-wrap gap-2">
            {state.joined.length === 0 ? <p className="text-body text-ink-2">The first phone to scan shows up here.</p> : state.joined.map((handle) => (
              <span key={handle} className="animate-rise rounded-pill bg-sunken px-3 py-1.5 text-chip">@{handle}</span>
            ))}
          </div>

          {isOwner ? (
            <div data-testid="owner-controls" className="mt-auto flex flex-wrap gap-2">
              {status === "live" && state.decision === "live_final" ? (
                <Button loading={owner.isPending} data-testid="final-start" onClick={() => act({ kind: "start_final" }, "The final is on.")}>Start final</Button>
              ) : null}
              {status === "live" || inFinal ? (
                <Button variant={status === "live" && state.decision === "live_final" ? "secondary" : "primary"} loading={owner.isPending} data-testid="drop-close" onClick={() => act({ kind: "close" }, "Closed.")}>Close</Button>
              ) : null}
              {status === "closed" && state.winner ? <Button data-testid="drop-made-real" onClick={() => setMakingReal(true)}>Make it real</Button> : null}
            </div>
          ) : null}
        </section>
      </div>
      {makingReal ? <MadeRealSheet dropId={dropId} onClose={() => { setMakingReal(false); void refetch(); }} /> : null}
    </div>
  );
}
