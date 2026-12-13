"use client";

/**
 * A Drop posted as a short video (drops.cover.kind = 'video'), playing like a Reel: muted,
 * looping and inline while at least half of it is on screen; one tap on the sound button turns
 * the sound on (the clip's own, or the Drop's official track under the muted clip). Only one
 * video in the app has sound at a time.
 *
 * Until moderation clears it (cover.cleared, written by the database), only the owner sees the
 * video, with a "only you see it" note; everyone else gets the art cover.
 */
import clsx from "clsx";
import { Clock3, RefreshCw, ShieldAlert, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { audioSchema } from "@/drops/types/shared/audio";
import { mediaUrl } from "@/drops/types/shared/credits";
import { useSession } from "@/lib/auth/session";
import { useVideoCheck } from "@/lib/api/video";
import { checkVideo } from "./media";
import { videoCoverOf, videoUrl, type VideoCover } from "./model";

type CoverDrop = { id: string; owner_id: string; cover?: unknown; config?: unknown; title?: string };

/** The video cover this viewer may see, or null (no video, or not cleared and not theirs). */
export function useVisibleVideoCover(drop: CoverDrop): { cover: VideoCover; mine: boolean } | null {
  const { userId } = useSession();
  const cover = videoCoverOf(drop);
  if (!cover) return null;
  const mine = userId !== null && userId === drop.owner_id;
  return cover.cleared || mine ? { cover, mine } : null;
}

// One voice at a time: a card that turns its sound on tells the others to go quiet.
const SOUND_EVENT = "drops:video-sound";
let soundWanted = false;

function trackOf(config: unknown) {
  const raw = (config as { audio?: unknown } | null | undefined)?.audio;
  const parsed = audioSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function DropCoverVideo({ drop, variant, className }: { drop: CoverDrop; variant: "feed" | "header" | "thumb"; className?: string }) {
  const visible = useVisibleVideoCover(drop);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [inView, setInView] = useState(false);
  const [sound, setSound] = useState(false);
  const cover = visible?.cover ?? null;
  const coverSound = cover?.sound ?? null;
  // Stable across renders: the playback effect re-seeks the track whenever it changes.
  const track = useMemo(() => (coverSound === "track" ? trackOf(drop.config) : null), [drop.config, coverSound]);
  const hasSound = cover !== null && variant !== "thumb" && (cover.sound === "original" || track !== null);
  const start = cover?.start_s ?? 0;

  // Play only while on screen (≥ 50 %). A card scrolled into view keeps the sound the person
  // chose on the last one; a card scrolled away goes quiet.
  const hasSoundRef = useRef(hasSound);
  useEffect(() => { hasSoundRef.current = hasSound; }, [hasSound]);
  useEffect(() => {
    const el = video.current;
    if (!el || variant === "thumb") return;
    const observer = new IntersectionObserver(([entry]) => {
      const visibleNow = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      setInView(visibleNow);
      if (!visibleNow) setSound(false);
      else if (soundWanted && hasSoundRef.current) {
        setSound(true);
        window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail: drop.id }));
      }
    }, { threshold: [0, 0.5, 1] });
    observer.observe(el);
    // A feed card's video loads nothing until its card is within a screen of the one in view, then
    // buffers fully, so it plays the moment its card snaps in.
    const near = variant === "feed" ? new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      el.preload = "auto";
      near?.disconnect();
    }, { rootMargin: "100% 0px 100% 0px" }) : null;
    near?.observe(el);
    return () => {
      observer.disconnect();
      near?.disconnect();
    };
  }, [variant, cover?.video_path, drop.id]);

  // Another video took the sound.
  useEffect(() => {
    const onOther = (e: Event) => { if ((e as CustomEvent<string>).detail !== drop.id) setSound(false); };
    window.addEventListener(SOUND_EVENT, onOther);
    return () => window.removeEventListener(SOUND_EVENT, onOther);
  }, [drop.id]);

  // Playback: muted video always; sound from the clip or from the track, in sync.
  useEffect(() => {
    const el = video.current;
    if (!el || variant === "thumb") return;
    const a = audio.current;
    if (!inView) {
      el.pause();
      a?.pause();
      return;
    }
    const useClipSound = sound && cover?.sound === "original";
    el.muted = !useClipSound;
    if (el.currentTime < start) el.currentTime = start;
    el.play().catch(() => {
      // Sound without a fresh tap may be refused: fall back to muted.
      el.muted = true;
      setSound(false);
      void el.play().catch(() => {});
    });
    if (a && track) {
      if (sound) {
        a.currentTime = track.start_s + Math.max(0, el.currentTime - start);
        a.play().catch(() => setSound(false));
      } else {
        a.pause();
      }
    }
  }, [inView, sound, cover?.sound, start, track, variant]);

  // Trim and loop: restart at start_s (and the track with it).
  useEffect(() => {
    const el = video.current;
    if (!el || variant === "thumb") return;
    const restart = () => {
      el.currentTime = start;
      void el.play().catch(() => {});
      const a = audio.current;
      if (a && track && !a.paused) a.currentTime = track.start_s;
    };
    const onTime = () => { if (el.currentTime + 0.05 < start) el.currentTime = start; };
    el.addEventListener("ended", restart);
    el.addEventListener("timeupdate", onTime);
    return () => { el.removeEventListener("ended", restart); el.removeEventListener("timeupdate", onTime); };
  }, [start, track, variant]);

  if (!visible || !cover) return null;
  const poster = cover.poster_path ? videoUrl("drop-video", cover.poster_path) : undefined;

  if (variant === "thumb") {
    return poster ? (
      // eslint-disable-next-line @next/next/no-img-element -- a public Storage poster, sized by its container
      <img src={poster} alt="" className={clsx("h-full w-full object-cover", className)} />
    ) : null;
  }

  const toggle = () => {
    const next = !sound;
    soundWanted = next;
    setSound(next);
    if (!next) return;
    window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail: drop.id }));
    // Start the sound inside the tap itself (iOS allows audio only from a gesture).
    const el = video.current;
    const a = audio.current;
    if (a && track && el) {
      a.currentTime = track.start_s + Math.max(0, el.currentTime - start);
      void a.play().catch(() => setSound(false));
    } else if (el && cover.sound === "original") {
      el.muted = false;
      void el.play().catch(() => setSound(false));
    }
  };

  return (
    <div data-testid="cover-video" data-variant={variant} data-cleared={cover.cleared} data-playing={inView}
      className={clsx("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <video ref={video} src={videoUrl("drop-video", cover.video_path)} poster={poster} muted playsInline preload={variant === "feed" ? "none" : "metadata"}
        aria-label={drop.title ? `Video: ${drop.title}` : "Drop video"} className="h-full w-full object-cover" />
      {track ? <audio ref={audio} src={mediaUrl(track.path)} preload="none" /> : null}
      {/* Readable text over any frame: a top shade for the header, the bottom one comes with the overlay. */}
      <div aria-hidden className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[rgb(0_0_0/0.45)] to-transparent" />
      {hasSound ? (
        <button type="button" onClick={toggle} data-testid="cover-sound" aria-pressed={sound}
          aria-label={sound ? "Sound off" : track ? `Sound on: ${track.title}${track.artist ? `, ${track.artist}` : ""}` : "Sound on"}
          className={clsx("glass pointer-events-auto absolute right-3 z-30 flex h-11 items-center gap-1.5 rounded-pill px-3 text-chip text-cream",
            variant === "feed" ? "top-[7.25rem]" : "top-16 lg:top-3")}>
          {sound ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
          <span className="max-w-[9rem] truncate [@media(max-height:560px)]:sr-only">{sound ? (track ? track.title : "Sound on") : "Tap for sound"}</span>
        </button>
      ) : null}
      {visible.mine && !cover.cleared ? <OwnerNote cover={cover} feed={variant === "feed"} /> : null}
    </div>
  );
}

/** For the owner only, while the video is not cleared yet. */
function OwnerNote({ cover, feed }: { cover: VideoCover; feed: boolean }) {
  const check = useVideoCheck("drop-video", cover.video_path);
  const [busy, setBusy] = useState(false);
  const status = check.data?.status ?? "unchecked";
  const retry = async () => {
    setBusy(true);
    await checkVideo("drop-video", cover.video_path, videoUrl("drop-video", cover.video_path), cover.duration_s);
    await check.refetch();
    setBusy(false);
  };
  return (
    <div data-testid="cover-video-note" data-status={status}
      className={clsx("glass pointer-events-auto absolute left-3 z-30 flex max-w-[calc(100%-1.5rem)] items-start gap-2 rounded-field px-3 py-2 text-caption text-cream",
        // In the feed, under the tab row and the sound button (7.25rem + h-11 + a gap).
        feed ? "top-[10.5rem]" : "top-28")}>
      {status === "hold" ? <ShieldAlert size={16} aria-hidden className="mt-px shrink-0" /> : <Clock3 size={16} aria-hidden className="mt-px shrink-0" />}
      <span>
        {status === "hold" ? "Held: this video can't be shown. Only you see it; everyone else sees the art cover." : "Only you see the video for now. It shows to everyone once it's checked."}
        {status === "unchecked" ? (
          <button type="button" onClick={() => void retry()} disabled={busy} data-testid="cover-video-recheck" className="ml-1 inline-flex items-center gap-1 font-semibold underline">
            {busy ? <RefreshCw size={12} aria-hidden className="animate-spin" /> : null}Check now
          </button>
        ) : null}
      </span>
    </div>
  );
}
