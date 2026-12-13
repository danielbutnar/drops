"use client";

import { Download, Film, ImageDown, Link2, Share2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ClipPlayer } from "@/clip/ClipPlayer";
import { drawFrame, CLIP_H, CLIP_W } from "@/clip/engine/draw";
import { exportCapability, exportClip, type ClipFile } from "@/clip/engine/export";
import { prepareLook, type ClipLook } from "@/clip/engine/look";
import { clipEntryText, planClip, randomRefCode, type ClipPlan, type ClipSource } from "@/clip/engine/plan";
import { ShareBody } from "@/share/ShareSheet";
import { saveFile, shareFile, shareLink, shareOrigin, type ShareTarget } from "@/clip/share";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { useClipSource } from "@/lib/api/clip";
import { useSession } from "@/lib/auth/session";
import type { ClipKind } from "@/drops/types/types";

function formatBytes(bytes: number): string {
  return bytes > 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

function slug(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "clip";
}

/** Winner clip once the entry won; otherwise the entry clip that asks for votes. */
export function clipKindFor(source: ClipSource): ClipKind {
  const { drop, entry } = source;
  return drop.winner_entry_id === entry.id && (drop.status === "closed" || drop.status === "made_real") ? "winner_clip" : "entry_clip";
}

export function usePlanAndLook(source: ClipSource | null, kind: ClipKind | null, refCode: string, path?: string) {
  const plan = useMemo<ClipPlan | null>(() => (source && kind ? planClip(source, kind, { origin: shareOrigin(), refCode, path }) : null), [source, kind, refCode, path]);
  const [look, setLook] = useState<{ key: string; look: ClipLook } | null>(null);
  const lookKey = plan ? `${plan.dropType}:${plan.ownerHandle}:${plan.linkUrl}:${plan.audio?.path ?? ""}` : "";
  useEffect(() => {
    if (!plan) return;
    let alive = true;
    void prepareLook(plan.dropType, plan.ownerHandle, plan.linkUrl, plan.audio?.path ?? null).then((next) => {
      if (alive) setLook({ key: lookKey, look: next });
    });
    return () => {
      alive = false;
    };
  }, [plan, lookKey]);
  return { plan, look: look && look.key === lookKey ? look.look : null };
}

/** A PNG still of the result scene: the entry itself (the card offered next to every clip). */
async function stillPng(plan: ClipPlan, look: ClipLook): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = CLIP_W;
  canvas.height = CLIP_H;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("canvas_unavailable");
  const entry = plan.scenes.find((s) => s.story === "result") ?? plan.scenes.find((s) => s.kind === "entry") ?? plan.scenes[0];
  drawFrame(ctx, plan, look, entry.startMs + entry.durationMs * 0.8);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("png_failed"))), "image/png"));
}

/**
 * The clip studio for one entry: the playing clip, then "Make the video" → share or save the
 * MP4 (WebM where the browser cannot record MP4), plus a PNG still and a copyable link.
 */
export function ClipStudio({ entryId }: { entryId: string }) {
  const { source, isLoading, isError, refetch } = useClipSource(entryId);
  if (isError) return <ErrorState message="Couldn't load this clip. Try again." onRetry={refetch} />;
  if (isLoading || !source) return <StudioSkeleton />;
  return <StudioReady source={source} />;
}

function StudioSkeleton() {
  return (
    <div className="flex flex-col items-center gap-4" aria-busy="true">
      <div className="aspect-[9/16] w-full max-w-[300px] animate-skeleton rounded-card bg-sunken" />
      <div className="h-14 w-full animate-skeleton rounded-pill bg-sunken" />
    </div>
  );
}

