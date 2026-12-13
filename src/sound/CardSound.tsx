"use client";

/**
 * The sound line of a feed card (TikTok's "♪ original sound · @someone"): the mute toggle, the
 * small speaker (muted until the first tap anywhere on the page), and the credit. In the feed it plays the
 * card's Drop sound while the card fills most of the screen (≥ 60 %) and readies it when the card
 * is next; as `lead` (the desktop Home's one-at-a-time lead) it plays while it is shown.
 */
import clsx from "clsx";
import { Music2, Volume2, VolumeX } from "lucide-react";
import { createContext, useContext, useEffect, useId, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { playableOf } from "./model";
import { allowRemote, clearActiveSound, getServerSoundState, getSoundState, prepareSound, setActiveSound, subscribeSound, toggleSound } from "./player";

type CardDrop = Parameters<typeof playableOf>[0] & { cover?: unknown };

export function useSoundState() {
  return useSyncExternalStore(subscribeSound, getSoundState, getServerSoundState);
}

/** A Drop posted as a video with its own sound keeps it (its own button); the feed stays out of its way. */
function videoHasSound(cover: unknown): boolean {
  const c = cover as { kind?: unknown; sound?: unknown } | null | undefined;
  return c?.kind === "video" && c.sound !== "none";
}

/** What a card plays: null for no sound, or a video cover with its own sound. */
export function useCardPlayable(drop: CardDrop, showsVideo = true) {
  return useMemo(() => (showsVideo && videoHasSound(drop.cover) ? null : playableOf(drop)), [drop, showsVideo]);
}

export function CardSound({ drop, mode = "feed", className, cardId, showsVideo = true }: { drop: CardDrop; mode?: "feed" | "lead"; className?: string; cardId?: string; showsVideo?: boolean }) {
  const instance = useId();
  const ref = useRef<HTMLDivElement>(null);
  const playable = useCardPlayable(drop, showsVideo);
  const id = cardId ?? `${instance}:${drop.id}`;
  const sound = useSoundState();

  useEffect(() => {
    if (mode === "lead") {
      setActiveSound(id, playable);
      return () => clearActiveSound(id);
    }
    const card = ref.current?.closest("article") ?? ref.current;
    if (!card) return;
    const inView = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && e.intersectionRatio >= 0.6) setActiveSound(id, playable);
      else clearActiveSound(id);
    }, { threshold: [0, 0.6, 1] });
    // The card below the one in view: ready its sound before it snaps in.
    const near = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && e.intersectionRatio < 0.6) prepareSound(playable);
    }, { rootMargin: "0px 0px 100% 0px", threshold: [0, 0.01] });
    inView.observe(card);
    near.observe(card);
    return () => {
      inView.disconnect();
      near.disconnect();
      clearActiveSound(id);
    };
  }, [id, mode, playable]);

  if (!playable) return null;
  const mine = sound.activeId === id;
  const playing = mine && sound.on && !sound.muted && sound.status === "playing";
  const silent = !sound.on && !sound.muted;
  const saver = mine && sound.status === "saver";
  const label = sound.muted || silent ? "Turn sound on" : saver ? "Load this sound (data saver)" : "Mute";
  return (
    <div ref={ref} data-testid="card-sound" data-sound-kind={playable.kind} data-playing={playing || undefined}
      data-beat={playable.kind === "beat" ? JSON.stringify({ mood: playable.mood, bpm: playable.bpm, seed: playable.seed, palette: playable.palette, type: playable.type }) : undefined}
      className={clsx("pointer-events-none flex min-w-0 items-center gap-2", className)}>
      {/* A small speaker, like Reels and TikTok web: muted until the first tap anywhere. */}
      <button type="button" data-testid="sound-toggle" data-sound-control aria-label={label} aria-pressed={sound.on && !sound.muted}
        onClick={(e) => {
          e.stopPropagation();
          if (saver) allowRemote(playable.key);
          else toggleSound();
        }}
        className="pointer-events-auto grid size-8 shrink-0 place-items-center rounded-full bg-art-chip text-cream">
        {sound.muted || silent || saver ? <VolumeX aria-hidden className="size-4" strokeWidth={2.25} /> : <Volume2 aria-hidden className="size-4" strokeWidth={2.25} />}
      </button>
      <p data-testid="sound-credit" className="flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-cream [text-shadow:0_1px_3px_rgba(20,16,12,.55)]">
        <Music2 aria-hidden className={clsx("size-3.5 shrink-0", playing && "motion-safe:animate-pulse")} strokeWidth={2.5} />
        <span className="truncate"><span className="sr-only">Sound: </span>{playable.credit}</span>
      </p>
    </div>
  );
}

/** The card's Drop and its sound id, for the sound line (end of Info) and the rail's disc (FeedCards' CardFrame). */
const CardSoundContext = createContext<{ drop: CardDrop; id: string; showsVideo: boolean } | null>(null);

/** `showsVideo`: this card shows the Drop's video (its own sound button); an entry card of the same Drop plays the Drop's sound. */
export function CardSoundScope({ drop, showsVideo = false, children }: { drop: CardDrop; showsVideo?: boolean; children: ReactNode }) {
  const instance = useId();
  const value = useMemo(() => ({ drop, id: `${instance}:${drop.id}`, showsVideo }), [drop, instance, showsVideo]);
  return <CardSoundContext value={value}>{children}</CardSoundContext>;
}

export function useCardSoundScope() {
  return useContext(CardSoundContext);
}

export function CardSoundSlot() {
  const scope = useContext(CardSoundContext);
  return scope ? <CardSound drop={scope.drop} cardId={scope.id} showsVideo={scope.showsVideo} /> : null;
}
