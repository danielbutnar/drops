"use client";

/**
 * The owner's sound choice for a Drop (the /open wizard's Post step and "Run your Drop"):
 * - a Drops beat in one of six moods, previewable, original and royalty-free;
 * - their own audio, at most 30 s, with the rights confirmation ticked.
 * Every Drop has sound: there is no "no sound" (Daniel 13 Dec).
 */
import clsx from "clsx";
import { Music2, Pause, Play, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ensureAccount } from "@/lib/auth/actions";
import { getSupabase } from "@/lib/supabase/browser";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_S, MOODS, SOUND_BUCKET, UPLOAD_EXT, hashSeed, moodOf, soundPublicUrl, type DropSound, type MoodId, type Playable, type UploadExt } from "./model";
import { useSoundState } from "./CardSound";
import { HEAR_S, findHook, peaks } from "./hook";
import { previewSound } from "./player";

type Choice = "beat" | "upload";

export function defaultSound(mood: MoodId): DropSound {
  return { kind: "beat", mood, bpm: moodOf(mood).bpm };
}

/** The sound as words (the wizard's summary, the owner's panel). */
export function soundSummary(sound: DropSound | null | undefined, suggested: MoodId): string {
  if (!sound) return `Drops beat · ${moodOf(suggested).label}`;
  return sound.kind === "beat" ? `Drops beat · ${moodOf(sound.mood).label}` : `Your audio · ${sound.title}`;
}

function extOf(file: File): UploadExt | null {
  const fromName = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (fromName in UPLOAD_EXT) return fromName as UploadExt;
  if (fromName === "mpeg" || file.type === "audio/mpeg") return "mp3";
  if (file.type === "audio/mp4" || file.type === "audio/x-m4a" || fromName === "aac") return "m4a";
  if (file.type.includes("wav")) return "wav";
  if (file.type === "audio/ogg") return "ogg";
  if (file.type === "audio/webm") return "webm";
  return null;
}

