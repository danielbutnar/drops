"use client";

/**
 * How a Drop is posted (PRODUCT_MODEL §6): as a post (the art card) or as a short video, like a
 * Reel announcing the challenge: record or upload ≤ 30 s, trim the start, poster picked
 * automatically, sound from the clip or the Drop's official track. The video is checked
 * (3 frames to moderation) before anyone else sees it.
 *
 * Controlled: `value` stays { kind: "post" } until a video is uploaded; then it becomes the
 * video cover to store in drops.cover (open_drop p_cover, or set_drop_cover for a live Drop).
 */
import clsx from "clsx";
import { Music2, Volume2, VolumeX } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";
import { Segmented } from "@/components/ui/Bits";
import { COVER_MAX_BYTES, COVER_MAX_S, type DropCoverValue } from "./model";
import { VideoMaker, type MadeVideo } from "./VideoMaker";

export type DropCoverPickerProps = {
  value: DropCoverValue;
  onChange: (next: DropCoverValue) => void;
  /** The Drop's official track (config.audio), when it has one: offers "Official track". */
  track?: { title: string; artist: string } | null;
  /** The Drop's title and ask: sent with the frames to moderation. */
  texts?: string[];
  /** True while a video uploads or is checked: keep Publish disabled meanwhile. */
  onBusyChange?: (busy: boolean) => void;
  /** Optional preview of the art card on the "Post" side. */
  postPreview?: ReactNode;
  /** Open on this side (default: the value's kind). */
  initialMode?: "post" | "video";
};

type Sound = "original" | "track" | "none";

export function DropCoverPicker({ value, onChange, track = null, texts = [], onBusyChange, postPreview, initialMode }: DropCoverPickerProps) {
  const [mode, setMode] = useState<"post" | "video">(initialMode ?? value.kind);
  const [made, setMade] = useState<MadeVideo | null>(null);
  const [sound, setSound] = useState<Sound>(value.kind === "video" ? value.sound : track ? "track" : "original");

  const emit = useCallback((video: MadeVideo | null, nextSound: Sound) => {
    if (!video || video.check === "hold") { onChange({ kind: "post" }); return; }
    onChange({
      kind: "video", video_path: video.video_path, poster_path: video.poster_path,
      duration_s: video.duration_s, start_s: video.start_s, sound: nextSound,
    });
  }, [onChange]);

  const onMade = useCallback((video: MadeVideo) => { setMade(video); emit(video, sound); }, [emit, sound]);
  const pickMode = (next: "post" | "video") => {
    setMode(next);
    if (next === "post") onChange({ kind: "post" });
    else emit(made, sound);
  };
  const pickSound = (next: Sound) => { setSound(next); emit(made, next); };

  const sounds: { value: Sound; label: string; icon: ReactNode }[] = [
    ...(track ? [{ value: "track" as const, label: `Official track: ${track.title}`, icon: <Music2 size={16} aria-hidden /> }] : []),
    { value: "original", label: "Its own sound", icon: <Volume2 size={16} aria-hidden /> },
    { value: "none", label: "No sound", icon: <VolumeX size={16} aria-hidden /> },
  ];

  return (
    <div data-testid="cover-picker" data-mode={mode} className="flex flex-col gap-3">
      <Segmented label="Post it as" value={mode} onChange={pickMode}
        options={[{ value: "post", label: "Post", testId: "cover-kind-post" }, { value: "video", label: "Short video", testId: "cover-kind-video" }]} />

      {mode === "post" ? (
        postPreview ?? <p className="text-caption text-ink-2">Your Drop shows as its art card, with your ask on it.</p>
      ) : (
        <p className="text-caption text-ink-2">Announce your Drop like a Reel: say what fans should make and what the winner gets. It plays muted in the feed; one tap turns the sound on.</p>
      )}

      {/* Kept mounted while on "Post", so switching back keeps the video. */}
      <div className={clsx("flex flex-col gap-3", mode !== "video" && "hidden")}>
        <VideoMaker bucket="drop-video" maxSeconds={COVER_MAX_S} maxBytes={COVER_MAX_BYTES} texts={texts} testId="cover-maker"
          onMade={onMade} onBusyChange={onBusyChange} onReset={() => { setMade(null); onChange({ kind: "post" }); }} />
        {made && made.check !== "hold" ? (
          <div role="radiogroup" aria-label="Sound" className="flex flex-wrap gap-2">
            {sounds.map((s) => (
              <button key={s.value} type="button" role="radio" aria-checked={sound === s.value} data-testid={`cover-sound-${s.value}`} onClick={() => pickSound(s.value)}
                className={clsx("inline-flex h-11 max-w-full items-center gap-1.5 rounded-pill px-4 text-chip transition-colors duration-[180ms]",
                  sound === s.value ? "bg-ink text-paper" : "bg-sunken text-ink shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                {s.icon}<span className="truncate">{s.label}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