function StudioReady({ source }: { source: ClipSource }) {
  const { userId } = useSession();
  const { toast, toastError } = useToast();
  const kind = clipKindFor(source);
  const [refCode] = useState(randomRefCode);
  const { plan, look } = usePlanAndLook(source, kind, refCode);
  const [capability, setCapability] = useState<"mp4" | "webm" | "none" | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [moreShare, setMoreShare] = useState(false);
  const [method, setMethod] = useState<ClipFile["method"] | null>(null);
  const shared = useRef(false);
  const [still, setStill] = useState<File | null>(null);
  useEffect(() => {
    if (!plan || !look) return;
    let alive = true;
    void stillPng(plan, look).then(
      (blob) => alive && setStill(new File([blob], `drops-${slug(source.drop.title)}-card.png`, { type: "image/png" })),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [plan, look, source.drop.title]);
  const target: ShareTarget = { kind, dropId: source.drop.id, entryId: source.entry.id, userId };
  const text = clipEntryText(source.drop.type, source.entry.payload);

  useEffect(() => {
    let alive = true;
    void exportCapability().then((c) => alive && setCapability(c));
    return () => {
      alive = false;
    };
  }, []);

  if (!plan || !look) return <StudioSkeleton />;

  const make = async () => {
    setProgress(0);
    try {
      const out = await exportClip(plan, look, (p) => setProgress(p));
      const name = `drops-${slug(source.drop.title)}-${kind === "winner_clip" ? "winner" : slug(text)}.${out.ext}`;
      setFile(new File([out.blob], name, { type: out.mime }));
      setMethod(out.method);
    } catch (error) {
      toastError(error);
    } finally {
      setProgress(null);
    }
  };

  const share = async (f: File) => {
    const shareText = kind === "winner_clip" ? `"${text}" is real now. Made by the fans on Drops.` : `Vote for mine: "${text}" in "${source.drop.title}" on Drops.`;
    const firstShare = !shared.current;
    shared.current = true;
    try {
      const outcome = await shareFile({ file: f, target, refCode, firstShare, text: shareText, title: source.drop.title });
      if (outcome.cancelled) return;
      if (outcome.channel !== "web_share") toast(outcome.copied ? "Saved. Link copied." : "Saved to your device.");
    } catch (error) {
      toastError(error);
    }
  };

  // The still is drawn ahead (below), so the tap reaches the share sheet inside the gesture.
  const saveStill = () => {
    if (still) void share(still);
  };

  const copyLink = async () => {
    const { copied } = await shareLink(target);
    toast(copied ? "Link copied." : "Couldn't copy the link.");
  };

  const seconds = Math.round(plan.totalMs / 1000);
  return (
    <div className="flex flex-col gap-4" data-testid="clip-studio" data-kind={kind}>
      <ClipPlayer plan={plan} look={look} className="mx-auto w-full max-w-[300px]" />
      <p className="text-center text-caption text-ink-2">
        {kind === "winner_clip" ? "Winner clip" : "Your entry clip"} &middot; {seconds} s &middot; 1080&times;1920 &middot; {look.track && plan.audio ? `${plan.audio.title}${plan.audio.artist ? ` by ${plan.audio.artist}` : ""} (official audio)` : "original beat by Drops"}
      </p>

      {file ? (
        <div className="flex flex-col gap-2">
          <Button block data-testid="clip-share" icon={<Share2 size={20} strokeWidth={1.75} aria-hidden />} onClick={() => void share(file)}>
            Share video
          </Button>
          <p data-testid="clip-file" data-type={file.type} data-size={file.size} data-method={method ?? ""} className="text-center text-caption text-ink-2">
            {file.type === "video/mp4" ? "MP4 (H.264 + AAC)" : "WebM (this browser can't record MP4)"} &middot; {formatBytes(file.size)} &middot; ready for TikTok, Reels and Shorts
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Button block data-testid="clip-make" loading={progress !== null} disabled={capability === "none"} icon={<Film size={20} strokeWidth={1.75} aria-hidden />} onClick={() => void make()}>
            {progress !== null ? `Making the video ${Math.round(progress * 100)}%` : "Make the video"}
          </Button>
          {progress !== null ? (
            <div className="h-1.5 w-full overflow-hidden rounded-pill bg-sunken" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Rendering the video">
              <div className="h-full rounded-pill bg-ink transition-[width] duration-[180ms]" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          ) : capability === "none" ? (
            <p className="text-center text-caption text-ink-2">This browser can&rsquo;t record video. Share the card instead.</p>
          ) : capability === "webm" ? (
            <p className="text-center text-caption text-ink-2">This browser records WebM only. For TikTok and Instagram, use Safari or Chrome.</p>
          ) : null}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {file ? (
          <Button variant="secondary" size="sm" icon={<Download size={18} strokeWidth={1.75} aria-hidden />} data-testid="clip-download" onClick={() => {
            saveFile({ file, target, refCode, firstShare: !shared.current });
            shared.current = true;
            toast("Saved to your device.");
          }}>Save video</Button>
        ) : (
          <Button variant="secondary" size="sm" icon={<ImageDown size={18} strokeWidth={1.75} aria-hidden />} data-testid="clip-card" loading={!still} onClick={saveStill}>PNG card</Button>
        )}
        <Button variant="secondary" size="sm" icon={<Link2 size={18} strokeWidth={1.75} aria-hidden />} data-testid="clip-link" onClick={() => void copyLink()}>Copy link</Button>
      </div>
      {file ? (
        <button type="button" disabled={!still} onClick={saveStill} className="mx-auto flex h-11 items-center gap-2 text-chip text-ink-2 underline">
          <ImageDown size={16} strokeWidth={1.75} aria-hidden /> Share the PNG card instead
        </button>
      ) : null}
      {/* More ways: WhatsApp, Telegram, X, Facebook, the story card; links tagged utm_source=share. */}
      <Button variant="tertiary" size="sm" block data-testid="clip-more-share" aria-expanded={moreShare} onClick={() => setMoreShare((v) => !v)}>
        {moreShare ? "Hide other ways to share" : "More ways to share"}
      </Button>
      {moreShare ? (
        <ShareBody path={`/e/${source.entry.id}`} text={kind === "winner_clip" ? `"${text}" is real now. Made by the fans on Drops.` : `Vote for mine: "${text}" in "${source.drop.title}" on Drops.`}
          shareTitle={source.drop.title} kind="entry_link" dropId={source.drop.id} entryId={source.entry.id}
          storyPath={`/e/${source.entry.id}/story-image`} file={file} />
      ) : null}
    </div>
  );
}