async function durationOf(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<number>((resolve, reject) => {
      const audio = new Audio();
      audio.preload = "metadata";
      audio.onloadedmetadata = () => resolve(audio.duration);
      audio.onerror = () => reject(new Error("unreadable"));
      audio.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function SoundPicker({ value, onChange, suggested, disabled = false, testId = "sound-picker" }: {
  /** undefined = not chosen yet (the suggested beat is shown selected and used). */
  value: DropSound | null | undefined;
  onChange: (sound: DropSound) => void;
  suggested: MoodId;
  disabled?: boolean;
  testId?: string;
}) {
  const name = useId();
  // Every Drop has sound (Daniel 13 Dec): nothing chosen, or an old "none", shows the suggested beat.
  const current: DropSound = value ?? defaultSound(suggested);
  const [choice, setChoice] = useState<Choice>(current?.kind === "upload" ? "upload" : "beat");
  const [previewing, setPreviewing] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const sound = useSoundState();
  const mood: MoodId = current?.kind === "beat" ? current.mood : suggested;

  // Upload state: picked, checked, uploaded.
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState(current?.kind === "upload" ? current.title : "");
  const [rights, setRights] = useState(current?.kind === "upload");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The trimmer: the file's waveform and the 15 s fans hear (the hook preselected).
  const [trim, setTrim] = useState<{ duration: number; bars: number[]; start: number; url: string } | null>(null);

  useEffect(() => () => stopRef.current?.(), []);
  // The preview ends when something else takes the sound (a card, mute).
  const previewOn = previewing && sound.activeId?.startsWith("preview:") && !sound.muted ? previewing : null;

  const stop = () => {
    stopRef.current?.();
    stopRef.current = null;
    setPreviewing(null);
  };
  const play = (key: string, playable: Playable) => {
    if (previewOn === key) return stop();
    stopRef.current?.();
    stopRef.current = previewSound(playable);
    setPreviewing(key);
  };
  const playMood = (m: MoodId) => play(`mood:${m}`, { kind: "beat", key: `beat:${m}:${moodOf(m).bpm}:preview`, mood: m, bpm: moodOf(m).bpm, seed: hashSeed(`preview:${m}`), credit: "" });

  const pick = (next: Choice) => {
    setChoice(next);
    stop();
    if (next === "beat") onChange(defaultSound(mood));
    // "upload" changes the Drop's sound only once the file is up and the rights are ticked.
  };

  const onFile = async (f: File | null) => {
    setProblem(null);
    setFile(null);
    if (!f) return;
    if (!extOf(f)) return setProblem("Use an MP3, M4A, WAV, OGG or WebM audio file.");
    if (f.size > MAX_UPLOAD_BYTES) return setProblem("That file is over 6 MB. Export a 30-second clip as MP3 or M4A.");
    try {
      const seconds = await durationOf(f);
      if (!Number.isFinite(seconds) || seconds > MAX_UPLOAD_S + 0.5) return setProblem(`That clip is ${Math.round(seconds)} s long. Trim it to ${MAX_UPLOAD_S} s or less.`);
    } catch {
      return setProblem("That file could not be read as audio.");
    }
    try {
      const Offline = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
      const decoded = await new Offline(1, 1, 44100).decodeAudioData(await f.arrayBuffer());
      const channels = Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, c) => decoded.getChannelData(c));
      if (trim) URL.revokeObjectURL(trim.url);
      setTrim({ duration: decoded.duration, bars: peaks(channels[0], 48), start: findHook(channels, decoded.sampleRate), url: URL.createObjectURL(f) });
    } catch {
      setTrim(null);
    }
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 80));
  };

  const upload = async () => {
    if (!file || !rights || !title.trim()) return;
    const ext = extOf(file);
    if (!ext) return;
    setBusy(true);
    setProblem(null);
    try {
      await ensureAccount("open");
      const res = await fetch("/api/sound/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ext }) });
      if (res.status === 401) throw new Error("Join first: uploading needs an account.");
      if (res.status === 429) throw new Error("Too many uploads in a row. Wait a minute and try again.");
      if (!res.ok) throw new Error("The upload could not start. Try again.");
      const slot = (await res.json()) as { path: string; token: string; contentType: string };
      const up = await getSupabase().storage.from(SOUND_BUCKET).uploadToSignedUrl(slot.path, slot.token, file, { contentType: slot.contentType, upsert: false });
      if (up.error) throw new Error("The upload was interrupted. Check your connection and try again.");
      onChange({ kind: "upload", path: slot.path, title: title.trim().slice(0, 80), owner_rights: true, ...(trim ? { start_s: Math.round(trim.start * 4) / 4 } : {}) });
      setFile(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "The upload failed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const option = (key: Choice, label: string, hint: string) => (
    <label className={clsx("flex min-h-11 min-w-0 cursor-pointer items-start gap-3 rounded-field p-3", choice === key ? "bg-raised shadow-[inset_0_0_0_1.5px_var(--ink-2)]" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-2)]")}>
      <input type="radio" name={name} value={key} checked={choice === key} disabled={disabled} onChange={() => pick(key)} data-testid={`${testId}-${key}`} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--ink)]" />
      <span className="flex min-w-0 flex-col">
        <span className="text-label font-semibold">{label}</span>
        <span className="text-caption text-ink-2">{hint}</span>
      </span>
    </label>
  );

  return (
    <div data-testid={testId} data-choice={choice} className="flex min-w-0 flex-col gap-3">
      <div role="radiogroup" aria-label="Sound" className="flex flex-col gap-2">
        {option("beat", "Drops beat", "Our own beat, made in the browser for your Drop. Original and royalty-free.")}
        {choice === "beat" ? (
          <div role="radiogroup" aria-label="Mood" className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 lg:grid-cols-[repeat(3,minmax(0,1fr))]">
            {MOODS.map((m) => {
              const on = mood === m.id;
              const isPlaying = previewOn === `mood:${m.id}` && sound.status !== "error";
              return (
                <div key={m.id} className={clsx("flex min-w-0 items-center gap-1 overflow-hidden rounded-field", on ? "bg-raised shadow-[inset_0_0_0_1.5px_var(--ink-2)]" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                  <button type="button" role="radio" aria-checked={on} disabled={disabled} data-testid={`${testId}-mood-${m.id}`}
                    onClick={() => onChange(defaultSound(m.id))}
                    className="flex min-h-11 min-w-0 flex-1 flex-col items-stretch px-3 py-2 text-left">
                    <span className="break-words text-label font-semibold leading-tight">{m.label}</span>
                    <span className="mt-0.5 line-clamp-2 break-words text-[11px] leading-snug text-ink-2">{m.bpm} bpm · {m.blurb}</span>
                  </button>
                  <button type="button" aria-label={isPlaying ? `Stop ${m.label}` : `Preview ${m.label}`} data-testid={`${testId}-preview-${m.id}`}
                    onClick={() => playMood(m.id)} className="mr-1 grid size-9 shrink-0 place-items-center rounded-full bg-ink text-paper">
                    {isPlaying ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}

        {option("upload", `Upload your own (≤ ${MAX_UPLOAD_S} s)`, "A short clip you own: your track, your voice, your sound.")}
        {choice === "upload" ? (
          <div className="flex flex-col gap-3 rounded-field bg-sunken p-3 shadow-[inset_0_0_0_1px_var(--line-2)]">
            {current?.kind === "upload" && !file ? (
              <div className="flex items-center gap-2 text-label" data-testid={`${testId}-uploaded`}>
                <Music2 aria-hidden className="size-4 shrink-0" />
                <span className="min-w-0 grow truncate">{current.title}</span>
                <button type="button" className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-paper" aria-label={previewOn === "upload" ? "Stop" : "Play your audio"}
                  onClick={() => play("upload", { kind: "file", key: `upload:${current.path}`, url: soundPublicUrl(current.path), startS: current.start_s ?? null, credit: current.title, remote: true })}>
                  {previewOn === "upload" ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
                </button>
              </div>
            ) : null}
            <label className="flex flex-col gap-1">
              <span className="text-label font-semibold">{current?.kind === "upload" ? "Replace the audio" : "Audio file"}</span>
              <input type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/ogg,audio/webm,.mp3,.m4a,.wav,.ogg,.webm" disabled={disabled || busy}
                data-testid={`${testId}-file`} onChange={(e) => void onFile(e.target.files?.[0] ?? null)} className="w-full min-w-0 max-w-full text-caption" />
            </label>
            {file && trim ? (
              <div className="flex flex-col gap-2" data-testid={`${testId}-trim`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-label font-semibold">Pick the {HEAR_S} s fans hear</span>
                  <span className="nums font-mono text-caption text-ink-2">{trim.start.toFixed(1)}–{Math.min(trim.duration, trim.start + HEAR_S).toFixed(1)} s</span>
                </div>
                <div aria-hidden className="flex h-12 items-center gap-px rounded-field bg-surface px-1">
                  {trim.bars.map((h, i) => {
                    const t = ((i + 0.5) / trim.bars.length) * trim.duration;
                    const on = t >= trim.start && t <= trim.start + HEAR_S;
                    return <span key={i} className={clsx("min-w-0 flex-1 rounded-full", on ? "bg-ink" : "bg-ink-3/40")} style={{ height: `${Math.max(8, h * 100)}%` }} />;
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <input type="range" min={0} max={Math.max(0, trim.duration - HEAR_S)} step={0.25} value={trim.start} disabled={trim.duration <= HEAR_S}
                    aria-label={`Start of the ${HEAR_S} seconds fans hear`} data-testid={`${testId}-trim-start`}
                    onChange={(e) => setTrim({ ...trim, start: Number(e.target.value) })} className="min-w-0 grow accent-[var(--ink)]" />
                  <button type="button" className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-paper" aria-label={previewOn === "trim" ? "Stop" : "Play these 15 seconds"}
                    onClick={() => play("trim", { kind: "file", key: `trim:${trim.url}:${trim.start}`, url: trim.url, startS: trim.start, credit: title, remote: true })}>
                    {previewOn === "trim" ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
                  </button>
                </div>
                <p className="text-caption text-ink-3">We picked the loudest stretch (usually the hook). Slide to choose another.</p>
              </div>
            ) : null}
            {file ? (
              <>
                <label className="flex flex-col gap-1">
                  <span className="text-label font-semibold">Title on the card</span>
                  <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} data-testid={`${testId}-title`}
                    className="min-h-11 rounded-field bg-surface px-3 text-body shadow-[inset_0_0_0_1px_var(--line-2)]" />
                </label>
                <label className="flex items-start gap-3">
                  <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} data-testid={`${testId}-rights`} className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--ink)]" />
                  <span className="text-label">I own or control the rights to this audio</span>
                </label>
                <Button size="sm" loading={busy} disabled={!rights || !title.trim()} onClick={() => void upload()} data-testid={`${testId}-upload-go`} icon={<Upload aria-hidden className="size-4" />}>
                  Upload and use it
                </Button>
              </>
            ) : null}
            {problem ? <p role="alert" className="text-caption text-warn">{problem}</p> : null}
            <p className="text-caption text-ink-3">It plays in the feed for up to {MAX_UPLOAD_S} s, from our storage. Nobody can download it from Drops.</p>
          </div>
        ) : null}

      </div>
    </div>
  );
}
