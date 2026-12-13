"use client";

/**
 * The owner's sound choice for a Drop (the /open wizard's Post step and "Run your Drop"):
 * - a Drops beat in one of six moods, previewable, original and royalty-free;
 * - their own audio, at most 30 s, with the rights confirmation ticked;
 * - no sound.
 */
import clsx from "clsx";
import { Music2, Pause, Play, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ensureAccount } from "@/lib/auth/actions";
import { getSupabase } from "@/lib/supabase/browser";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_S, MOODS, SOUND_BUCKET, UPLOAD_EXT, hashSeed, moodOf, soundPublicUrl, type DropSound, type MoodId, type Playable, type UploadExt } from "./model";
import { useSoundState } from "./CardSound";
import { previewSound } from "./player";

type Choice = "beat" | "upload" | "none";

export function defaultSound(mood: MoodId): DropSound {
  return { kind: "beat", mood, bpm: moodOf(mood).bpm };
}

/** The sound as words (the wizard's summary, the owner's panel). */
export function soundSummary(sound: DropSound | null | undefined, suggested: MoodId): string {
  if (sound === null) return "No sound";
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
  onChange: (sound: DropSound | null) => void;
  suggested: MoodId;
  disabled?: boolean;
  testId?: string;
}) {
  const name = useId();
  const current: DropSound | null = value === undefined ? defaultSound(suggested) : value;
  const [choice, setChoice] = useState<Choice>(current === null ? "none" : current.kind);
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

  useEffect(() => () => stopRef.current?.(), []);
  // The preview ends when something else takes the sound.
  useEffect(() => {
    if (previewing && (!sound.activeId?.startsWith("preview:") || sound.muted)) setPreviewing(null);
  }, [sound.activeId, sound.muted, previewing]);

  const stop = () => {
    stopRef.current?.();
    stopRef.current = null;
    setPreviewing(null);
  };
  const play = (key: string, playable: Playable) => {
    if (previewing === key) return stop();
    stopRef.current?.();
    stopRef.current = previewSound(playable);
    setPreviewing(key);
  };
  const playMood = (m: MoodId) => play(`mood:${m}`, { kind: "beat", key: `beat:${m}:${moodOf(m).bpm}:preview`, mood: m, bpm: moodOf(m).bpm, seed: hashSeed(`preview:${m}`), credit: "" });

  const pick = (next: Choice) => {
    setChoice(next);
    stop();
    if (next === "beat") onChange(defaultSound(mood));
    else if (next === "none") onChange(null);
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
      onChange({ kind: "upload", path: slot.path, title: title.trim().slice(0, 80), owner_rights: true });
      setFile(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "The upload failed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const option = (key: Choice, label: string, hint: string) => (
    <label className={clsx("flex min-h-11 cursor-pointer items-start gap-3 rounded-field p-3", choice === key ? "bg-raised shadow-[inset_0_0_0_1.5px_var(--ink-2)]" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-2)]")}>
      <input type="radio" name={name} value={key} checked={choice === key} disabled={disabled} onChange={() => pick(key)} data-testid={`${testId}-${key}`} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--ink)]" />
      <span className="flex flex-col">
        <span className="text-label font-semibold">{label}</span>
        <span className="text-caption text-ink-2">{hint}</span>
      </span>
    </label>
  );

  return (
    <div data-testid={testId} data-choice={choice} className="flex flex-col gap-3">
      <div role="radiogroup" aria-label="Sound" className="flex flex-col gap-2">
        {option("beat", "Drops beat", "Our own beat, made in the browser for your Drop. Original and royalty-free.")}
        {choice === "beat" ? (
          <div role="radiogroup" aria-label="Mood" className="grid grid-cols-2 gap-2 lg:grid-cols-3">
            {MOODS.map((m) => {
              const on = mood === m.id;
              const isPlaying = previewing === `mood:${m.id}` && sound.status !== "error";
              return (
                <div key={m.id} className={clsx("flex items-center gap-1 rounded-field", on ? "bg-raised shadow-[inset_0_0_0_1.5px_var(--ink-2)]" : "bg-sunken shadow-[inset_0_0_0_1px_var(--line-2)]")}>
                  <button type="button" role="radio" aria-checked={on} disabled={disabled} data-testid={`${testId}-mood-${m.id}`}
                    onClick={() => onChange(defaultSound(m.id))}
                    className="flex min-h-11 min-w-0 grow flex-col items-start px-3 py-2 text-left">
                    <span className="text-label font-semibold">{m.label}</span>
                    <span className="truncate text-[11px] text-ink-2">{m.bpm} bpm · {m.blurb}</span>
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
                <button type="button" className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-paper" aria-label={previewing === "upload" ? "Stop" : "Play your audio"}
                  onClick={() => play("upload", { kind: "file", key: `upload:${current.path}`, url: soundPublicUrl(current.path), startS: 0, credit: current.title, remote: true })}>
                  {previewing === "upload" ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
                </button>
              </div>
            ) : null}
            <label className="flex flex-col gap-1">
              <span className="text-label font-semibold">{current?.kind === "upload" ? "Replace the audio" : "Audio file"}</span>
              <input type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/ogg,audio/webm,.mp3,.m4a,.wav,.ogg,.webm" disabled={disabled || busy}
                data-testid={`${testId}-file`} onChange={(e) => void onFile(e.target.files?.[0] ?? null)} className="text-caption" />
            </label>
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
                <Button size="sm" loading={busy} disabled={!rights || !title.trim()} onClick={() => void upload()} data-testid={`${testId}-upload`} icon={<Upload aria-hidden className="size-4" />}>
                  Upload and use it
                </Button>
              </>
            ) : null}
            {problem ? <p role="alert" className="text-caption text-warn">{problem}</p> : null}
            <p className="text-caption text-ink-3">It plays in the feed for up to {MAX_UPLOAD_S} s, from our storage. Nobody can download it from Drops.</p>
          </div>
        ) : null}

        {option("none", "No sound", "The post scrolls silently.")}
      </div>
    </div>
  );
}
